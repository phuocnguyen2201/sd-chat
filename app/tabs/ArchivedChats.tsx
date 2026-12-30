import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import Trash2Icon from 'lucide-react-native/dist/esm/icons/trash-2';
import { Box } from '@/components/ui/box';
import { HStack } from '@/components/ui/hstack';
import { Heading } from '@/components/ui/heading';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { Button, ButtonText } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogBody,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';
import { leaveChat } from '@/utility/leaveChat';
import { CONVERSATIONS_CACHE, readCache, writeCache } from '@/utility/localstorage/snapshot';
import { conversationAPI } from '@/utility/messages';
import { useChatPreviews } from '@/utility/securedMessage/chatPreview';
import { resolveConversationKeyInteractive } from '@/utility/securedMessage/ConversationKeyResolver';
import { useSession } from '@/utility/session/SessionProvider';
import { shortTime } from '@/utility/shortTime';
import { Conversation } from '@/utility/types/supabse';

const NAME = 'Deleted account';

/** 1-1 chats whose other person deleted their account: read-only, or deleted for good. */
export default function ArchivedChats() {
  const { user, setCurrentConversation } = useSession();
  const userId = user?.id ?? '';
  const [allRooms, setAllRooms] = useState<Conversation[]>(
    () => readCache<Conversation[]>(userId, CONVERSATIONS_CACHE) ?? []
  );
  const rooms = useMemo(() => allRooms.filter((room) => room.peer_deleted_at), [allRooms]);
  const previews = useChatPreviews(userId, rooms);
  const [chatToDelete, setChatToDelete] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!userId) return;
      conversationAPI.getConversations().then(({ data }) => {
        // Offline gives null, and an expired login an empty list: keep what is on screen.
        if (data?.length) setAllRooms(data);
      });
    }, [userId])
  );

  const openChat = async (room: Conversation) => {
    try {
      const wrapper = room.created_by && room.created_by !== userId ? { peerId: room.created_by } : undefined;
      const lookup = await resolveConversationKeyInteractive(room.id, userId, wrapper, NAME);
      if (lookup.status === 'untrusted') return;
      if (lookup.status !== 'found') {
        Alert.alert('Error', 'Unable to load conversation key');
        return;
      }
      await setCurrentConversation(room.id, lookup.key);
      router.push({
        pathname: '/tabs/msg/[room_id]',
        params: { room_id: room.id, conversation_id: room.id, displayName: NAME, archived: '1' },
      });
    } catch (error) {
      console.error('Error opening archived chat:', error);
      Alert.alert('Error', 'Failed to open conversation');
    }
  };

  const deleteChat = async (id: string) => {
    setChatToDelete(null);
    try {
      await leaveChat(userId, id);
      const left = allRooms.filter((room) => room.id !== id);
      setAllRooms(left);
      writeCache(userId, CONVERSATIONS_CACHE, left);
    } catch (error) {
      console.error('Error deleting chat:', error);
      Alert.alert('Error', 'Failed to delete chat');
    }
  };

  return (
    <Box className="flex-1 bg-white dark:bg-black">
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16 }}>
        <Text className="mb-4 text-gray-600 dark:text-gray-400">
          Chats with people who deleted their account. Their messages were deleted too; yours are still here.
        </Text>
        {rooms.length === 0 && (
          <Text className="mt-8 text-center text-gray-600 dark:text-gray-400">No archived chats</Text>
        )}
        {rooms.map((room) => {
          const preview = previews[room.id] ?? '';
          const time = shortTime(room.messages?.[0]?.created_at ?? room.created_at);
          return (
            <HStack key={room.id} className="items-center border-b border-gray-100 dark:border-gray-800">
              <Pressable
                testID={automationLocatorsDataState.archivedChatsScreen.chatRow}
                accessibilityRole="button"
                accessibilityLabel={NAME}
                accessibilityValue={{ text: [preview, time].filter(Boolean).join(', ') }}
                accessibilityHint="Opens the chat to read"
                className="min-h-12 flex-1 py-3 active:opacity-70"
                onPress={() => openChat(room)}
              >
                <HStack className="mb-1 items-center justify-between">
                  <Text className="text-base font-semibold">{NAME}</Text>
                  <Text className="text-xs text-gray-600 dark:text-gray-400">{time}</Text>
                </HStack>
                <Text numberOfLines={1}>{preview}</Text>
              </Pressable>
              <Pressable
                testID={automationLocatorsDataState.archivedChatsScreen.deleteButton}
                accessibilityRole="button"
                accessibilityLabel={`Delete chat, ${[preview, time].filter(Boolean).join(', ')}`}
                className="ml-2 h-12 w-12 items-center justify-center active:opacity-70"
                onPress={() => setChatToDelete(room.id)}
              >
                <Icon as={Trash2Icon} size="md" className="text-red-700 dark:text-red-400" />
              </Pressable>
            </HStack>
          );
        })}
      </ScrollView>

      <AlertDialog isOpen={chatToDelete !== null} onClose={() => setChatToDelete(null)} size="md">
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogHeader>
            <Heading size="md">Delete chat?</Heading>
          </AlertDialogHeader>
          <AlertDialogBody>
            <Text size="sm">You won't be able to read this chat again. Continue?</Text>
          </AlertDialogBody>
          <AlertDialogFooter>
            <Button variant="outline" action="secondary" size="sm" onPress={() => setChatToDelete(null)}>
              <ButtonText>Cancel</ButtonText>
            </Button>
            <Button size="sm" action="negative" onPress={() => chatToDelete && deleteChat(chatToDelete)}>
              <ButtonText>Delete</ButtonText>
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Box>
  );
}
