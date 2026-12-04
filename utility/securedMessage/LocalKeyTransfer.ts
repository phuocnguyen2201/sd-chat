import { hmac } from '@noble/hashes/hmac';
import { sha256 } from '@noble/hashes/sha256';
import { MessageEncryption } from './secured';
import { KEM_PUBLIC_KEY_BYTES } from './PqKeys';

/**
 * Helpers for the sealed local key-sync QR (security #4).
 *
 * The new device creates a one-time X25519 key pair (DevicePairing) and sends
 * the public half with the pairing code it enters. The old device only seals
 * the QR to that key after checking `keyProof`, an HMAC keyed by the code it
 * displayed, so nobody without the code can swap in their own key. The QR
 * then holds ciphertext that only the new device can open.
 *
 * v2 (PQC step D): the one-time key is a pair, X25519 + ML-KEM-1024. The
 * proof and the on-screen check cover both, so neither can be swapped alone.
 */

const PROOF_CONTEXT = 'sd-chat-pairing-proof-v2';

/** X25519 key, then ML-KEM key: both fixed-size, so plain concatenation is unambiguous. */
function bothKeys(ephemeralPublicKey: string, kemPublicKey: string): Uint8Array {
  const x = MessageEncryption.base64ToBytes(ephemeralPublicKey);
  const kem = MessageEncryption.base64ToBytes(kemPublicKey);
  if (x.length !== 32 || kem.length !== KEM_PUBLIC_KEY_BYTES) {
    throw new Error('Invalid pairing key');
  }
  const out = new Uint8Array(x.length + kem.length);
  out.set(x);
  out.set(kem, x.length);
  return out;
}

function proofBytes(userId: string, code: string, ephemeralPublicKey: string, kemPublicKey: string): Uint8Array {
  const key = new TextEncoder().encode(`${PROOF_CONTEXT}|${userId}|${code}`);
  return hmac(sha256, key, bothKeys(ephemeralPublicKey, kemPublicKey));
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// The code the old device is showing. Memory only: never navigation params or storage.
let issuedCode: string | null = null;

export const LocalKeyTransfer = {
  /** NEW DEVICE: bind its one-time public key to the code it is submitting. */
  computeKeyProof(userId: string, code: string, ephemeralPublicKey: string, kemPublicKey: string): string {
    return MessageEncryption.bytesToBase64(proofBytes(userId, code, ephemeralPublicKey, kemPublicKey));
  },

  /** OLD DEVICE: true only if the proof was made with the code it displayed. */
  verifyKeyProof(userId: string, code: string, ephemeralPublicKey: string, kemPublicKey: string, keyProof: string): boolean {
    try {
      return constantTimeEqual(
        proofBytes(userId, code, ephemeralPublicKey, kemPublicKey),
        MessageEncryption.base64ToBytes(keyProof)
      );
    } catch {
      return false;
    }
  },

  /**
   * Short check shown on both screens (4 hex characters of SHA-256 of the
   * one-time public keys). Matching values mean the QR is sealed to the device
   * the user is holding - it catches a key swapped by whoever controls the server.
   */
  pairingCheck(ephemeralPublicKey: string, kemPublicKey: string): string {
    const digest = sha256(bothKeys(ephemeralPublicKey, kemPublicKey));
    return Array.from(digest.slice(0, 2))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase();
  },

  setIssuedCode(code: string): void {
    issuedCode = code;
  },

  /** Returns the displayed code once and forgets it. */
  /** Whether a code is waiting, without taking it. */
  hasIssuedCode(): boolean {
    return issuedCode !== null;
  },

  takeIssuedCode(): string | null {
    const code = issuedCode;
    issuedCode = null;
    return code;
  },

  clearIssuedCode(): void {
    issuedCode = null;
  },
};

/** A pre-#4 plaintext key QR (`KeyObject`), which is now refused. */
export function isLegacyPlaintextPayload(value: unknown): boolean {
  return (
    !!value &&
    typeof value === 'object' &&
    Array.isArray((value as { list?: unknown }).list) &&
    'private_key' in (value as object)
  );
}
