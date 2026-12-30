import { conversationAPI } from '@/utility/messages';
import { SnapShot } from '@/utility/localstorage/snapshot';
import { ConversationKeyManager } from '@/utility/securedMessage/ConversationKeyManagement';

/** Take the user out of a chat and remove its key and saved messages from this phone. */
export async function leaveChat(userId: string, conversationId: string): Promise<void> {
  const { error } = await conversationAPI.leaveConversation(conversationId, userId);
  if (error) throw error;

  ConversationKeyManager.clear(userId, conversationId);
  await SnapShot.deleteSnapshotByConversationId(conversationId);
}
