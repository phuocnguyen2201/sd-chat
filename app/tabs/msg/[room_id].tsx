import { useCallback, useEffect, useState, useRef, useMemo, type ReactNode } from 'react';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { useLocalSearchParams, useRouter, useNavigation } from 'expo-router';
import { HStack } from '@/components/ui/hstack';
import { supabase } from '@/utility/connection';
import { AppState, FlatList, KeyboardAvoidingView, Platform, Pressable, Alert, View, Keyboard, StyleSheet, TextInput, ActivityIndicator, AccessibilityInfo, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent, type ViewToken } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { storageAPIs, utilityFunction, filesAPI } from '@/utility/handleStorage';
import ZoomImage from '@/components/ZoomImage';
import EncryptedAttachment from '@/components/EncryptedAttachment';
import ForwardIcon from 'lucide-react-native/dist/esm/icons/forward';
import ChevronRightIcon from 'lucide-react-native/dist/esm/icons/chevron-right';
import ImageIcon from 'lucide-react-native/dist/esm/icons/image';
import ChevronLeftIcon from 'lucide-react-native/dist/esm/icons/chevron-left';
import PaperclipIcon from 'lucide-react-native/dist/esm/icons/paperclip';
import SmileIcon from 'lucide-react-native/dist/esm/icons/smile';
import SendIcon from 'lucide-react-native/dist/esm/icons/send-horizontal';
import { Icon } from '@/components/ui/icon';
import { useSession } from '@/utility/session/SessionProvider';
import { MessageEncryption } from '@/utility/securedMessage/secured';
import { resolveConversationKeyInteractive } from '@/utility/securedMessage/ConversationKeyResolver';
import {
  buildSignedMessageRow,
  classifySignatureCached,
  type SignatureState,
} from '@/utility/securedMessage/MessageSigning';
import { resolveSenderKeys, type SenderKey } from '@/utility/securedMessage/SenderSigningKeys';
import { PeerKeyPins } from '@/utility/securedMessage/PeerKeyPins';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';
import { messagesCacheKey, readCache, writeCache } from '@/utility/localstorage/snapshot';
import { conversationAPI, messageAPI, reactionAPI, realtimeAPI } from '@/utility/messages';
import {
  Popover,
  PopoverBackdrop,
  PopoverArrow,
  PopoverBody,
  PopoverContent,
} from '@/components/ui/popover';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogBody,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { Button, ButtonText } from '@/components/ui/button';
import { Heading } from '@/components/ui/heading';
import { MessageAction } from '@/components/MessageAction';
import ForwardMessage from '@/components/ForwardMessage';
import { EmojiPicker } from '@/components/EmojiPicker';
import { Files, Message } from '@/utility/types/supabse';
import { announce } from '@/utility/announce';
import { useScreenReaderOn } from '@/utility/overlayAccessibility';

// Fully visible, or filling a tenth of the list: not the sliver of a message
// that is scrolled off, but still one that is taller than the screen.
const ON_SCREEN = { viewAreaCoveragePercentThreshold: 10 };

/**
 * Chat Room Screen
 * 
 * Uses SessionProvider for conversation key management.
 * No conversationKey passed through navigation params.
 */
export default function ChatScreen() {
  const { conversation_id, displayName: displayNameParam, archived } = useLocalSearchParams<{
    conversation_id?: string;
    /** Set for a chat whose other person deleted their account: read-only. */
    archived?: string;
    displayName?: string;
    public_key?: string;
  }>();
  // Starts from the route param; a group rename by any member replaces it (#176).
  const [displayName, setDisplayName] = useState(displayNameParam);
  useEffect(() => {
    setDisplayName(displayNameParam);
  }, [displayNameParam]);
  useEffect(() => {
    if (!conversation_id) return;
    const channel = realtimeAPI.subscribeToConversationRow(conversation_id, (row) => {
      // A DM's title is the peer's name, not conversations.name.
      if (row.is_group && row.name) setDisplayName(row.name);
    });
    return () => {
      supabase.removeChannel(channel);
    };
  }, [conversation_id]);

  const {
    user,
    profile,
    isDarkMode,
    conversationKey,
    currentConversationId,
    getConversationKey,
    setCurrentConversation,
  } = useSession();

  const insets = useSafeAreaInsets();
  const userId = user?.id ?? null;

  // Starts with what the phone has saved; the server's answer replaces it.
  const savedMessages = () =>
    (userId && conversation_id && readCache<Message[]>(userId, messagesCacheKey(conversation_id))) || [];
  const [messages, setMessages] = useState<Message[]>(savedMessages);
  const shownConversationId = useRef(userId ? conversation_id : undefined);
  // The conversation whose messages came from the server, not only from the phone.
  const [syncedConversationId, setSyncedConversationId] = useState<string | null>(null);
  // Newest first, for the inverted list.
  const listData = useMemo(() => [...messages].reverse(), [messages]);

  // Screen readers follow the order of the native views, which an inverted list
  // has newest first. With one on, the list is a normal one, oldest first.
  const screenReaderOn = useScreenReaderOn();
  const listRef = useRef<FlatList<Message>>(null);
  // Messages on screen: the only ones a screen reader is given. Null until known.
  const [visibleIds, setVisibleIds] = useState<Set<string> | null>(null);
  const onViewableItemsChanged = useCallback(({ viewableItems }: { viewableItems: ViewToken<Message>[] }) => {
    setVisibleIds(new Set(viewableItems.map(({ key }) => key)));
  }, []);
  // A normal list doesn't stay on the newest message by itself.
  const scroll = useRef({ y: 0, atEnd: true });
  const stayAtEnd = () => {
    if (!scroll.current.atEnd || showReaction) return;
    // A frame later: Android still has the old size when these events arrive.
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated: false }));
  };
  const onReaderScroll = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { y } = e.contentOffset;
    // The same offset means the content or keyboard changed size, not a scroll.
    if (y === scroll.current.y) return;
    scroll.current = { y, atEnd: y + e.layoutMeasurement.height >= e.contentSize.height - 40 };
  };
  useEffect(() => {
    scroll.current = { y: 0, atEnd: true };
    setVisibleIds(null);
  }, [screenReaderOn, conversation_id]);

  const [showReaction, setShowReaction] = useState(false);

  // Message whose action menu (react / edit / forward / delete) is open.
  const [activeMessage, setActiveMessage] = useState<string>('');
  // Message being edited in the composer, with its text to load into it. Kept
  // apart from activeMessage so that closing a menu or dialog can never turn the
  // next send into an edit.
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const editingMessageId = editing?.id ?? null;
  const [activeReaction, setActiveReaction] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const [modalVisible, setModalVisible] = useState(false);
  const [activeImageUrl, setActiveImageUrl] = useState<string>('');

  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showForwardDialog, setShowForwardDialog] = useState(false);

  const [messageToDelete, setMessageToDelete] = useState<string | null>(null);
  const [keyError, setKeyError] = useState<string | null>(null);

  // Sender signatures (security #8c): message id -> what the reader is told.
  const [signatureStates, setSignatureStates] = useState<Record<string, SignatureState>>({});
  const senderKeysRef = useRef(new Map<string, SenderKey>());
  const promptedSendersRef = useRef(new Set<string>());
  // Bumped when the user trusts a changed key, so the messages are checked again.
  const [trustedKeysVersion, setTrustedKeysVersion] = useState(0);

  // Plaintext per message (id + nonce, which an edit changes), so a message is
  // decrypted once instead of on every render. Dropped when the key changes.
  const plaintextCache = useRef<{ key: Uint8Array | null; byMessage: Map<string, string> }>({
    key: null,
    byMessage: new Map(),
  });
  // Messages from others that arrived while this chat is open, for a screen
  // reader to say once their sender has been checked.
  const toAnnounce = useRef(new Set<string>());
  const navigation = useNavigation();
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();

  // Close the action menu and drop the selected message.
  const closeMessageActions = () => {
    setShowReaction(false);
    setActiveMessage('');
  };

  const cancelEditing = () => setEditing(null);

  // Load conversation key when conversation_id changes
  useEffect(() => {
    if (!conversation_id || !userId) return;

    const loadKey = async () => {
      try {
        // Check if this is the current conversation
        if (currentConversationId === conversation_id && conversationKey) {
          // Key already loaded
          setKeyError(null);
          return;
        }

        // Try to get key from manager
        const key = await getConversationKey(conversation_id);
        if (key) {
          await setCurrentConversation(conversation_id, key);
          setKeyError(null);
          return;
        }

        /*
          Not held locally, so unwrap it from this user's participant row. The
          resolver looks up who is expected to have wrapped it itself, rather
          than trusting the `public_key` notification param as that identity -
          a route param is not a source either of us can vouch for.
        */
        const lookup = await resolveConversationKeyInteractive(conversation_id, userId);

        if (lookup.status === 'found') {
          await setCurrentConversation(conversation_id, lookup.key);
          setKeyError(null);
          return;
        }

        if (lookup.status === 'untrusted') {
          setKeyError('You did not accept this contact’s new security key, so this conversation cannot be opened.');
          return;
        }

        setKeyError(
          lookup.status === 'absent'
            ? 'No conversation key is stored for this account yet. Open the chat from the list, or sync your keys from your other device.'
            : 'Failed to unwrap conversation key. Please go back and try again.'
        );
      } catch (error) {
        console.error('Error loading conversation key:', error);
        setKeyError('Failed to load conversation key.');
      }
    };

    loadKey();
  }, [conversation_id, userId, currentConversationId, conversationKey, getConversationKey, setCurrentConversation]);

  /*
    Decryption runs inside render, so an unreadable message would otherwise take
    the whole chat screen down instead of just that one bubble. A message that
    will not open means this device holds a different conversation key than the
    sender used, so fail soft and keep the rest of the conversation usable.
  */
  function safeDecrypt(
    message: {
      content?: string | null;
      nonce?: string | null;
      wrapped_key?: string | null;
      key_nonce?: string | null;
    },
    key: Uint8Array | null
  ): string {
    if (!key) {
      return '';
    }

    try {
      return MessageEncryption.decryptMessage(
        {
          ciphertext: message.content ?? '',
          nonce: message.nonce ?? '',
          wrappedKey: message.wrapped_key ?? '',
          keyNonce: message.key_nonce ?? '',
        },
        key
      );
    } catch (error) {
      console.error('Unable to decrypt message:', error);
      return 'Message cannot be decrypted on this device';
    }
  }

  function decryptCached(message: Message, key: Uint8Array | null): string {
    if (!message.id) return safeDecrypt(message, key);
    const cache = plaintextCache.current;
    if (cache.key !== key) {
      cache.key = key;
      cache.byMessage.clear();
    }
    const id = `${message.id}:${message.nonce ?? ''}`;
    let text = cache.byMessage.get(id);
    if (text === undefined) {
      text = safeDecrypt(message, key);
      cache.byMessage.set(id, text);
    }
    return text;
  }
  // The name is the way to the chat's photos, files and settings.
  useEffect(() => {
    if (!displayName) return;
    const color = isDarkMode === 'dark' ? '#f5f5f5' : '#171717';
    navigation.setOptions({
      headerTitle: () => (
        <Pressable
          testID={automationLocatorsDataState.chatScreen.editChatRoomButton}
          accessibilityRole="button"
          accessibilityLabel={displayName}
          accessibilityHint="Opens photos, files and chat settings"
          onPress={() =>
            router.push({
              pathname: '/tabs/msg/ChatRoomEditing',
              params: { conversation_id, displayName },
            })
          }
          // Leaves room for the back button on both sides, as iOS centres the title.
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, maxWidth: windowWidth - 144 }}
        >
          <Text numberOfLines={1} className="text-lg font-semibold" style={{ color, flexShrink: 1 }}>
            {displayName}
          </Text>
          <Icon as={ChevronRightIcon} size="sm" style={{ color, marginLeft: 4 }} />
        </Pressable>
      ),
    });
    // router is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, displayName, conversation_id, isDarkMode, windowWidth]);

  // Load messages
  useEffect(() => {
    if (!conversation_id || !userId) return;

    let isMounted = true;
    // Inserts that land while a load is in flight: its result may not have them.
    const arrived = new Set<string>();

    async function loadMessages() {
      arrived.clear();
      try {
        const { data, error } = await supabase
          .rpc('get_messages_with_reactions', { convo_id: conversation_id })
          .limit(30);

        if (error) {
          console.warn('Error loading messages', error);
          return;
        }

        if (isMounted && data) {
          setSyncedConversationId(conversation_id ?? null);
          const loaded = data as Message[];
          const loadedIds = new Set(loaded.map((m) => m.id));
          setMessages((prev) => [
            ...loaded,
            ...prev.filter((m) => m.id && arrived.has(m.id) && !loadedIds.has(m.id)),
          ]);
        }
      } catch (error) {
        console.error('Error in loadMessages:', error);
      }
    }

    // Another chat opened in this same screen (a notification tap).
    if (shownConversationId.current !== conversation_id) {
      shownConversationId.current = conversation_id;
      setMessages(savedMessages());
      setSyncedConversationId(null);
    }

    loadMessages();

    // Set up real-time subscription for new messages with INSERT, UPDATE, DELETE
    const channel = supabase
      .channel(`public:messages:conversation_id=eq.${conversation_id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversation_id}`,
        },
        (payload) => {
           messageAPI.refreshMessage(payload.new.id).then((newMsg) => {
            if(newMsg?.data){
              // refreshMessage nests the sender under `profiles`; the initial load
              // (get_messages_with_reactions) has `displayname` on the message itself.
              const row = newMsg.data as Message & { profiles?: { displayname?: string | null } };
              const msg: Message = { ...row, displayname: row.profiles?.displayname ?? '' };
              if (msg.id) arrived.add(msg.id);
              if (msg.id && msg.sender_id !== userId) toAnnounce.current.add(msg.id);
              setMessages((prev) =>
                prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
              );
            }
          });
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${conversation_id}`,
        },
        (payload) => {
          // payload.new is the bare messages row: merge it so the fields only the
          // initial load provides (displayname, files, reactions) are kept.
          const updatedMsg = payload.new as Message;
          setMessages((prev) =>
            prev.map((msg) => (msg.id === updatedMsg.id ? { ...msg, ...updatedMsg } : msg))
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          // No filter: a deleted row only carries its id, so a filter on
          // conversation_id never matches.
        },
        (payload) => {
          const deletedMsg = payload.old as Message;
          if (deletedMsg.id) arrived.delete(deletedMsg.id);
          setMessages((prev) => prev.filter((msg) => msg.id !== deletedMsg.id));
        }
      )
      .on(
        'postgres_changes',
        // Reactions have no conversation_id to filter on; RLS limits them to
        // this user's conversations, and other rooms' ids match nothing here.
        { event: '*', schema: 'public', table: 'reactions' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setMessages((prev) =>
              prev.map((m) =>
                m.reactions?.some((r) => r.id === payload.old.id)
                  ? { ...m, reactions: m.reactions.filter((r) => r.id !== payload.old.id) }
                  : m
              )
            );
            return;
          }
          const reaction = payload.new as NonNullable<Message['reactions']>[number] & { message_id: string };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === reaction.message_id
                ? { ...m, reactions: [...(m.reactions ?? []).filter((r) => r.id !== reaction.id), reaction] }
                : m
            )
          );
        }
      )
      // Also fires after a reconnect. Realtime doesn't replay what was missed.
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') loadMessages();
      });

    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadMessages();
    });

    return () => {
      isMounted = false;
      appState.remove();
      try {
        supabase.removeChannel(channel);
      } catch (e) {
        // fallback for older client versions
        // @ts-ignore
        channel.unsubscribe();
      }
    };
  }, [conversation_id, userId]);

  // Keep the phone's copy current, including edits, deletes and reactions.
  useEffect(() => {
    if (!userId || !conversation_id || syncedConversationId !== conversation_id) return;
    const rows = messages.filter((m) => m.conversation_id === conversation_id).slice(-25);
    writeCache(userId, messagesCacheKey(conversation_id), rows);
  }, [messages, syncedConversationId, conversation_id, userId]);

  // Check each message's sender signature (security #8c).
  useEffect(() => {
    if (!userId || messages.length === 0) return;
    let cancelled = false;

    const check = async () => {
      const keys = senderKeysRef.current;
      // Senders with no key yet (not published, or not loaded) are asked for again.
      const missing = [...new Set(messages.map((m) => m.sender_id ?? ''))].filter(
        (id) => id && !keys.get(id)?.key
      );
      if (missing.length > 0) {
        const resolved = await resolveSenderKeys(userId, missing);
        resolved.forEach((k, id) => keys.set(id, k));
      }

      // A changed signing key is confirmed once per sender, like SEC-7. Until
      // the user trusts it, messages signed with the new key show the warning.
      for (const [peerId, k] of keys) {
        if (!k.changedTo || promptedSendersRef.current.has(peerId)) continue;
        promptedSendersRef.current.add(peerId);
        const name = messages.find((m) => m.sender_id === peerId)?.displayname ?? '';
        if (await PeerKeyPins.confirmPeerKeyChange(name)) {
          await PeerKeyPins.trustPeerSigningKey(userId, peerId, k.changedTo);
          // Looked up again, which also re-pins the PQ key cleared by the trust.
          keys.set(peerId, (await resolveSenderKeys(userId, [peerId])).get(peerId) ?? { key: k.changedTo });
          setTrustedKeysVersion((v) => v + 1);
        }
      }
      if (cancelled) return;

      const next: Record<string, SignatureState> = {};
      for (const m of messages) {
        if (!m.id) continue;
        const senderKey = keys.get(m.sender_id ?? '');
        next[m.id] = classifySignatureCached(m, senderKey?.key ?? null, senderKey?.pq);
        // Each check takes milliseconds: let the UI thread run in between.
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (cancelled) return;
      }
      setSignatureStates(next);
    };

    check().catch((error) => console.warn('Signature check failed:', error));
    return () => {
      cancelled = true;
    };
  }, [messages, userId, trustedKeysVersion]);

  useEffect(() => {
    for (const id of [...toAnnounce.current]) {
      const m = messages.find((msg) => msg.id === id);
      if (m && !signatureStates[id]) continue; // Not checked yet.
      toAnnounce.current.delete(id);
      if (!m || !conversationKey || !navigation.isFocused() || AppState.currentState !== 'active') continue;
      const body =
        m.message_type === 'text'
          ? decryptCached(m, conversationKey)
          : m.message_type?.includes('image')
            ? 'sent a photo'
            : 'sent a file';
      const warning = signatureStates[id] === 'invalid' ? ". Couldn't verify who sent this" : '';
      announce(`${m.displayname?.trim() || 'New message'}: ${body}${warning}`);
    }
    // decryptCached only reads refs and its arguments.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signatureStates, messages, conversationKey]);

  useEffect(() => {
    if (!messageToDelete || !conversation_id) return;
    if(conversation_id && messages?.length && messageToDelete) {
      //Ignore it the purpoe is to redener the messageToDelete.
    }
  }, [messages, messageToDelete, conversation_id]);
  
  //Handle delete message
  const handleDeleteMessage = async (messageId: string) => {
    if (!messageId) {
      Alert.alert('Error', 'Message ID not available');
      return;
    }

    try {
      const result = await messageAPI.deleteMessage(messageId);
      if (result.error) {
        Alert.alert('Error', 'Failed to delete message');
        return;
      }

      // Only once the server has actually removed it.
      setMessages((prev) => prev.filter((msg) => msg.id !== messageId));
      announce('Message deleted');
    } catch (error) {
      console.error('Error in handleDeleteMessage:', error);
      Alert.alert('Error', 'Failed to delete message');
    }
    finally {
      setMessageToDelete(null);
      setActiveMessage('');
      setShowReaction(false);
      setShowDeleteDialog(false);
    }
  }

  //Forward text message with encryption
  const forwardTextMessage = async (messageToForward: Message, forwardConversationId: string) => {
    /*
      `content` is this room's ciphertext, so open it with this room's key before
      re-encrypting for the target. Not safeDecrypt: its fallback text would be
      forwarded as if it were the message.
    */
    if (!conversationKey) throw new Error('No conversation key for this room');
    const plainText = MessageEncryption.decryptMessage(
      {
        ciphertext: messageToForward.content ?? '',
        nonce: messageToForward.nonce ?? '',
        wrappedKey: messageToForward.wrapped_key ?? '',
        keyNonce: messageToForward.key_nonce ?? '',
      },
      conversationKey
    );

    // The target chat may never have been opened on this device, so fall back
    // to unwrapping its key from this user's participant row. Never mint one here.
    let forwardPartyKey = await getConversationKey(forwardConversationId);
    if (!forwardPartyKey && userId) {
      const lookup = await resolveConversationKeyInteractive(forwardConversationId, userId);
      if (lookup.status === 'found') forwardPartyKey = lookup.key;
    }
    if (!forwardPartyKey) throw new Error('No conversation key for forward target');

    // Encrypt and send the forwarded message
    const encryptedMessage = MessageEncryption.encryptMessage(plainText, forwardPartyKey);
    if (!userId) throw new Error('No signed-in user to forward as');
    // Signed by the person forwarding, not the original sender (security #8c).
    const msg: Message = {
      ...buildSignedMessageRow({
        conversationId: forwardConversationId,
        senderId: userId,
        messageType: messageToForward.message_type || 'text',
        envelope: encryptedMessage,
      }),
      is_forward: true,
    };
    const { error } = await messageAPI.forwardMessage(msg)

    if (error) {
      console.warn('Error forwarding message', error.message);
      Alert.alert('Error', 'Failed to forward message to some recipients');
    }
  };

  //Forward file or image message with file reference
  const forwardFileOrImageMessage = async (messageToForward: Message, forwardConversationId: string) => {
    let newContent = messageToForward?.content;
    let newNonce = messageToForward?.nonce;
    let newWrappedKey = messageToForward?.wrapped_key;
    let newKeyNonce = messageToForward?.key_nonce;

    /*
      An encrypted attachment's descriptor (name, mime, per-file key) is
      wrapped for THIS room's conversation key, so it has to be opened here
      and re-encrypted for the target conversation. The underlying ciphertext
      blob in storage is untouched and reused via the files row below.
      Attachments sent before encryption shipped have no nonce and are
      forwarded as-is, same as today.
    */
    if (messageToForward?.nonce) {
      if (!conversationKey) throw new Error('No conversation key for this room');
      const descriptorJson = MessageEncryption.decryptMessage(
        {
          ciphertext: messageToForward.content ?? '',
          nonce: messageToForward.nonce ?? '',
          wrappedKey: messageToForward.wrapped_key ?? '',
          keyNonce: messageToForward.key_nonce ?? '',
        },
        conversationKey
      );

      let forwardPartyKey = await getConversationKey(forwardConversationId);
      if (!forwardPartyKey && userId) {
        const lookup = await resolveConversationKeyInteractive(forwardConversationId, userId);
        if (lookup.status === 'found') forwardPartyKey = lookup.key;
      }
      if (!forwardPartyKey) throw new Error('No conversation key for forward target');

      const encryptedDescriptor = MessageEncryption.encryptMessage(descriptorJson, forwardPartyKey);
      newContent = encryptedDescriptor.ciphertext;
      newNonce = encryptedDescriptor.nonce;
      newWrappedKey = encryptedDescriptor.wrappedKey;
      newKeyNonce = encryptedDescriptor.keyNonce;
    }

    //Forward the message first and get the id for the new conversation.
    if (!userId) throw new Error('No signed-in user to forward as');
    const newFwdMessage: Message = {
      ...buildSignedMessageRow({
        conversationId: forwardConversationId,
        senderId: userId,
        messageType: messageToForward?.message_type || 'text',
        envelope: {
          ciphertext: newContent,
          nonce: newNonce,
          wrappedKey: newWrappedKey,
          keyNonce: newKeyNonce,
        },
      }),
      is_forward: true,
    };
    // insert new message first
    const { data: dataFwdMsg, error: fwdError } = await messageAPI.forwardMessage(newFwdMessage)

    if (fwdError) throw fwdError;

    // Retrieve the files or images information to create reference in table files for new conversation.
    const {data: msg, error: msgError} = await messageAPI.getMessageWithFileOrImage(messageToForward?.id || '', conversation_id || '');

    if (msgError) throw msgError;

    if (msg?.files) {
      
      
      const retrievedFileInformation = msg.files[0];
      //New Files or images information as reference for new conversation.
      const newFwdFileOrImage: Files = {
        message_id: dataFwdMsg?.id, //Upate new message id
        bucket_name: retrievedFileInformation?.bucket_name,
        filepath: retrievedFileInformation?.filepath,
        filename: retrievedFileInformation?.filename,
        file_size: retrievedFileInformation?.file_size || 0,
        original_name: retrievedFileInformation?.original_name || '',
        token: retrievedFileInformation?.token,
        mime_type: retrievedFileInformation?.mime_type,
        created_at: new Date().toISOString(),
        expiry_date: new Date(Date.now() + 60 * 60 * 24 * 365 * 1000).toISOString(), // 1 year
        status: true
      
      }

      //Insert a new message to new conversation.
      const { error: fwdFileError} = await filesAPI.insertFilesMessages(newFwdFileOrImage);
      

      if (fwdFileError) {
        console.warn('Error forwarding message', fwdFileError?.message);
        Alert.alert('Error', 'Failed to forward message to some recipients');
      }
    }
  };

  //Render message content based on type
  const renderMessageContent = (m: Message, url: string, data: Files | null, isCurrentUser: boolean) => {
    // Image message
    if (m?.message_type?.includes('image')) {
      if (url === 'INACTIVE') {
        return <Text>File/ image not available</Text>;
      }
      return (
        <EncryptedAttachment
          message={m}
          file={data}
          conversationKey={conversationKey}
          kind="image"
          sender={senderLabel(m)}
          optionProps={messageOptionProps(m)}
          onPressImage={(uri) => {
            setActiveImageUrl(uri);
            setModalVisible(true);
          }}
          onLongPress={() => {
            setShowReaction(true);
            setActiveMessage(m.id ?? '');
          }}
        />
      );
    }

    // File message
    if (m?.message_type?.includes('file')) {
      return (
        <EncryptedAttachment
          message={m}
          file={data}
          conversationKey={conversationKey}
          kind="file"
          sender={senderLabel(m)}
          optionProps={messageOptionProps(m)}
          isCurrentUser={isCurrentUser}
          onLongPress={() => {
            setShowReaction(true);
            setActiveMessage(m.id ?? '');
          }}
        />
      );
    }

    // Text message
    return (
      <Text
        className={`text-lg ${isCurrentUser ? 'text-white' : 'text-black'} font-semibold`}
      >
        {m?.message_type === 'text' ? decryptCached(m, conversationKey) : null}
      </Text>
    );
  };

  //Handle forward message
  const handleForwardMessage = async (recipientId: Array<string>) => {

    const messageToForward = messages.find((msg) => 
      msg.id === activeMessage && msg.conversation_id === conversation_id
    )

    if (!messageToForward?.id || !messageToForward.content || !recipientId) {
      Alert.alert('Error', 'Message or Recipient ID not available');
      return;
    }
    try {
      // Await every recipient so failures reach the catch below and the dialog
      // stays open (showing "Forwarding...") until the work is actually done.
      await Promise.all(recipientId.map(async (recipient) => {
        // get the conversation ID
        const conversation = await conversationAPI.verifyDMConversation(recipient);

        if (conversation?.data?.conversation_id) {
          if (messageToForward?.message_type === 'text') {
            await forwardTextMessage(messageToForward, conversation.data.conversation_id);
          } else {
            await forwardFileOrImageMessage(messageToForward, conversation.data.conversation_id);
          }
        }
      }));

    } catch (error) {
      console.error('Error in handleForwardMessage:', error);
      Alert.alert('Error', 'Failed to forward message');
    }
  }

  //Handle reaction
  const handleReaction = async (messageId: string, emoji: string) => {
    if (!userId || !profile) {
      Alert.alert('Error', 'User session not available');
      return;
    }

    try {
      const verify = await reactionAPI.verifyReaction(userId, messageId);
      if (!verify.data) {
        await reactionAPI.insertReaction(userId, profile.displayname ?? '', emoji, messageId);
      } else {
        await reactionAPI.updateReaction(userId, emoji, messageId);
      }
    } catch (error) {
      console.error('Error handling reaction:', error);
      Alert.alert('Error', 'Failed to add reaction');
    }
    finally {
      setActiveMessage('');
      setShowReaction(false);

    }
  };

  


  // Handle send message
  async function handleSend(text: string): Promise<boolean> {
    if (!text.trim() || !conversation_id || !conversationKey || !userId) {
      if (!conversationKey) {
        Alert.alert('Error', 'Conversation key not available. Please try again.');
      }
      return false;
    }

    setLoading(true);

    try {
      const encryptedMSG = MessageEncryption.encryptMessage(text, conversationKey);
      // Check if editing or new message
      if(editingMessageId) {
        // Signed again over the same id, so the edit is still attributable.
        const signed = buildSignedMessageRow({
          id: editingMessageId,
          conversationId: conversation_id,
          senderId: userId,
          messageType: 'text',
          envelope: encryptedMSG,
        });
        const { error } = await supabase
        .from('messages')
        .update({
          content: signed.content,
          nonce: signed.nonce,
          key_nonce: signed.key_nonce,
          wrapped_key: signed.wrapped_key,
          signature: signed.signature,
          pq_signature: signed.pq_signature })
        .eq('id', editingMessageId)
        .eq('sender_id', userId);
        

        if (error) {
          console.warn('Error editing message', error.message);
          Alert.alert('Error', 'Failed to edit message');
        } else {
          setEditing(null);
          announce('Message edited');
          return true;
        }
      }
      else {
        const row = buildSignedMessageRow({
          conversationId: conversation_id,
          senderId: userId,
          messageType: 'text',
          envelope: encryptedMSG,
        });
        const { error } = await supabase.from('messages').insert([row]);

          if (error) {
          console.warn('Error sending message', error.message);
          Alert.alert('Error', 'Failed to send message');
        } else {
          // Shown now: the realtime copy is late, or missed right after a reconnect.
          const sent: Message = { ...row, created_at: new Date().toISOString(), displayname: profile?.displayname ?? '', reactions: [], files: [] };
          setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
          announce('Message sent');
          return true;
        }
    }
       

      
    } catch (error) {
      console.error('Error in handleSend:', error);
      Alert.alert('Error', 'Failed to send message');
    } finally {
      setLoading(false);
      closeMessageActions();
    }
    return false;
  }

  // Handle image picking and uploading
  async function pickImage() {
    if (!conversation_id || !userId) {
      Alert.alert('Error', 'Session not available');
      return;
    }

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permission.granted) {
      Alert.alert('Permission Denied', 'We need permission to access your photo library.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 1,
    });

    if (!result.canceled && conversation_id) {
      if (!conversationKey) {
        Alert.alert('Error', 'Conversation key not available. Please try again.');
        return;
      }
      setLoading(true);
      try {
        await storageAPIs.uploadImageToSupabase(result.assets[0], conversation_id, userId, conversationKey);
      } catch (error) {
        Alert.alert('Error', 'Failed to upload image');
      } finally {
        setLoading(false);
      }
    }
  }

  async function pickFile() {
    if (!conversation_id || !userId) {
      Alert.alert('Error', 'Session not available');
      return;
    }
    if (!conversationKey) {
      Alert.alert('Error', 'Conversation key not available. Please try again.');
      return;
    }

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
      });

      if (result.assets && result.assets.length > 0 && conversation_id) {
        const file = result.assets[0];

        setLoading(true);
        try {
          await storageAPIs.uploadFileToSupabase(file, conversation_id, userId, conversationKey);
        } catch (error) {
          Alert.alert('Error', 'Failed to upload file');
        } finally {
          setLoading(false);
        }
      }
    } catch (e) {
      Alert.alert('Permission Error', 'Unable to access files. Please check your permissions.');
      console.warn(e);
    }
  }

  // Show error if key is missing
  if (keyError) {
    return (
      <Box className="flex-1 bg-white dark:bg-black items-center justify-center p-4">
        <Text className="text-red-700 dark:text-red-400 text-center mb-4">{keyError}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.back()}
          className="min-h-12 justify-center bg-blue-600 px-4 py-2 rounded-lg"
        >
          <Text className="text-white">Go Back</Text>
        </Pressable>
      </Box>
    );
  }

  // Show loading if key not ready
  if (!conversationKey || currentConversationId !== conversation_id) {
    return (
      <Box className="flex-1 bg-white dark:bg-black items-center justify-center">
        <Text className="text-gray-600 dark:text-gray-400">Loading conversation...</Text>
      </Box>
    );
  }

  if (!userId) {
    return (
      <Box className="flex-1 bg-white dark:bg-black items-center justify-center">
        <Text className="text-gray-600 dark:text-gray-400">Please log in to view messages</Text>
      </Box>
    );
  }

  //Get decrypted message text or empty string
  const getDecryptedMessageText = (message: Message): string => {
    if (message.message_type === 'text') {
      return decryptCached(message, conversationKey);
    }
    return '';
  };

  // What a screen reader says before the message: who sent it.
  const senderLabel = (m: Message): string => {
    const name = m.sender_id === userId ? 'You' : m.displayname?.trim() ?? '';
    return m.is_forward ? `${name} forwarded`.trim() : name;
  };

  // Long press can't be found with a screen reader, so the same menu is also a
  // custom action on the message.
  const messageOptionProps = (m: Message) => {
    if (archived) return {};
    const isOpen = showReaction && activeMessage === m.id;
    return {
      accessibilityActions: [{ name: 'options', label: isOpen ? 'Close message options' : 'Message options' }],
      onAccessibilityAction: () => {
        setShowReaction(!isOpen);
        setActiveMessage(isOpen ? '' : m.id ?? '');
      },
    };
  };

  //Get message preview for forwarding
  const getMessagePreview = (): string => {
    const activeMsg = messages.find((msg) => msg.id === activeMessage);

    if (activeMsg?.message_type === 'text') {
      return decryptCached(activeMsg, conversationKey);
    }

    // Encrypted attachment: `content` is the ciphertext descriptor, not a
    // name - decrypt it to show the filename instead of raw ciphertext.
    if (activeMsg?.nonce) {
      try {
        const descriptor = JSON.parse(decryptCached(activeMsg, conversationKey));
        return descriptor?.name ? String(descriptor.name).toUpperCase() : '';
      } catch {
        return '';
      }
    }

    return activeMsg?.content?.toUpperCase() || '';
  };

  return (
    <KeyboardSpace>
      <Box
        className="relative flex-1"
        style={{ backgroundColor: isDarkMode === 'dark' ? '#000' : '#F4F6FB' }}
        // A tap that no message or button takes closes the reaction panel.
        onStartShouldSetResponder={() => showReaction}
        onResponderRelease={closeMessageActions}
      >
        {messages.length === 0 ? (
          <Box className="flex-1 items-center mt-12">
            <Text className="text-gray-600 dark:text-gray-400 text-center">
              {archived ? 'No messages' : 'No messages yet — start a conversation!'}
            </Text>
          </Box>
        ) : (
          <FlatList
            // Switching between the two needs a new list.
            key={screenReaderOn ? `reader-${conversation_id}` : 'inverted'}
            ref={listRef}
            data={screenReaderOn ? messages : listData}
            inverted={!screenReaderOn}
            {...(screenReaderOn && {
              // All of them, or the end isn't known yet when it scrolls there.
              initialNumToRender: messages.length,
              onContentSizeChange: stayAtEnd,
              onLayout: stayAtEnd,
              onScroll: onReaderScroll,
              onViewableItemsChanged,
              viewabilityConfig: ON_SCREEN,
            })}
            keyExtractor={(m, index) => m.id ?? String(index)}
            style={{ flex: 1 }}
            // When inverted, flex-end is the top: a short chat starts under the header.
            contentContainerStyle={{ flexGrow: 1, justifyContent: screenReaderOn ? 'flex-start' : 'flex-end', paddingHorizontal: 16, paddingVertical: 12 }}
            keyboardShouldPersistTaps="handled"
            // With the keyboard open the list takes these taps itself. Android closes it on long press; iOS may not.
            onResponderRelease={() => {
              if (showReaction && Keyboard.isVisible()) closeMessageActions();
            }}
            renderItem={({ item: m, index }) => {
              const isCurrentUser = m.sender_id === userId;
              // Check if the previous message is from the same sender
              // Newest first, so the earlier message is the next item.
              const previousMessage = (screenReaderOn ? messages[index - 1] : listData[index + 1]) ?? null;
              const isOffScreen =
                screenReaderOn && !!visibleIds && !visibleIds.has(m.id ?? String(index)) && activeMessage !== m.id;
              const isSameSenderAsPrevious = previousMessage?.sender_id === m.sender_id;
              // Only show username if it's not the current user and sender is different from previous message
              const shouldShowUsername = !isCurrentUser && !isSameSenderAsPrevious;
              //console.log('Rendering message from:', m.displayname);
              let url: string = '';
              const data = m.files?.[0] ?? null;
          
              if(m?.files  && (m?.message_type?.includes('image')|| m?.message_type?.includes('file'))){
                url = utilityFunction.buildFileUrl(data);
              }

              return (
                <Pressable
                  // A touch target only. As an accessibility element it would
                  // hide the attachment, reactions and menu inside it.
                  accessible={false}
                  accessibilityElementsHidden={isOffScreen}
                  importantForAccessibility={isOffScreen ? 'no-hide-descendants' : 'no'}
                  onLongPress={archived ? undefined : () => {
                    setShowReaction(true);
                    setActiveMessage(m.id ?? '');
                  }}
                  onPress={() => {
                    setShowReaction(false);
                    setActiveMessage('');
                  }}
                >
                  
                  {/* active message want to reaction or delete */}
                  {showReaction && activeMessage == m.id && (
                        <View style={{ alignSelf: isCurrentUser ? 'flex-end' : 'flex-start' }}
                              onStartShouldSetResponder={() => true}
                              onResponderTerminationRequest={() => false}
                              onTouchEnd={(e) => { e.stopPropagation() }}>
                        <MessageAction 
                          messageId = {m.id}
                          msg_type = {m?.message_type || ''}
                          onReaction = {handleReaction}
                          isDarkMode = {isDarkMode === 'dark'}
                          onEdit={isCurrentUser ? () => {
                            if (m.id) setEditing({ id: m.id, text: getDecryptedMessageText(m) });
                            closeMessageActions();
                          } : undefined}
                          onForward={() => {
                            // An open keyboard swallows the first tap on a recipient
                            // and leaves stale padding on the input bar when it closes.
                            Keyboard.dismiss();
                            setShowReaction(false);
                            setShowForwardDialog(true)
                          }}
                          onDelete={isCurrentUser ? () => {
                            setShowDeleteDialog(true)
                            setMessageToDelete(m.id ?? '');
                          } : undefined}/>
                        </View>
                  )}
         
                  
                  {/*Display username*/}
                  { shouldShowUsername ?  
                    <Box className={'flex-row mb-2 justify-start'}> 
                      <Text className="text-xs text-gray-600 dark:text-gray-400">{m.displayname}</Text>
                    </Box>: <></> }
                  
                  <Box
                    className={`flex-row mb-2 ${isCurrentUser ? 'justify-end' : 'justify-start'}`}
                  >
                    <Box
                      // Attachments carry their own label and actions.
                      {...(m.message_type === 'text'
                        ? {
                            accessible: true,
                            accessibilityLabel: [senderLabel(m), getDecryptedMessageText(m)].filter(Boolean).join(': '),
                            ...messageOptionProps(m),
                          }
                        : {})}
                      className={`max-w-xs px-3 py-2 rounded-2xl ${
                        isCurrentUser
                          ? 'bg-blue-600 rounded-br-none'
                          : `rounded-bl-none ${isDarkMode === 'dark' ? 'bg-gray-200' : 'bg-white border border-gray-200'}`
                      }`}> 
                      {m.is_forward ? <Text><Icon as={ForwardIcon} size="md" className={`${isCurrentUser? 'text-white': 'text-gray-700'}`} /></Text> : null}
                      {renderMessageContent(m, url, data, isCurrentUser)}
                    </Box>
                  </Box>
                  {m.id && signatureStates[m.id] === 'invalid' ? (
                    <Box className={`flex-row -mt-1 mb-2 ${isCurrentUser ? 'justify-end' : 'justify-start'}`}>
                      <Text
                        testID={automationLocatorsDataState.chatScreen.signatureWarning}
                        className="text-xs text-red-700 dark:text-red-400"
                      >
                        ⚠ Couldn't verify who sent this
                      </Text>
                    </Box>
                  ) : null}
                  {/*Reaction loading*/}
                  <Box
                    className={`flex-row mb-2 ${isCurrentUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {m?.reactions?.map((r) => (
                        <Box key={r.id} className='z-40 mx-1'>
                          <Popover
                            isOpen = {activeReaction === r.id}
                            onClose = {() => setActiveReaction('')}
                            onOpen = {() => setActiveReaction(r.id)}
                            placement = "top"
                            size = "md"
                            trigger = {(triggerProps) => {
                              return (
                                <Pressable
                                  {...triggerProps}
                                  // Not a button: the popover only shows the
                                  // name, which the label already says.
                                  accessibilityRole="text"
                                  hitSlop={12}
                                  accessibilityLabel={r.sender_username ? `${r.emoji} from ${r.sender_username}` : r.emoji}
                                >
                                  <Text>{r.emoji}</Text>
                                </Pressable>
                              );
                            }}
                          >
                            <PopoverBackdrop />
                            <PopoverContent>
                              <PopoverArrow />
                              <PopoverBody>
                                <Text>{r.sender_username}</Text>
                              </PopoverBody>
                            </PopoverContent>
                          </Popover>
                          
                        </Box>
                        
                      ))}
                  </Box>
                </Pressable>

              );
            }}
          />
        )}

        {/* ZoomImage Modal - Rendered at top level */}
        <ZoomImage
          image={activeImageUrl}
          visible={modalVisible}
          onClose={() => setModalVisible(false)}
        />

        {/* Delete Confirmation Dialog - Rendered globally to avoid blocking other interactions */}
        <AlertDialog
          isOpen={showDeleteDialog}
          onClose={() => {
            setShowDeleteDialog(false);
            setMessageToDelete(null);
            closeMessageActions();
          }}
          size="md">
          <AlertDialogContent>
            <AlertDialogHeader>
              <Heading className="text-typography-950 font-semibold" size="md">
                <Text>Delete message?</Text>
              </Heading>
            </AlertDialogHeader>
            <AlertDialogBody>
              <Text size="sm">
                Delete the message cannot be undone. Are you sure you want to delete the message?
              </Text>
            </AlertDialogBody>
            <AlertDialogFooter>
              <Button
                testID={automationLocatorsDataState.chatScreen.cancelDeleteMessageButton}
                variant="outline"
                action="secondary"
                onPress={() => {
                    setShowDeleteDialog(false)
                    setMessageToDelete(null);
                    closeMessageActions();
                  }}
                size="sm"
              >
                <ButtonText>Cancel</ButtonText>
              </Button>
              <Button testID={automationLocatorsDataState.chatScreen.confirmDeleteMessageButton} size="sm" action="negative" onPress={() => {
                if (messageToDelete) {
                  handleDeleteMessage(messageToDelete);
                }
              }}>
                <ButtonText>Delete</ButtonText>
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
              {/*Forward message*/}
        <ForwardMessage
          isOpen = {showForwardDialog}
          onClose = {() => {
            setShowForwardDialog(false)
            closeMessageActions();
          }}
          onForward = {(_message, recipientIds) => handleForwardMessage(recipientIds)}
          messagePreview = {getMessagePreview()}
        /> 
        {/* Input Bar */}
        {archived ? (
          <Text className="px-4 pt-3 text-center text-gray-600 dark:text-gray-400" style={{ paddingBottom: insets.bottom + 12 }}>
            This account was deleted. You can't send messages here.
          </Text>
        ) : (
        <View onTouchStart={showReaction ? closeMessageActions : undefined}>
          <Composer
            editing={editing}
            onCancelEdit={cancelEditing}
            onSend={handleSend}
            onPickImage={pickImage}
            onPickFile={pickFile}
            loading={loading}
            hasKey={!!conversationKey}
            isDarkMode={isDarkMode === 'dark'}
          />
        </View>
        )}
      </Box>
    </KeyboardSpace>
  );
}

/**
 * Lifts the screen above the keyboard. On Android KeyboardAvoidingView keeps
 * some padding after the keyboard hides, so it is off while there is none.
 * Its own component, so opening the keyboard does not re-render the messages.
 */
function KeyboardSpace({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(() => !!Keyboard.isVisible());
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  return (
    <KeyboardAvoidingView
      behavior="padding"
      enabled={Platform.OS === 'ios' || open}
      // Header height, less the bottom inset the composer already leaves free.
      keyboardVerticalOffset={insets.top + (Platform.OS === 'ios' ? 44 : 56) - insets.bottom}
      style={{ flex: 1 }}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

/**
 * The input bar. It owns the draft text, so typing re-renders only this bar,
 * not the message list (#152).
 */
function Composer({
  editing,
  onCancelEdit,
  onSend,
  onPickImage,
  onPickFile,
  loading,
  hasKey,
  isDarkMode,
}: {
  editing: { id: string; text: string } | null;
  onCancelEdit: () => void;
  onSend: (text: string) => Promise<boolean>;
  onPickImage: () => void;
  onPickFile: () => void;
  loading: boolean;
  hasKey: boolean;
  isDarkMode: boolean;
}) {
  const insets = useSafeAreaInsets();
  const [text, setText] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  // The media buttons make room for the text while writing, until asked for.
  const [mediaOpen, setMediaOpen] = useState(false);
  const photoButton = useRef<View>(null);
  // "Access media" disappears when pressed, so a screen reader goes to what replaced it.
  const focusPhotoButton = useRef(false);
  useEffect(() => {
    if (!focusPhotoButton.current || !photoButton.current) return;
    focusPhotoButton.current = false;
    AccessibilityInfo.sendAccessibilityEvent(photoButton.current, 'focus');
  }, [mediaOpen]);
  // Starting an edit loads that message's text; ending one clears the draft.
  useEffect(() => {
    setText(editing?.text ?? '');
  }, [editing]);

  const hasText = !!text.trim();
  const canSend = hasText && !loading && hasKey;
  const iconColor = isDarkMode ? '#f5f5f5' : '#262626';

  const showMedia = !hasText || mediaOpen;
  // The fades already follow the phone's reduced motion setting; the width doesn't.
  const foldMs = useReducedMotion() ? 0 : FOLD_MS;

  return (
    <Box className="px-3 pt-2" style={{ paddingBottom: insets.bottom + 8 }}>
      {editing && (
        <HStack space="sm" className="items-center justify-between mb-2 px-2">
          <Text className={`text-xs ${isDarkMode ? 'text-gray-300' : 'text-gray-600'}`}>Editing message</Text>
          <Pressable
            testID={automationLocatorsDataState.chatScreen.cancelEditMessageButton}
            accessibilityRole="button"
            accessibilityLabel="Cancel editing"
            hitSlop={16}
            onPress={onCancelEdit}
          >
            <Text className="text-xs text-blue-700 dark:text-blue-400">Cancel</Text>
          </Pressable>
        </HStack>
      )}
      <HStack
        style={[composerStyles.pill, isDarkMode && composerStyles.pillDark]}
      >
        <Animated.View
          style={[
            composerStyles.media,
            { width: showMedia ? MEDIA_WIDTH : FOLDED_WIDTH, transitionProperty: 'width', transitionDuration: foldMs },
          ]}
        >
          {/* No `exiting`: Reanimated keeps a leaving view mounted, and the next swap can then crash Android (addViewAt). */}
          {showMedia ? (
            <Animated.View key="media" entering={FadeIn.duration(FOLD_MS)} style={composerStyles.mediaRow}>
              <Pressable
                ref={photoButton}
                testID={automationLocatorsDataState.chatScreen.picturePickerButton}
                accessibilityRole="button"
                accessibilityLabel="Send a photo"
                hitSlop={6}
                onPress={onPickImage}
                style={[composerStyles.button, composerStyles.blue]}
              >
                <Icon as={ImageIcon} size="md" style={{ color: '#fff' }} />
              </Pressable>
              <Pressable
                testID={automationLocatorsDataState.chatScreen.emojiButton}
                accessibilityRole="button"
                accessibilityLabel="Emojis"
                accessibilityState={{ expanded: showEmojis }}
                hitSlop={{ top: 6, bottom: 6 }}
                onPress={() => {
                  Keyboard.dismiss();
                  // Stays while emojis are picked, which adds text.
                  setMediaOpen(true);
                  setShowEmojis(!showEmojis);
                }}
                style={[composerStyles.button, composerStyles.tool]}
              >
                <Icon as={SmileIcon} size="md" style={{ color: showEmojis ? '#3b82f6' : iconColor }} />
              </Pressable>
              <Pressable
                testID={automationLocatorsDataState.chatScreen.filesPickerButton}
                accessibilityRole="button"
                accessibilityLabel="Send a file"
                hitSlop={{ top: 6, bottom: 6 }}
                onPress={onPickFile}
                disabled={loading}
                style={[composerStyles.button, composerStyles.tool]}
              >
                <Icon as={PaperclipIcon} size="md" style={{ color: iconColor }} />
              </Pressable>
            </Animated.View>
          ) : (
            <Animated.View key="fold" entering={FadeIn.duration(FOLD_MS)}>
              <Pressable
                testID={automationLocatorsDataState.chatScreen.accessMediaButton}
                accessibilityRole="button"
                accessibilityLabel="Access media"
                hitSlop={6}
                onPress={() => {
                  setMediaOpen(true);
                  focusPhotoButton.current = true;
                }}
                style={composerStyles.button}
              >
                <Icon as={ChevronLeftIcon} size="md" style={{ color: iconColor }} />
              </Pressable>
            </Animated.View>
          )}
        </Animated.View>

        <TextInput
          testID={automationLocatorsDataState.chatScreen.messageInput}
          style={[composerStyles.input, { color: iconColor }]}
          value={text}
          onChangeText={(value) => {
            setText(value);
            setMediaOpen(false);
          }}
          onFocus={() => setShowEmojis(false)}
          placeholder="Message..."
          placeholderTextColor={isDarkMode ? '#a8a8a8' : '#737373'}
          multiline
        />

        {loading ? (
          <Box style={composerStyles.button}>
            <ActivityIndicator size="small" color={iconColor} />
          </Box>
        ) : (
          <Pressable
            testID={automationLocatorsDataState.chatScreen.sendButton}
            accessibilityRole="button"
            accessibilityLabel="Send"
            hitSlop={6}
            onPress={async () => {
              setShowEmojis(false);
              if (await onSend(text)) setText('');
            }}
            disabled={!canSend}
            style={[composerStyles.button, composerStyles.send, canSend && composerStyles.blue]}
          >
            <Icon as={SendIcon} size="md" style={{ color: '#fff' }} />
          </Pressable>
        )}
      </HStack>
      {showEmojis && (
        <EmojiPicker
          isDarkMode={isDarkMode}
          onPick={(emoji) => setText((t) => t + emoji)}
          onClose={() => setShowEmojis(false)}
        />
      )}
    </Box>
  );
}

const FOLD_MS = 200;
// The buttons' widths, plus the padding of `media` on both sides.
const MEDIA_WIDTH = 38 + 48 + 48 + 12;
const FOLDED_WIDTH = 38 + 12;

const composerStyles = StyleSheet.create({
  // Clips the buttons while it folds. The padding keeps their hitSlop inside, or it is cut off too.
  media: { overflow: 'hidden', padding: 6, margin: -6 },
  mediaRow: { flexDirection: 'row' },
  pill: {
    alignItems: 'flex-end',
    padding: 4,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#dbdbdb',
    backgroundColor: '#fff',
  },
  pillDark: { borderColor: '#262626', backgroundColor: '#262626' },
  button: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  tool: { width: 48 },
  blue: { backgroundColor: '#2563eb' },
  send: { width: 52, backgroundColor: '#9ca3af' },
  input: { flex: 1, minHeight: 38, maxHeight: 120, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
});
