import { MessageEncryption } from './secured';
import { KeyObject, PairDataPayload, PairInitPayload } from '@/utility/types/user';

// Domain-separation string for the pairing handshake's HKDF derivation.
// Keeps pairing key material independent from conversation-key wrapping,
// which uses its own 'conversation-key-wrap' info string.
const PAIRING_INFO = 'sd-chat-device-pairing-v1';
const PAIR_TTL_MS = 60_000;

// The receiving device's ephemeral secret keys never leave memory: not
// persisted, not passed through navigation params, discarded after one use
// or on timeout/cancel. X25519 plus ML-KEM-1024 (hybrid, v2).
let ephemeralKeyPair: { publicKey: Uint8Array; secretKey: Uint8Array } | null = null;
let ephemeralKemKeyPair: { publicKey: Uint8Array; secretKey: Uint8Array } | null = null;

export const DevicePairing = {
  /**
   * Called on the device that wants to RECEIVE keys. Generates a one-time
   * key pair and returns the QR payload advertising its public half.
   */
  startPairing(userId?: string): PairInitPayload {
    this.reset();
    ephemeralKeyPair = MessageEncryption.generateEphemeralKeyPair();
    ephemeralKemKeyPair = MessageEncryption.generateEphemeralKemKeyPair();
    return {
      req: 'pair_init',
      ephemeralPublicKey: MessageEncryption.bytesToBase64(ephemeralKeyPair.publicKey),
      userId,
      expiresAt: Date.now() + PAIR_TTL_MS,
    };
  },

  /**
   * Called on the device that already HAS the keys, with the new device's
   * one-time public keys from the pairing code row. Seals the key material
   * (hybrid) so only the device holding both matching secret keys can read
   * it. The QR gets `qr`; `kemCiphertext` is too big for it and goes to the
   * pairing code row (LocalPairingCode.putKemCiphertext).
   */
  async sealForPeer(
    peerPublicKeyBase64: string,
    peerKemPublicKeyBase64: string,
    payload: KeyObject
  ): Promise<{ qr: PairDataPayload; kemCiphertext: string }> {
    const senderEphemeral = MessageEncryption.generateEphemeralKeyPair();
    const plaintext = new TextEncoder().encode(JSON.stringify(payload));

    try {
      const { ciphertext, nonce, kemCiphertext } = await MessageEncryption.hybridSeal(
        plaintext,
        MessageEncryption.base64ToBytes(peerPublicKeyBase64),
        MessageEncryption.base64ToBytes(peerKemPublicKeyBase64),
        senderEphemeral.secretKey,
        PAIRING_INFO
      );

      return {
        qr: {
          req: 'pair_data',
          v: 2,
          senderEphemeralPublicKey: MessageEncryption.bytesToBase64(senderEphemeral.publicKey),
          ciphertext: MessageEncryption.bytesToBase64(ciphertext),
          nonce: MessageEncryption.bytesToBase64(nonce),
          expiresAt: Date.now() + PAIR_TTL_MS,
        },
        kemCiphertext: MessageEncryption.bytesToBase64(kemCiphertext),
      };
    } finally {
      senderEphemeral.secretKey.fill(0);
      plaintext.fill(0);
    }
  },

  /**
   * Called on the receiving device after it scans the pair_data QR shown
   * by the sending device, with the KEM ciphertext from the pairing code row.
   * Only succeeds if this device is still holding the secret keys matching
   * the public keys it advertised in startPairing.
   *
   * An X25519-only (v1) QR is refused: this device always offers a KEM key,
   * so v1 can only mean an outdated sender or a downgrade attempt.
   */
  async openFromPeer(data: PairDataPayload, kemCiphertextBase64: string | null): Promise<KeyObject> {
    if (!ephemeralKeyPair || !ephemeralKemKeyPair) {
      throw new Error('No pairing in progress on this device');
    }
    if (!Number.isFinite(data.expiresAt) || Date.now() > data.expiresAt) {
      this.reset();
      throw new Error('Pairing code expired, start again');
    }
    if (data.v !== 2 || !kemCiphertextBase64) {
      throw new PairingVersionError();
    }

    const plaintextBytes = await MessageEncryption.hybridOpen(
      MessageEncryption.base64ToBytes(data.ciphertext),
      MessageEncryption.base64ToBytes(data.nonce),
      MessageEncryption.base64ToBytes(kemCiphertextBase64),
      MessageEncryption.base64ToBytes(data.senderEphemeralPublicKey),
      ephemeralKeyPair.secretKey,
      ephemeralKemKeyPair,
      PAIRING_INFO
    );

    this.reset();
    return JSON.parse(new TextDecoder().decode(plaintextBytes)) as KeyObject;
  },

  isPairing(): boolean {
    return ephemeralKeyPair !== null;
  },

  /** Base64 public half of the pending one-time key pair, or null when none. */
  publicKey(): string | null {
    return ephemeralKeyPair ? MessageEncryption.bytesToBase64(ephemeralKeyPair.publicKey) : null;
  },

  /** Base64 public half of the pending one-time ML-KEM key pair, or null when none. */
  kemPublicKey(): string | null {
    return ephemeralKemKeyPair ? MessageEncryption.bytesToBase64(ephemeralKemKeyPair.publicKey) : null;
  },

  /** Wipe the in-memory ephemeral key pairs (cancel, timeout, or unmount). */
  reset(): void {
    if (ephemeralKeyPair) {
      ephemeralKeyPair.secretKey.fill(0);
      ephemeralKeyPair = null;
    }
    if (ephemeralKemKeyPair) {
      ephemeralKemKeyPair.secretKey.fill(0);
      ephemeralKemKeyPair = null;
    }
  },
};

/** The other device sent an X25519-only (v1) pairing: it needs updating. */
export class PairingVersionError extends Error {
  constructor() {
    super('The other device runs an older version of SD Chat. Update it, then pair again.');
    this.name = 'PairingVersionError';
  }
}

export function isPairInitPayload(value: unknown): value is PairInitPayload {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as PairInitPayload).req === 'pair_init' &&
    typeof (value as PairInitPayload).ephemeralPublicKey === 'string'
  );
}

export function isPairDataPayload(value: unknown): value is PairDataPayload {
  return (
    !!value &&
    typeof value === 'object' &&
    (value as PairDataPayload).req === 'pair_data' &&
    typeof (value as PairDataPayload).senderEphemeralPublicKey === 'string' &&
    typeof (value as PairDataPayload).ciphertext === 'string' &&
    typeof (value as PairDataPayload).nonce === 'string'
  );
}
