import { useEffect, useRef, useState } from 'react';
import { Conversation, Message } from '@/utility/types/supabse';
import { ConversationKeyManager } from './ConversationKeyManagement';
import { classifySignatureCached, ownSigningPublicKey } from './MessageSigning';
import { PeerKeyPins } from './PeerKeyPins';
import { MessageEncryption } from './secured';

/*
  The line under each chat in the list: the last message, decrypted.

  Same rules as the notification previews: only keys already on this phone, no
  network, no prompts, and nothing whose sender can't be verified is shown. Such
  chats get FALLBACK. The text stays in memory; the saved chat list keeps only
  the ciphertext.
*/
const FALLBACK = 'Open the chat to read this message';

export async function lastMessagePreview(userId: string, room: Conversation): Promise<string> {
  const last = room.messages?.[0];
  if (!last) return 'No messages yet';
  const who = last.sender_id === userId ? 'You: ' : '';
  if (last.message_type?.includes('image')) return `${who}Photo`;
  if (last.message_type?.includes('file')) return `${who}File`;
  if (!last.content || !last.nonce || !last.wrapped_key || !last.key_nonce || !last.sender_id) return FALLBACK;

  try {
    const key = await ConversationKeyManager.getKey(userId, room.id);
    if (!key) return FALLBACK;

    const senderKey =
      last.sender_id === userId
        ? ownSigningPublicKey(userId)
        : await PeerKeyPins.getPinnedSigningKey(userId, last.sender_id);
    // Ed25519 only, as in notifications: the 6 KB ML-DSA signature isn't loaded
    // for the list. The chat screen checks both.
    const signed = { ...last, conversation_id: room.id, pq_signature: null };
    if (classifySignatureCached(signed, senderKey) === 'invalid') return FALLBACK;

    return (
      who +
      MessageEncryption.decryptMessage(
        { ciphertext: last.content, nonce: last.nonce, wrappedKey: last.wrapped_key, keyNonce: last.key_nonce },
        key
      )
    );
  } catch {
    return FALLBACK;
  }
}

/** The nonce changes with every edit, so this names one version of one message. */
const versionOf = (m?: Message) => (m ? `${m.id}:${m.nonce ?? ''}` : '');

/** Preview text by conversation id. A chat is missing until its preview is ready. */
export function useChatPreviews(userId: string, rooms: Conversation[]): Record<string, string> {
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const done = useRef(new Map<string, { version: string; text: string }>());

  useEffect(() => {
    done.current.clear();
    setPreviews({});
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const next: Record<string, string> = {};
      for (const room of rooms) {
        const version = versionOf(room.messages?.[0]);
        const known = done.current.get(room.id);
        let text = known?.version === version ? known.text : null;
        if (text === null) {
          text = await lastMessagePreview(userId, room);
          if (cancelled) return;
          // The key may arrive later, so a fallback is tried again next time.
          if (text !== FALLBACK) done.current.set(room.id, { version, text });
          // Checking a signature takes milliseconds: let the UI run in between.
          await new Promise((resolve) => setTimeout(resolve, 0));
          if (cancelled) return;
        }
        next[room.id] = text;
      }
      setPreviews(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, rooms]);

  return previews;
}
