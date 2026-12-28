/**
 * The chat list shows the last message decrypted, but only when the key is on
 * this phone and the sender's signature holds.
 */
import { beforeEach, expect, it, jest } from '@jest/globals';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(require('crypto').randomBytes(n)),
  randomUUID: () => require('crypto').randomUUID(),
}));
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItem: (key: string) => mockStore.get(key) ?? null,
  setItem: (key: string, value: string) => void mockStore.set(key, value),
  getItemAsync: async (key: string) => mockStore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void mockStore.set(key, value),
  deleteItemAsync: async (key: string) => void mockStore.delete(key),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
}));
let mockKey: Uint8Array | null = null;
jest.mock('@/utility/securedMessage/ConversationKeyManagement', () => ({
  ConversationKeyManager: { getKey: async () => mockKey },
}));

import * as nacl from 'tweetnacl';
import { MessageEncryption } from '../secured';
import { buildSignedMessageRow, ownSigningPublicKey } from '../MessageSigning';
import { PeerKeyPins } from '../PeerKeyPins';
import { lastMessagePreview } from '../chatPreview';

const ME = 'me-id';
const ALICE = 'alice-id';
const CONVO = '11111111-1111-4111-8111-111111111111';
const FALLBACK = 'Open the chat to read this message';

function room(senderId: string, changes: object = {}): any {
  const row = buildSignedMessageRow({
    conversationId: CONVO,
    senderId,
    messageType: 'text',
    envelope: MessageEncryption.encryptMessage('hello', mockKey!),
  });
  // The list query doesn't select conversation_id or pq_signature.
  const { conversation_id: _c, pq_signature: _p, ...selected } = row as any;
  return { id: CONVO, messages: [{ ...selected, ...changes }] };
}

beforeEach(async () => {
  mockStore.clear();
  mockKey = await MessageEncryption.createConversationKey();
  for (const id of [ME, ALICE]) MessageEncryption.setPrivateKey(id, nacl.box.keyPair().secretKey);
  await PeerKeyPins.trustPeerSigningKey(ME, ALICE, ownSigningPublicKey(ALICE)!);
});

it('shows the text, and marks your own', async () => {
  expect(await lastMessagePreview(ME, room(ALICE))).toBe('hello');
  expect(await lastMessagePreview(ME, room(ME))).toBe('You: hello');
});

it('never shows text without the key, or from a sender that does not verify', async () => {
  const other = MessageEncryption.encryptMessage('forged', mockKey!);
  expect(await lastMessagePreview(ME, room(ALICE, { content: other.ciphertext, nonce: other.nonce }))).toBe(FALLBACK);

  const real = room(ALICE);
  const pinned = jest.spyOn(PeerKeyPins, 'getPinnedSigningKey').mockResolvedValueOnce(null);
  expect(await lastMessagePreview(ME, real)).toBe(FALLBACK);
  expect(pinned).toHaveBeenCalledWith(ME, ALICE);

  const mine = room(ME);
  mockKey = null;
  expect(await lastMessagePreview(ME, mine)).toBe(FALLBACK);
});

it('names attachments, empty chats and rows saved before the nonce was loaded', async () => {
  expect(await lastMessagePreview(ME, room(ALICE, { message_type: 'image' }))).toBe('Photo');
  expect(await lastMessagePreview(ME, room(ME, { message_type: 'file' }))).toBe('You: File');
  expect(await lastMessagePreview(ME, { id: CONVO, messages: [] } as any)).toBe('No messages yet');
  expect(await lastMessagePreview(ME, room(ALICE, { nonce: undefined }))).toBe(FALLBACK);
});
