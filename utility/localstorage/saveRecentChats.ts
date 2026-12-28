import { supabase } from '@/utility/connection';
import { resolveConversationKey } from '@/utility/securedMessage/ConversationKeyResolver';
import { resolveSenderKeys } from '@/utility/securedMessage/SenderSigningKeys';
import { Conversation, Message } from '@/utility/types/supabse';
import { messagesCacheKey, readCache, writeCache } from './snapshot';

const RECENT_CHATS = 10;
let running = false;

const lastMessageTime = (room: Conversation) => Date.parse(room.messages?.[0]?.created_at ?? '') || 0;

/**
 * Save the most recent chats on the phone before they are opened, so their
 * first open is instant and they can be read offline. Each needs its
 * conversation key and its senders' pinned keys here too. Never prompts: a chat
 * whose key is missing or changed is left for the normal flow when it's opened.
 */
export async function saveRecentChats(userId: string, rooms: Conversation[]): Promise<void> {
  if (running) return;
  running = true;
  try {
    const recent = rooms
      .filter((room) => lastMessageTime(room) > 0)
      .sort((a, b) => lastMessageTime(b) - lastMessageTime(a))
      .slice(0, RECENT_CHATS);

    // One at a time: this runs behind whatever the user is doing.
    for (const room of recent) {
      try {
        const cached = readCache<Message[]>(userId, messagesCacheKey(room.id));
        if (cached?.at(-1)?.id === room.messages?.[0]?.id) continue;
        if ((await resolveConversationKey(room.id, userId)).status !== 'found') continue;

        const { data, error } = await supabase.rpc('get_messages_with_reactions', { convo_id: room.id });
        if (error) return; // Offline: the rest would fail too.
        const messages = data as Message[];
        await resolveSenderKeys(userId, messages.map((m) => m.sender_id ?? ''));
        await writeCache(userId, messagesCacheKey(room.id), messages);
      } catch (error) {
        console.warn('Could not save a recent chat:', error);
      }
    }
  } finally {
    running = false;
  }
}
