import { Avatar, AvatarFallbackText, AvatarImage } from '@/components/ui/avatar';
import { Box } from '@/components/ui/box';
import { Heading } from '@/components/ui/heading';
import { HStack } from '@/components/ui/hstack';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text } from '@/components/ui/text';
import { conversationAPI, profileAPI, realtimeAPI } from '@/utility/messages';
import { VStack } from '@/components/ui/vstack';
import { AppState, Pressable, ScrollView, Alert, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Input, InputField } from '@/components/ui/input';
import { useSession } from '@/utility/session/SessionProvider';
import { MessageEncryption } from '@/utility/securedMessage/secured';
import { ConversationKeyManager } from '@/utility/securedMessage/ConversationKeyManagement';
import {
  resolveConversationKeyInteractive,
  backfillMissingWrappedKeys,
  wrapConversationKeyFor,
  WrappedConversationKey,
  ConversationKeyLookup,
  PeerKeyWrapper,
} from '@/utility/securedMessage/ConversationKeyResolver';
import { useChatPreviews } from '@/utility/securedMessage/chatPreview';
import { PeerKeyPins } from '@/utility/securedMessage/PeerKeyPins';
import * as Notifications from 'expo-notifications';
import PlusCircleIcon from 'lucide-react-native/dist/esm/icons/circle-plus';
import Trash2Icon from 'lucide-react-native/dist/esm/icons/trash-2';
import { Icon } from '@/components/ui/icon';
import CreateGroupChat from '@/components/CreateGroupChat';
import { Conversation, UserProfile } from '@/utility/types/supabse';
import { utilityFunction } from '@/utility/handleStorage';
import { Button, ButtonText } from '@/components/ui/button';
import { supabase } from '@/utility/connection';
import { CONVERSATIONS_CACHE, createSnapshotTable, readCache, SnapShot, writeCache } from '@/utility/localstorage/snapshot';
import { saveRecentChats } from '@/utility/localstorage/saveRecentChats';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogBody,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';

const USERS_BAR_LIMIT = 15;

/** The time of a message from today, or the date of an older one. */
function shortTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

/**
 * Chat Tab Screen
 * 
 * Displays list of conversations and users.
 * Uses SessionProvider for conversation key management.
 * No push notification logic - handled by Bootstrap.
 */

export default function Chat() {
  const { user, profile, isDarkMode, setCurrentConversation } = useSession();
  const userId = user?.id ?? '';

  const [listUser, setListUser] = useState<UserProfile[]>([]);
  const [listChatRooms, setListChatRooms] = useState<Conversation[]>([]);
  const previews = useChatPreviews(userId, listChatRooms);
  const [searchQuery, setSearchQuery] = useState<string>('');
  // Counts returns of the connection: each one reloads the chats and the people.
  const [reconnects, setReconnects] = useState(0);
  const wasOffline = useRef(false);
  const insets = useSafeAreaInsets();

  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);

  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [chatToDelete, setChatToDelete] = useState<string | null>(null);
  const [showDeleteChatDialog, setShowDeleteChatDialog] = useState(false);

  const fetchChatRooms = async () => {
    try {

      const { data } = await conversationAPI.getConversations();
      // Offline: keep the list that is on screen.
      if (!data) return;
      // Without a valid login the server returns no rows instead of an error.
      if (data.length === 0 && !(await supabase.auth.getSession()).data.session) return;

      setListChatRooms(data);
      writeCache(userId, CONVERSATIONS_CACHE, data);
      saveRecentChats(userId, data);

      // The ids of every chat this phone has held a key for: linking a device
      // and deleting the account need them.
      const storedSnapshots = await SnapShot.getMessagesSnapshot();
      const storedSnapshotIds = new Set(storedSnapshots.map((snap) => snap.conversation_id)); // Use Set for O(1)
      const newConversations = data.filter((conv) => !storedSnapshotIds.has(conv.id));
      await Promise.all(newConversations.map((item) => SnapShot.saveMessageSnapshot(item.id, '', '')));
    } catch (error) {
      console.error('Error fetching chat rooms:', error);
    }
  };

  /*
    Refuse to mint or wrap anything unless this device's identity key matches
    the account. The tabs layout already guards this, but creation is where a
    missing key does lasting damage - a conversation whose key exists on one
    device only - so it is checked again right before anything is created.
  */
  const ensureIdentityKey = async (): Promise<boolean> => {
    const state = await MessageEncryption.verifyIdentityKey(userId, profile?.public_key ?? '');
    if (state === 'ok' && profile?.public_key) {
      return true;
    }

    Alert.alert(
      'Sync your keys',
      'This device does not have a working encryption key for your account, so it cannot start a conversation. Restore your key from Settings first.'
    );
    return false;
  };

  // Create a new group chat
  const createGroupChat = async (name: string, recipientIds: string[]) => {
    try {
      // Before the conversation exists, so a failure leaves nothing behind.
      if (!(await ensureIdentityKey())) {
        return null;
      }

      const groupCreatorPublicKey = profile!.public_key!;

      /*
        Wrap for the creator as well. The member picker never includes the
        creator, so their own row used to stay empty and the group opened only
        from the key held on the creating device - lose that and the creator is
        locked out of their own group.
      */
      const participantIds = Array.from(new Set([userId, ...recipientIds]));

      // Retrieve public keys for all participants BEFORE creating anything,
      // so declining a changed key below leaves no half-created group behind.
      const { data: publicKeys, error: storeKeyError } = await profileAPI.getParticipantsPublicKey(participantIds);

      if (storeKeyError) {
        throw new Error(storeKeyError.message || 'Failed to retrieve public keys for recipients');
      }

      if (!publicKeys) {
        throw new Error('No public keys found for the selected recipients');
      }

      // Vet every member's key against what this device has pinned for them
      // before the group exists at all.
      for (const pkEntry of publicKeys) {
        if (!pkEntry?.id || pkEntry.id === userId || !pkEntry.public_key) continue;

        const check = await PeerKeyPins.checkPeerKey(userId, pkEntry.id, pkEntry.public_key);
        if (check.state === 'changed') {
          const trusted = await PeerKeyPins.confirmPeerKeyChange(pkEntry.displayname ?? '');
          if (!trusted) {
            return null;
          }
          await PeerKeyPins.trustPeerKey(userId, pkEntry.id, pkEntry.public_key);
        }
      }

      // Generate group conversation key
      const conversationKey = await MessageEncryption.createConversationKey();

      /*  Wrap the conversation key for each participant
        for example:
        Current user also the creator of the group chat:
        - User A (creator): private_key_A + public_key_A
        - User B: private_key_A + public_key_B
        - User C: private_key_A + public_key_C

        All wraps happen before the group exists, so a wrap that throws (no
        private key on this device, or a member's pinned post-quantum key gone
        or changed) leaves no half-created group behind.
        Hybrid (v2) for members with a post-quantum key, X25519 only otherwise.
      */
      const wrappedRows: Array<{ recipientId: string } & WrappedConversationKey> = [];
      for (const pkEntry of publicKeys) {
        const recipientId = pkEntry?.id;
        const public_key = pkEntry?.public_key;

        if (!recipientId || !public_key) {
          console.warn(`Public key not found for user ${recipientId}, skipping key storage.`);
          continue;
        }

        const wrapped = await wrapConversationKeyFor(
          conversationKey,
          userId,
          recipientId,
          public_key,
          pkEntry.kem_public_key ?? null
        );
        wrappedRows.push({ recipientId, ...wrapped });
      }

      // create group conversation ID
      const { data, error } = await conversationAPI.createGroupConversation(name , userId, recipientIds);

      if (error) {
        throw new Error(error.message || 'Failed to create group chat');
      }

      if (!data?.conversation_id) {
        throw new Error('Invalid conversation data received');
      }

      // Store the wrapped conversation key for each participant
      for (const row of wrappedRows) {
        const { error: storeError } = await conversationAPI.storeConversationKey(
          data.conversation_id,
          row.recipientId,
          row.wrappedKey,
          row.nonce,
          // Every row was wrapped with the creator's private key, so the
          // creator's public key is what opens it - including their own row.
          groupCreatorPublicKey,
          row.kemCiphertext,
        );

        // The creator's own row is the one that makes the key recoverable, so
        // without it the key must not be kept or used.
        if (storeError && row.recipientId === userId) {
          throw new Error(storeError.message || 'Failed to store the conversation key');
        }
      }

      // Store the conversation key for the current user
      await ConversationKeyManager.setConversationKey(userId, data.conversation_id, conversationKey);

      router.push({
        pathname: '../msg/[room_id]',
        params: {
          conversation_id: data.conversation_id,
          displayName: name || 'Group Chat',
          conversationKey: MessageEncryption.bytesToBase64(conversationKey)
        },
      });

      return data;
    } catch (error) {
      console.error('Error creating group chat:', error);
      Alert.alert('Error', 'Failed to create group chat');
      return null;
    }
  };

  const lookupConversationKey = async (
    wrapper: PeerKeyWrapper | undefined,
    conversationId: string,
    peerLabel?: string
  ): Promise<ConversationKeyLookup> =>
    resolveConversationKeyInteractive(conversationId, userId, wrapper, peerLabel);

  /*
    Fill in any participant row that is missing its wrapped key. Runs in the
    background: opening the room must not wait on it, and a failure only
    means the next open tries again.
  */
  const repairConversationKeyRows = (conversationId: string, conversationKey: Uint8Array) => {
    if (!profile?.public_key) return;

    backfillMissingWrappedKeys(conversationId, userId, profile.public_key, conversationKey).catch(
      (error) => console.error('Unable to repair conversation key rows:', error)
    );
  };

  /*
    Mint a conversation key and wrap it for everyone who needs it.

    wrapConversationKey() always wraps with THIS device's private key, so every
    row written here records this user's own public key as other_party_pub_key -
    that is the key the reader has to pair with their private key to open it.
    A copy is wrapped for the minting user too, so losing local storage is
    recoverable instead of permanently unreadable.
  */
  const createAndDistributeConversationKey = async (
    conversationId: string,
    recipientId: string,
    recipientPublicKey: string,
    recipientLabel?: string
  ): Promise<Uint8Array | null> => {
    if (!recipientPublicKey || !profile?.public_key) {
      Alert.alert('Error', 'Encryption keys not found. Please complete your profile setup.');
      return null;
    }

    const recipientKeyBytes = MessageEncryption.base64ToBytes(recipientPublicKey);

    if (recipientKeyBytes.length !== 32) {
      Alert.alert('Error', 'Invalid encryption keys detected. Please contact support.');
      return null;
    }

    // A first-time recipient is pinned here; a changed one needs the user's
    // explicit go-ahead before this device wraps anything for them.
    const check = await PeerKeyPins.checkPeerKey(userId, recipientId, recipientPublicKey);
    if (check.state === 'changed') {
      const trusted = await PeerKeyPins.confirmPeerKeyChange(recipientLabel ?? '');
      if (!trusted) {
        return null;
      }
      await PeerKeyPins.trustPeerKey(userId, recipientId, recipientPublicKey);
    }

    const conversationKey = await MessageEncryption.createConversationKey();

    /*
      Self row first, and it is required: it is what lets this user's other
      devices open the conversation. If it cannot be written the key is thrown
      away rather than kept on this device only. wrapConversationKey throws
      when there is no private key, which the caller reports.
    */
    const wrappedForSelf = await wrapConversationKeyFor(conversationKey, userId, userId, profile.public_key);
    // Before anything is stored: this throws if the recipient's pinned
    // post-quantum key is gone or changed, and nothing should be half-written.
    const wrappedForRecipient = await wrapConversationKeyFor(conversationKey, userId, recipientId, recipientPublicKey);

    const { error: selfError } = await conversationAPI.storeConversationKey(
      conversationId,
      userId,
      wrappedForSelf.wrappedKey,
      wrappedForSelf.nonce,
      profile.public_key,
      wrappedForSelf.kemCiphertext
    );

    if (selfError) {
      Alert.alert('Error', 'Failed to store the conversation key');
      return null;
    }

    const { error: recipientError } = await conversationAPI.storeConversationKey(
      conversationId,
      recipientId,
      wrappedForRecipient.wrappedKey,
      wrappedForRecipient.nonce,
      profile.public_key,
      wrappedForRecipient.kemCiphertext
    );

    if (recipientError) {
      // Not fatal: the recipient's row stays empty, and the next time this user
      // opens the conversation backfillMissingWrappedKeys fills it in.
      console.error('Unable to store the recipient conversation key for', conversationId);
    }

    return conversationKey;
  };

  useEffect(() => {    
    const notificationListener = Notifications.addNotificationReceivedListener((notification) => {
        //console.log('Notification received in Chat tab:', notification.request.content.data);
      fetchChatRooms();
    });

    const responseListener = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      const conversationId = data?.conversation_id as string;
      const displayName = data?.displayname as string;
      const public_key = data?.public_key as string;

      if (conversationId && user?.id) {
        router.push({
          pathname: '/tabs/msg/[room_id]',
          params: {
            conversation_id: conversationId,
            displayName: displayName || 'Chat',
            public_key: public_key || '',
            room_id: conversationId,
          },
        });
      }
    });

    return () => {
        notificationListener.remove();
        responseListener.remove();
    }


    }, []);

  // Load data on mount
  useEffect(() => {
    if (!userId) return;
    createSnapshotTable();

    // Show what the phone has right away; the fetch on focus replaces it.
    setListChatRooms(readCache<Conversation[]>(userId, CONVERSATIONS_CACHE) ?? []);

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchChatRooms();
    });

    const subscription = realtimeAPI.subscribeToConversations(
      userId,
      (newConversation) => {
        setListChatRooms((prevRooms) =>
          prevRooms.some((room) => room.id === newConversation.id) ? prevRooms : [newConversation, ...prevRooms]
        );
      },
      // A member renamed the group or changed its avatar (#176).
      (updated) => {
        setListChatRooms((prevRooms) =>
          prevRooms.map((room) =>
            room.id === updated.id
              ? { ...room, name: updated.name, avatar_url: updated.avatar_url }
              : room
          )
        );
      },
      (connected) => {
        if (connected && wasOffline.current) setReconnects((n) => n + 1);
        wasOffline.current = !connected;
      }
    );

    return () => {
      appState.remove();
      subscription.unsubscribe();
    };
  }, [userId]);

  // On open, and again on every return from a chat.
  useFocusEffect(
    useCallback(() => {
      if (userId) fetchChatRooms();
    }, [userId, reconnects])
  );

  // The users bar loads a few people; a search asks the server, so everyone
  // outside those few can still be found.
  useEffect(() => {
    if (!userId) return;
    let stale = false;
    profileAPI
      .getAllProfiles({ search: searchQuery.trim() ? searchQuery : undefined, limit: USERS_BAR_LIMIT })
      .then(({ data, error }) => {
        if (stale) return;
        if (error) console.error('Error fetching users:', error);
        else setListUser(data || []);
      });
    return () => {
      stale = true;
    };
  }, [userId, searchQuery, reconnects]);

  // Derived in render, not copied into state by an effect, so a search is one
  // render instead of two (#153).
  const filteredUsers = useMemo<UserProfile[]>(() => {
    if (!Array.isArray(listUser)) return [];
    const q = searchQuery.trim() === '' ? '' : searchQuery.toLowerCase();
    return listUser.filter(
      (u: any) => u.id !== userId && (q === '' || (u.displayname || '').toLowerCase().includes(q))
    );
  }, [searchQuery, listUser, userId]);

  // Chat rooms: filter by participant name or last message
  const filteredChatRooms = useMemo<Conversation[]>(() => {
    if (!Array.isArray(listChatRooms)) return [];
    if (searchQuery.trim() === '') return listChatRooms;
    const q = searchQuery.toLowerCase();
    return listChatRooms.filter((room: any) => {
      const p0 = room.conversation_participants?.[0]?.profiles?.displayname || '';
      const p1 = room.conversation_participants?.[1]?.profiles?.displayname || '';
      const participantName =
        room.conversation_participants?.[1]?.profiles?.id == userId ? p0 : p1;
      return (
        participantName.toLowerCase().includes(q) ||
        (previews[room.id] ?? '').toLowerCase().includes(q)
      );
    });
  }, [searchQuery, listChatRooms, userId, previews]);

  const handleUserPress = async (users: any) => {
    if (!userId || !profile) {
      Alert.alert('Error', 'User session not available');
      return;
    }

    try {
      // Before getOrCreateDM, so a device without a key never leaves an empty
      // conversation behind.
      if (!(await ensureIdentityKey())) {
        return;
      }

      const existing = await conversationAPI.verifyDMConversation(users.id);
      const guidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      let conversationId: string = '';

      //console.log('Existing conversation check:', existing);
      if (existing.data?.conversation_id && guidRegex.test(existing.data?.conversation_id)) {
        // Use existing conversation
        conversationId = existing.data.conversation_id;
      } else {
        /*
          create_dm_conversation is get-or-create: it hands back the existing
          conversation when there is one. So its result says nothing about
          whether a conversation key already exists - only the key lookup below
          may decide that.
        */
        const newConversation = await conversationAPI.getOrCreateDM(users.id);
        //setNewChat(newConversation.data?.conversationId ?? '');

        if (
          !newConversation.data?.conversationId ||
          !guidRegex.test(newConversation.data.conversationId)
        ) {
          Alert.alert('Error', 'Failed to create or retrieve conversation');
          return;
        }

        conversationId = newConversation.data.conversationId;
      }

      const lookup = await lookupConversationKey(
        { peerId: users.id, publicKey: users.public_key },
        conversationId,
        users.displayname
      );

      if (lookup.status === 'untrusted') {
        // The user already saw and declined the key-change warning.
        return;
      }

      if (lookup.status === 'failed') {
        // A key exists but this device cannot open it. Minting a replacement here
        // would lock the other participant out of every message sent so far.
        Alert.alert('Error', 'Failed to retrieve conversation key');
        return;
      }

      if (lookup.status === 'absent') {
        /*
          No row for this user, but messages already exist: the key lives only
          on the device that created the conversation (see
          backfillMissingWrappedKeys). Minting a second key here would split the
          conversation for good, so wait for that device to fill the row in.
        */
        const { data: hasMessages, error: messagesError } =
          await conversationAPI.hasMessages(conversationId);

        if (messagesError || hasMessages) {
          Alert.alert(
            'Conversation key not available',
            'This conversation was started on another device that has not shared its key yet. Open the conversation on that device, then try again here.'
          );
          return;
        }
      }

      const conversationKey =
        lookup.status === 'found'
          ? lookup.key
          : await createAndDistributeConversationKey(conversationId, users.id, users.public_key, users.displayname);

      if (!conversationKey) {
        return;
      }

      if (lookup.status === 'found') {
        repairConversationKeyRows(conversationId, conversationKey);
      }

      // Store in cache and secure storage via SessionProvider
      await setCurrentConversation(conversationId, conversationKey);

      // Navigate to chat room (key is now in session context)
      router.push({
        pathname: '../msg/[room_id]',
        params: {
          conversation_id: conversationId,
          displayName: users.displayname || 'User',
        },
      });
    } catch (error) {
      console.error('Error handling user press:', error);
      Alert.alert('Error', 'Failed to start conversation');
    }
  };

  const handleConversationPress = async (room: any) => {
    setActiveChatId(null);

    if (!userId) {
      Alert.alert('Error', 'User session not available');
      return;
    }

    try {
      const isGroup = room.is_group || false;
      const data = room.conversation_participants || [];
      const groupChatName = room?.name??'';
      const groupChatCreatorId = room?.created_by || '';

      let otherPublicKey: string | null = null;
      let otherPeerId: string | null = null;
      let otherDisplayName: string | undefined;
      if (isGroup) {
        // A group key is wrapped by whoever created the group, so the creator's
        // public key is the one that opens this user's row.
        const creatorParticipant = data?.find(
          (participant: any) => participant?.profiles?.id === groupChatCreatorId
        );
        otherPublicKey = creatorParticipant?.profiles?.public_key || null;
        otherDisplayName = creatorParticipant?.profiles?.displayname;
        otherPeerId = groupChatCreatorId || null;

        if (!otherPublicKey && groupChatCreatorId) {
          // The creator is not in the participant list any more (they left the
          // group), but their public key is still what opens the row.
          const creatorProfile = await profileAPI.getParticipantsPublicKey([groupChatCreatorId]);
          otherPublicKey = creatorProfile.data?.[0]?.public_key ?? null;
          otherDisplayName = creatorProfile.data?.[0]?.displayname ?? otherDisplayName;
        }
      }
      else if (data?.[0]?.profiles?.public_key == null || data?.[1]?.profiles?.public_key == null) {
        /*
          1-1 chat whose participant rows did not carry the public keys. Ids can
          be missing when the other person has left the conversation, so drop
          those instead of querying profiles for `undefined`.
        */
        const participantIds =
          data
            ?.map((participant: any) => participant?.profiles?.id)
            .filter((id: any): id is string => !!id) ?? [];

        const firstInitConversationKey = await profileAPI.getParticipantsPublicKey(participantIds);
        const other = firstInitConversationKey.data?.find((candidate: any) => candidate?.id !== userId);
        otherPublicKey = other?.public_key ?? null;
        otherPeerId = other?.id ?? null;
        otherDisplayName = other?.displayname;
      }
      else {
        /*
          In a DM the other participant is the one who created the conversation
          and wrapped the key, so their public key is what opens this user's row.
          Matching on "not me" rather than on a fixed index keeps this correct
          whatever order the participants come back in.
        */
        const other = data?.find((participant: any) => participant?.profiles?.id !== userId);
        otherPublicKey = other?.profiles?.public_key ?? null;
        otherPeerId = other?.profiles?.id ?? null;
        otherDisplayName = other?.profiles?.displayname;
      }

      // A locally stored key still opens the room even when the public key is
      // missing, so only treat a missing public key as fatal if the lookup fails.
      const wrapper: PeerKeyWrapper | undefined = otherPeerId
        ? { peerId: otherPeerId, publicKey: otherPublicKey }
        : undefined;
      const lookup = await lookupConversationKey(wrapper, room.id, otherDisplayName);

      if (lookup.status === 'untrusted') {
        // The user already saw and declined the key-change warning.
        return;
      }

      const conversationKeyBytes = lookup.status === 'found' ? lookup.key : null;

      if (!conversationKeyBytes) {
        Alert.alert(
          'Error',
          otherPublicKey ? 'Failed to retrieve conversation key' : 'Unable to load conversation key'
        );
        return;
      }
      repairConversationKeyRows(room.id, conversationKeyBytes);

      // Set in session context
      await setCurrentConversation(room.id, conversationKeyBytes);

      const participantNames =
        room.conversation_participants?.[1]?.profiles?.id == userId
          ? room.conversation_participants?.[0]?.profiles?.displayname
          : room.conversation_participants?.[1]?.profiles?.displayname;

      // Navigate to chat room (key is now in session context)
      router.push({
        pathname: '../msg/[room_id]',
        params: {
          conversation_id: room.id,
          displayName: groupChatName !='' ? groupChatName : participantNames || 'Chat',
        },
      });
    } catch (error) {
      console.error('Error handling conversation press:', error);
      Alert.alert('Error', 'Failed to open conversation');
    }
  };

  const handleDeleteChat = async (conversationId: string) => {
    if (!userId) {
      return;
    }

    try {
      const { error } = await conversationAPI.leaveConversation(conversationId, userId);
      if (error) throw error;

      setListChatRooms((rooms) => rooms.filter((room) => room.id !== conversationId));

      ConversationKeyManager.clear(userId, conversationId);
      await SnapShot.deleteSnapshotByConversationId(conversationId);
      fetchChatRooms(); // also takes it out of the list saved on the phone
    } catch (error) {
      console.error('Error deleting chat:', error);
      Alert.alert('Error', 'Failed to delete chat');
    } finally {
      setShowDeleteChatDialog(false);
      setChatToDelete(null);
      setActiveChatId(null);
    }
  };

  if (!userId) {
    return (
      <Box className="flex-1 bg-white dark:bg-black items-center justify-center">
        <Text className="text-gray-600 dark:text-gray-400">Please log in to view chats</Text>
      </Box>
    );
  }

  return (
    <Pressable
      style={{ flex: 1 }}
      // Only catches taps outside the open row. As an accessibility element it
      // would swallow the whole screen: VoiceOver can't enter one.
      accessible={false}
      importantForAccessibility="no"
      onPress={() => {
        if (activeChatId) {
          setActiveChatId(null);
        }
      }}
    >
    <Box className={`flex-1 px-4 md:px-6 lg:px-8 isolate ${isDarkMode == "dark"? '':'bg-white'}`} style={{ paddingTop: insets.top }}>
      {/* Header */}
      <Box className="border-b border-gray-200 dark:border-gray-800 pt-4 px-4 pb-3">
        <HStack className="justify-between items-center mb-4">
          <Heading size="xl" className="font-bold text-typography-900">
            Chats
          </Heading>
          <Pressable 
            testID={automationLocatorsDataState.homeScreen.createGroupChat}
            accessibilityRole="button"
            accessibilityLabel="New group chat"
            className="w-12 h-12 -my-3 -mr-3 items-center justify-center"
            onPress={() => setShowCreateGroupModal(true)}>
            <Icon
              as={PlusCircleIcon}
              size="lg"
              className="mt-0.5 text-info-600"/>
          </Pressable>
        </HStack>

        {/* Create group modal */}
        {showCreateGroupModal && (
          <CreateGroupChat
            isOpen={showCreateGroupModal}
            onClose={() => setShowCreateGroupModal(false)}
            onCreate={async (name, recipientIds) => {
              // After creating group chat, refresh chat rooms
              //console.log('Creating group chat with name:', name, 'and recipients:', recipientIds);
              createGroupChat(name, recipientIds);
            }}
          />
        )}

        {/* Search Bar */}
        <SearchBar onSearch={setSearchQuery} isDarkMode={isDarkMode === 'dark'} />
      </Box>

      {/* Users Horizontal Scroll */}
      <Box className="flex-1">
        <Box className="border-b border-gray-100 dark:border-gray-800 py-3">
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <HStack space="md" testID={automationLocatorsDataState.homeScreen.userList} className="mr-4">
              {filteredUsers?.map((users, index: number) => (
                  <Pressable
                    className="pr-4 items-center"
                    key={`${users.id}-${index}`}
                    accessibilityRole="button"
                    accessibilityLabel={(users.displayname || 'U').trim()}
                    accessibilityHint="Starts a chat"
                    onPress={() => handleUserPress(users)}
                  >
                    <Avatar size="lg" className="mb-2">
                      <AvatarFallbackText>
                        {(users.displayname || 'U').slice(0, 2)}
                      </AvatarFallbackText>
                      <AvatarImage
                        source={{ uri: utilityFunction.buildFileUrl(users.files_profiles?.[0]|| null) || undefined }}
                        style={{ width: 40, height: 40 }}
                      />
                    </Avatar>
                    <Text className="text-xs text-center max-w-[70px]" numberOfLines={1}>
                      {users?.displayname || 'U'}
                    </Text>
                  </Pressable>
                ))}
            </HStack>
          </ScrollView>
        </Box>

        {/* Conversations List */}
        <Box className="flex-1">
          <ScrollView
            showsVerticalScrollIndicator={true}
            contentContainerStyle={{ flexGrow: 1 }}
          >
            <VStack space="xs" className="pb-6">
              {filteredChatRooms?.length > 0 ? (
                filteredChatRooms.map((room, index: number) => {
                  
                  // if group chat, show group name
                  const is_group = room?.is_group ?? false;
                  const groupChatName = is_group ? room?.name: '';
                  const groupAvatar = utilityFunction.buildFileUrl(room.files_group?.[0] || null);

                  // Determine participant info
                  const participantNames =
                    room.conversation_participants?.[1]?.profiles?.id == userId
                      ? room.conversation_participants?.[0]?.profiles?.displayname
                      : room.conversation_participants?.[1]?.profiles?.displayname;

                  // if group chat, show group avatar
                  const participantAvatar =
                    room.conversation_participants?.[1]?.profiles?.id == userId
                      ?  utilityFunction.buildFileUrl(room.conversation_participants?.[0]?.profiles.files_profiles?.[0]|| null)
                      : utilityFunction.buildFileUrl(room.conversation_participants?.[1]?.profiles.files_profiles?.[0]|| null);

                  
                  // Get last message info
                  const preview = previews[room.id] ?? '';
                  const time = shortTime(room.messages?.[0]?.created_at ?? room.created_at);

                  const askToDelete = () => {
                    setChatToDelete(room.id);
                    setShowDeleteChatDialog(true);
                  };

                  return (
                    <Box key={`room-${room.id}-${index}`}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={((is_group ? groupChatName : participantNames) || 'Chat').trim()}
                        accessibilityValue={{ text: [preview, time].filter(Boolean).join(', ') }}
                        // The long press can't be found with a screen reader.
                        accessibilityActions={[{ name: 'delete', label: 'Delete chat' }]}
                        onAccessibilityAction={askToDelete}
                        onLongPress={() => setActiveChatId(room.id)}
                        onPress={() => {
                          if (activeChatId === room.id) {
                            setActiveChatId(null);
                          } else {
                            handleConversationPress(room);
                          }
                        }}
                        className={`flex-row items-center px-4 py-3 border-b border-gray-100 dark:border-gray-800 ${isDarkMode == "dark"? 'bg-black':'bg-white'}`}
                      >
                        <Box className="relative">
                          <Avatar size="lg" className="mr-3">
                            <AvatarFallbackText>
                              {( is_group? groupChatName || 'U' : participantNames || 'U').slice(
                                0,
                                2
                              )}
                            </AvatarFallbackText>
                            <AvatarImage source={{ uri: groupChatName != '' && is_group ? groupAvatar : participantAvatar || undefined }} />
                          </Avatar>
                        </Box>

                        <Box className="flex-1">
                          <HStack className="justify-between items-center mb-1">
                            <Text className="font-semibold text-typography-900 text-base">
                              {groupChatName != '' ? groupChatName : participantNames}
                            </Text>
                            <Text className="text-xs text-gray-600 dark:text-gray-400">{time}</Text>
                          </HStack>
                          <Text className="text-md" numberOfLines={1}>
                            {preview}
                          </Text>
                        </Box>
                      </Pressable>

                      {/* Long-press option, shown inline below the pressed row */}
                      {activeChatId === room.id && (
                        <View
                          onStartShouldSetResponder={() => true}
                          onResponderTerminationRequest={() => false}
                          onTouchEnd={(e) => { e.stopPropagation(); }}
                        >
                          <Pressable
                            testID={automationLocatorsDataState.homeScreen.deleteChatButton}
                            accessibilityRole="button"
                            onPress={askToDelete}
                            className={`flex-row items-center px-4 py-3 border-b border-gray-100 dark:border-gray-800 ${isDarkMode == "dark"? 'bg-black':'bg-white'}`}
                          >
                            <Icon as={Trash2Icon} size="sm" className="text-red-700 dark:text-red-400 mr-2" />
                            <Text className="text-red-700 dark:text-red-400">Delete chat</Text>
                          </Pressable>
                        </View>
                      )}
                    </Box>
                  );
                })
              ) : (
                <Box className="items-center mt-12">
                  <Text className="text-gray-600 dark:text-gray-400 text-center">No conversations yet.</Text>
                  <Text className="text-gray-600 dark:text-gray-400 text-center">
                    Start chatting by selecting a user above!
                  </Text>
                </Box>
              )}
            </VStack>
          </ScrollView>
        </Box>
      </Box>

      {/* Delete Chat Confirmation Dialog */}
      <AlertDialog isOpen={showDeleteChatDialog} onClose={() => setShowDeleteChatDialog(false)} size="md">
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogHeader>
            <Heading className="text-typography-950 font-semibold" size="md">
              <Text>Delete chat?</Text>
            </Heading>
          </AlertDialogHeader>
          <AlertDialogBody>
            <Text size="sm">
              This removes the chat from your list. The other participant keeps their copy. Continue?
            </Text>
          </AlertDialogBody>
          <AlertDialogFooter>
            <Button
              variant="outline"
              action="secondary"
              onPress={() => {
                setShowDeleteChatDialog(false);
                setActiveChatId(null);
              }}
              size="sm"
            >
              <ButtonText>Cancel</ButtonText>
            </Button>
            <Button
              size="sm"
              action="negative"
              onPress={() => {
                if (chatToDelete) {
                  handleDeleteChat(chatToDelete);
                }
              }}
            >
              <ButtonText>Delete</ButtonText>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Box>
    </Pressable>
  );
}

/**
 * The search input. It owns the typed text and passes it up only after a short
 * pause, so typing re-renders this bar, not the whole list on every key (#153).
 */
function SearchBar({ onSearch, isDarkMode }: { onSearch: (query: string) => void; isDarkMode: boolean }) {
  const [text, setText] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => onSearch(text), 150);
    return () => clearTimeout(timer);
  }, [text, onSearch]);

  return (
    <Input className="rounded-full bg-gray-100 dark:bg-gray-800 border-0">
      <InputField
        testID={automationLocatorsDataState.homeScreen.searchInput}
        placeholder="Search Messenger"
        value={text}
        onChangeText={setText}
        className="text-gray-700 dark:text-gray-100 px-4"
        placeholderTextColor={isDarkMode ? '#9CA3AF' : '#4B5563'}
      />
      {text !== '' ? (
        <Button
          testID={automationLocatorsDataState.homeScreen.cancelSearchButton}
          variant="solid"
          size="sm"
          action="primary"
          onPress={() => {
            // Cleared at once, not after the pause.
            setText('');
            onSearch('');
          }}
        >
          <ButtonText>Cancel</ButtonText>
        </Button>
      ) : null}
    </Input>
  );
}
