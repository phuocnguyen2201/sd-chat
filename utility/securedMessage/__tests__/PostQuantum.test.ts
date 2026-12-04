/**
 * Hybrid post-quantum primitives (documentation/pqc-remediation.md):
 * derived ML-KEM / ML-DSA keys, v2 conversation-key wrap, hybrid pairing seal.
 */
import { describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(require('crypto').randomBytes(n)),
}));
const mockSecureStoreData = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItem: (key: string) => mockSecureStoreData.get(key) ?? null,
  setItem: (key: string, value: string) => {
    mockSecureStoreData.set(key, value);
  },
  getItemAsync: async (key: string) => mockSecureStoreData.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mockSecureStoreData.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mockSecureStoreData.delete(key);
  },
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
}));

import { hkdf } from '@noble/hashes/hkdf';
import { sha512 } from '@noble/hashes/sha2';
import * as nacl from 'tweetnacl';
import { MessageEncryption } from '../secured';
import {
  DSA,
  DSA_PUBLIC_KEY_BYTES,
  DSA_SIGNATURE_BYTES,
  KEM,
  KEM_CIPHERTEXT_BYTES,
  KEM_PUBLIC_KEY_BYTES,
  deriveDsaKeyPair,
  deriveKemKeyPair,
} from '../PqKeys';

const ALICE = 'aaaaaaaa-0000-4000-8000-00000000000a';
const BOB = 'bbbbbbbb-0000-4000-8000-00000000000b';
const EVE = 'eeeeeeee-0000-4000-8000-00000000000e';

function identity(userId: string) {
  const pair = nacl.box.keyPair();
  MessageEncryption.setPrivateKey(userId, pair.secretKey);
  return pair;
}

function flipByte(bytes: Uint8Array, index = 0): Uint8Array {
  const copy = bytes.slice();
  copy[index] ^= 0x01;
  return copy;
}

describe('PQ constants', () => {
  it('match the library', () => {
    expect(KEM.lengths.publicKey).toBe(KEM_PUBLIC_KEY_BYTES);
    expect(KEM.lengths.cipherText).toBe(KEM_CIPHERTEXT_BYTES);
    expect(DSA.lengths.publicKey).toBe(DSA_PUBLIC_KEY_BYTES);
    expect(DSA.lengths.signature).toBe(DSA_SIGNATURE_BYTES);
  });
});

describe('PQ key derivation (step A)', () => {
  const secret = new Uint8Array(32).fill(9);

  it('is deterministic', () => {
    expect(deriveKemKeyPair(secret).publicKey).toEqual(deriveKemKeyPair(secret).publicKey);
    expect(deriveDsaKeyPair(secret).publicKey).toEqual(deriveDsaKeyPair(secret).publicKey);
  });

  it('uses the documented HKDF info strings', () => {
    const kemSeed = hkdf(sha512, secret, undefined, new TextEncoder().encode('sd-chat/kem-mlkem1024/v1'), 64);
    const dsaSeed = hkdf(sha512, secret, undefined, new TextEncoder().encode('sd-chat/signing-mldsa87/v1'), 32);
    expect(deriveKemKeyPair(secret).publicKey).toEqual(KEM.keygen(kemSeed).publicKey);
    expect(deriveDsaKeyPair(secret).publicKey).toEqual(DSA.keygen(dsaSeed).publicKey);
  });

  it('gives different keys for a different identity or a different info string', () => {
    const other = new Uint8Array(32).fill(10);
    expect(deriveKemKeyPair(secret).publicKey).not.toEqual(deriveKemKeyPair(other).publicKey);
    // Same identity, different info: KEM seed vs DSA seed must not coincide.
    const kemSeed = hkdf(sha512, secret, undefined, new TextEncoder().encode('sd-chat/kem-mlkem1024/v1'), 32);
    const dsaSeed = hkdf(sha512, secret, undefined, new TextEncoder().encode('sd-chat/signing-mldsa87/v1'), 32);
    expect(kemSeed).not.toEqual(dsaSeed);
  });

  it('rejects an identity secret of the wrong size', () => {
    expect(() => deriveKemKeyPair(new Uint8Array(31))).toThrow();
  });

  it('caches own pairs per user and follows a replaced identity key', () => {
    identity(ALICE);
    const first = MessageEncryption.ownKemKeyPair(ALICE)!;
    expect(MessageEncryption.ownKemKeyPair(ALICE)).toBe(first);
    identity(ALICE);
    expect(MessageEncryption.ownKemKeyPair(ALICE)!.publicKey).not.toEqual(first.publicKey);
  });
});

describe('wrapConversationKeyV2 / unwrapConversationKeyV2 (step C)', () => {
  const setup = async () => {
    const alice = identity(ALICE);
    const bob = identity(BOB);
    const bobKem = MessageEncryption.ownKemKeyPair(BOB)!;
    const conversationKey = await MessageEncryption.createConversationKey();
    const wrapped = await MessageEncryption.wrapConversationKeyV2(conversationKey, bob.publicKey, bobKem.publicKey, ALICE);
    return { alice, bob, bobKem, conversationKey, wrapped };
  };

  it('round-trips', async () => {
    const { alice, conversationKey, wrapped } = await setup();
    expect(wrapped.kemCiphertext.length).toBe(KEM_CIPHERTEXT_BYTES);
    const opened = await MessageEncryption.unwrapConversationKeyV2(
      wrapped.wrappedKey, wrapped.nonce, wrapped.kemCiphertext, alice.publicKey, BOB
    );
    expect(opened).toEqual(conversationKey);
  });

  it('fails for the wrong recipient', async () => {
    const { alice, wrapped } = await setup();
    identity(EVE);
    await expect(
      MessageEncryption.unwrapConversationKeyV2(wrapped.wrappedKey, wrapped.nonce, wrapped.kemCiphertext, alice.publicKey, EVE)
    ).rejects.toThrow('Key unwrapping failed');
  });

  it('fails when the KEM ciphertext, wrapped key or nonce is tampered with', async () => {
    const { alice, wrapped } = await setup();
    const open = (wk: Uint8Array, n: Uint8Array, ct: Uint8Array) =>
      MessageEncryption.unwrapConversationKeyV2(wk, n, ct, alice.publicKey, BOB);

    await expect(open(wrapped.wrappedKey, wrapped.nonce, flipByte(wrapped.kemCiphertext, 100))).rejects.toThrow();
    await expect(open(flipByte(wrapped.wrappedKey), wrapped.nonce, wrapped.kemCiphertext)).rejects.toThrow();
    await expect(open(wrapped.wrappedKey, flipByte(wrapped.nonce), wrapped.kemCiphertext)).rejects.toThrow();
  });

  it('fails when only the X25519 half is right (KEM sealed to someone else)', async () => {
    const alice = identity(ALICE);
    const bob = identity(BOB);
    identity(EVE);
    const eveKem = MessageEncryption.ownKemKeyPair(EVE)!;
    const conversationKey = await MessageEncryption.createConversationKey();
    const wrapped = await MessageEncryption.wrapConversationKeyV2(conversationKey, bob.publicKey, eveKem.publicKey, ALICE);
    await expect(
      MessageEncryption.unwrapConversationKeyV2(wrapped.wrappedKey, wrapped.nonce, wrapped.kemCiphertext, alice.publicKey, BOB)
    ).rejects.toThrow();
  });

  it('a v2 row does not open on the v1 path', async () => {
    const { alice, wrapped } = await setup();
    await expect(
      MessageEncryption.unwrapConversationKey(wrapped.wrappedKey, wrapped.nonce, alice.publicKey, BOB)
    ).rejects.toThrow();
  });

  it('rejects a KEM public key of the wrong size', async () => {
    const bob = identity(BOB);
    identity(ALICE);
    await expect(
      MessageEncryption.wrapConversationKeyV2(new Uint8Array(32), bob.publicKey, new Uint8Array(32), ALICE)
    ).rejects.toThrow();
  });
});

describe('hybridSeal / hybridOpen (step D)', () => {
  const INFO = 'sd-chat-device-pairing-v1';
  const plaintext = new TextEncoder().encode('{"private_key":"..."}');

  const setup = async () => {
    const sender = MessageEncryption.generateEphemeralKeyPair();
    const recipient = MessageEncryption.generateEphemeralKeyPair();
    const recipientKem = MessageEncryption.generateEphemeralKemKeyPair();
    const sealed = await MessageEncryption.hybridSeal(plaintext, recipient.publicKey, recipientKem.publicKey, sender.secretKey, INFO);
    return { sender, recipient, recipientKem, sealed };
  };

  it('round-trips', async () => {
    const { sender, recipient, recipientKem, sealed } = await setup();
    const opened = await MessageEncryption.hybridOpen(
      sealed.ciphertext, sealed.nonce, sealed.kemCiphertext, sender.publicKey, recipient.secretKey, recipientKem, INFO
    );
    expect(opened).toEqual(plaintext);
  });

  it('fails with a different KEM key, a tampered KEM ciphertext, or another info string', async () => {
    const { sender, recipient, recipientKem, sealed } = await setup();
    const otherKem = MessageEncryption.generateEphemeralKemKeyPair();
    await expect(
      MessageEncryption.hybridOpen(sealed.ciphertext, sealed.nonce, sealed.kemCiphertext, sender.publicKey, recipient.secretKey, otherKem, INFO)
    ).rejects.toThrow();
    await expect(
      MessageEncryption.hybridOpen(
        sealed.ciphertext, sealed.nonce, flipByte(sealed.kemCiphertext, 7), sender.publicKey, recipient.secretKey, recipientKem, INFO
      )
    ).rejects.toThrow();
    await expect(
      MessageEncryption.hybridOpen(sealed.ciphertext, sealed.nonce, sealed.kemCiphertext, sender.publicKey, recipient.secretKey, recipientKem, 'other')
    ).rejects.toThrow();
  });

  it('a v2 seal does not open with the X25519-only ecdhOpen', async () => {
    const { sender, recipient, sealed } = await setup();
    await expect(
      MessageEncryption.ecdhOpen(sealed.ciphertext, sealed.nonce, sender.publicKey, recipient.secretKey, INFO)
    ).rejects.toThrow();
  });
});
