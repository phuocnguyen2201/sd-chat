/**
 * Sealed local key-sync QR (security #4): what the old device shows must be
 * useless to anyone but the device that entered the pairing code.
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(require('crypto').randomBytes(n)),
}));
jest.mock('expo-secure-store', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  getItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 0,
}));

import { DevicePairing, PairingVersionError, isPairDataPayload, isPairInitPayload } from '../DevicePairing';
import { LocalKeyTransfer, isLegacyPlaintextPayload } from '../LocalKeyTransfer';
import { MessageEncryption } from '../secured';
import { KeyObject } from '@/utility/types/user';

const USER = '11111111-2222-4333-8444-555555555555';
const CODE = '4821';

const payload: KeyObject = {
  req: 'sync_key',
  userId: USER,
  validTime: Date.now() + 60_000,
  private_key: MessageEncryption.bytesToBase64(new Uint8Array(32).fill(7)),
  list: [{ id: 'conv-1', key: MessageEncryption.bytesToBase64(new Uint8Array(32).fill(9)) }],
};

afterEach(() => DevicePairing.reset());

/** The old device's side: seal to the one-time keys this (new) device just made. */
const seal = () => DevicePairing.sealForPeer(DevicePairing.publicKey()!, DevicePairing.kemPublicKey()!, payload);

describe('sealed key QR', () => {
  it('opens on the device that made the one-time key', async () => {
    DevicePairing.startPairing(USER);
    const sealed = await seal();
    const qr = JSON.parse(JSON.stringify(sealed.qr));

    expect(isPairDataPayload(qr)).toBe(true);
    expect(JSON.stringify(qr)).not.toContain(payload.private_key);
    await expect(DevicePairing.openFromPeer(qr, sealed.kemCiphertext)).resolves.toEqual(payload);
    expect(DevicePairing.isPairing()).toBe(false); // one use
  });

  it('cannot be opened by another device (e.g. from a photo)', async () => {
    DevicePairing.startPairing(USER);
    const { qr, kemCiphertext } = await seal();

    DevicePairing.startPairing(USER); // a different device's one-time key
    await expect(DevicePairing.openFromPeer(qr, kemCiphertext)).rejects.toThrow(/authentication invalid/);
  });

  it('cannot be opened with no pairing in progress', async () => {
    DevicePairing.startPairing(USER);
    const { qr, kemCiphertext } = await seal();
    DevicePairing.reset();
    await expect(DevicePairing.openFromPeer(qr, kemCiphertext)).rejects.toThrow(/No pairing in progress/);
  });

  it('rejects a tampered ciphertext', async () => {
    DevicePairing.startPairing(USER);
    const { qr, kemCiphertext } = await seal();
    const bytes = MessageEncryption.base64ToBytes(qr.ciphertext);
    bytes[0] ^= 1;
    await expect(
      DevicePairing.openFromPeer({ ...qr, ciphertext: MessageEncryption.bytesToBase64(bytes) }, kemCiphertext)
    ).rejects.toThrow(/authentication invalid/);
  });

  it('rejects an expired QR', async () => {
    DevicePairing.startPairing(USER);
    const { qr, kemCiphertext } = await seal();
    await expect(DevicePairing.openFromPeer({ ...qr, expiresAt: Date.now() - 1 }, kemCiphertext)).rejects.toThrow(/expired/);
  });

  it('treats a NaN expiresAt as expired', async () => {
    DevicePairing.startPairing(USER);
    const { qr, kemCiphertext } = await seal();
    await expect(DevicePairing.openFromPeer({ ...qr, expiresAt: NaN }, kemCiphertext)).rejects.toThrow(/expired/);
  });

  it('treats a missing expiresAt as expired', async () => {
    DevicePairing.startPairing(USER);
    const { qr, kemCiphertext } = await seal();
    const { expiresAt: _drop, ...rest } = qr;
    await expect(DevicePairing.openFromPeer(rest as typeof qr, kemCiphertext)).rejects.toThrow(/expired/);
  });

  it('rejects a successfully-decrypted but non-JSON payload', async () => {
    DevicePairing.startPairing(USER);
    const senderEphemeral = MessageEncryption.generateEphemeralKeyPair();
    // 'sd-chat-device-pairing-v1' mirrors DevicePairing's private PAIRING_INFO constant.
    const { ciphertext, nonce, kemCiphertext } = await MessageEncryption.hybridSeal(
      new TextEncoder().encode('not valid json'),
      MessageEncryption.base64ToBytes(DevicePairing.publicKey()!),
      MessageEncryption.base64ToBytes(DevicePairing.kemPublicKey()!),
      senderEphemeral.secretKey,
      'sd-chat-device-pairing-v1'
    );
    const qr = {
      req: 'pair_data' as const,
      v: 2 as const,
      senderEphemeralPublicKey: MessageEncryption.bytesToBase64(senderEphemeral.publicKey),
      ciphertext: MessageEncryption.bytesToBase64(ciphertext),
      nonce: MessageEncryption.bytesToBase64(nonce),
      expiresAt: Date.now() + 60_000,
    };
    await expect(DevicePairing.openFromPeer(qr, MessageEncryption.bytesToBase64(kemCiphertext))).rejects.toThrow();
    // The pairing state resets before JSON.parse runs, so the failed parse doesn't leave it stuck open.
    expect(DevicePairing.isPairing()).toBe(false);
  });

  it('refuses a v1 (X25519-only) QR, and one without its KEM ciphertext', async () => {
    DevicePairing.startPairing(USER);
    const { qr, kemCiphertext } = await seal();
    const { v: _v, ...v1 } = qr;
    await expect(DevicePairing.openFromPeer(v1, kemCiphertext)).rejects.toBeInstanceOf(PairingVersionError);
    await expect(DevicePairing.openFromPeer(qr, null)).rejects.toBeInstanceOf(PairingVersionError);
    // Still pairing: the user can update the other device and try again.
    await expect(DevicePairing.openFromPeer(qr, kemCiphertext)).resolves.toEqual(payload);
  });

  it('fails when the KEM ciphertext from the code row was swapped', async () => {
    DevicePairing.startPairing(USER);
    const { qr } = await seal();
    const other = await seal();
    await expect(DevicePairing.openFromPeer(qr, other.kemCiphertext)).rejects.toThrow(/authentication invalid/);
  });

  it('starting again discards the previous ephemeral key and issues a new one', () => {
    DevicePairing.startPairing(USER);
    const first = DevicePairing.publicKey();
    DevicePairing.startPairing(USER);
    const second = DevicePairing.publicKey();
    expect(second).not.toBe(first);
    expect(DevicePairing.isPairing()).toBe(true);
  });
});

describe('isPairInitPayload', () => {
  it('accepts a valid pair_init payload', () => {
    const init = DevicePairing.startPairing(USER);
    expect(isPairInitPayload(init)).toBe(true);
  });

  it('rejects the wrong req value', () => {
    const init = DevicePairing.startPairing(USER);
    expect(isPairInitPayload({ ...init, req: 'pair_data' })).toBe(false);
  });

  it('rejects a payload missing ephemeralPublicKey', () => {
    const init = DevicePairing.startPairing(USER);
    const { ephemeralPublicKey: _drop, ...rest } = init;
    expect(isPairInitPayload(rest)).toBe(false);
  });

  it('rejects non-object input', () => {
    expect(isPairInitPayload(null)).toBe(false);
    expect(isPairInitPayload(undefined)).toBe(false);
    expect(isPairInitPayload('pair_init')).toBe(false);
    expect(isPairInitPayload(42)).toBe(false);
  });
});

describe('key proof', () => {
  const pub = () => {
    DevicePairing.startPairing(USER);
    return { key: DevicePairing.publicKey()!, kem: DevicePairing.kemPublicKey()! };
  };

  it('verifies with the same user, code and keys', () => {
    const { key, kem } = pub();
    const proof = LocalKeyTransfer.computeKeyProof(USER, CODE, key, kem);
    expect(LocalKeyTransfer.verifyKeyProof(USER, CODE, key, kem, proof)).toBe(true);
  });

  it('fails with a wrong code, wrong user, or a swapped X25519 or KEM key', () => {
    const { key, kem } = pub();
    const proof = LocalKeyTransfer.computeKeyProof(USER, CODE, key, kem);
    const otherKey = MessageEncryption.bytesToBase64(MessageEncryption.generateEphemeralKeyPair().publicKey);
    const otherKem = MessageEncryption.bytesToBase64(MessageEncryption.generateEphemeralKemKeyPair().publicKey);

    expect(LocalKeyTransfer.verifyKeyProof(USER, '4822', key, kem, proof)).toBe(false);
    expect(LocalKeyTransfer.verifyKeyProof('someone-else', CODE, key, kem, proof)).toBe(false);
    expect(LocalKeyTransfer.verifyKeyProof(USER, CODE, otherKey, kem, proof)).toBe(false);
    expect(LocalKeyTransfer.verifyKeyProof(USER, CODE, key, otherKem, proof)).toBe(false);
    expect(LocalKeyTransfer.verifyKeyProof(USER, CODE, key, kem, 'not base64!')).toBe(false);
  });

  it('pairing check is 4 hex chars, stable per key pair, and covers the KEM key', () => {
    const { key, kem } = pub();
    expect(LocalKeyTransfer.pairingCheck(key, kem)).toMatch(/^[0-9A-F]{4}$/);
    expect(LocalKeyTransfer.pairingCheck(key, kem)).toBe(LocalKeyTransfer.pairingCheck(key, kem));
    // 16 bits, so a single other key could collide by chance; three won't.
    const others = [0, 1, 2].map(() =>
      LocalKeyTransfer.pairingCheck(key, MessageEncryption.bytesToBase64(MessageEncryption.generateEphemeralKemKeyPair().publicKey))
    );
    expect(others.every((c) => c === LocalKeyTransfer.pairingCheck(key, kem))).toBe(false);
  });

  it('issued code is read once', () => {
    LocalKeyTransfer.setIssuedCode(CODE);
    expect(LocalKeyTransfer.takeIssuedCode()).toBe(CODE);
    expect(LocalKeyTransfer.takeIssuedCode()).toBeNull();
  });

  it('clearIssuedCode forgets the code even before it is taken', () => {
    LocalKeyTransfer.setIssuedCode(CODE);
    LocalKeyTransfer.clearIssuedCode();
    expect(LocalKeyTransfer.takeIssuedCode()).toBeNull();
  });
});

describe('legacy plaintext QR', () => {
  it('is recognised (and refused by ScanningKeys)', () => {
    expect(isLegacyPlaintextPayload(payload)).toBe(true);
    expect(isPairDataPayload(payload)).toBe(false);
    expect(isLegacyPlaintextPayload({ req: 'pair_data', ciphertext: 'x' })).toBe(false);
  });
});
