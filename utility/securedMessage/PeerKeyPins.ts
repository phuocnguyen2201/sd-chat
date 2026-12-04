import * as SecureStore from 'expo-secure-store';
import { sha256 } from '@noble/hashes/sha256';
import { Alert } from 'react-native';

export type PeerKeyState = 'new' | 'match' | 'changed';

/** Post-quantum keys (PqKeys.ts) pinned next to the X25519 / Ed25519 ones. */
export type PqKeyKind = 'kem' | 'pq_signing';

/** A pinned PQ key: its SHA-256 (base64) and when this device first saw it (ISO 8601). */
export type PqPin = { hash: string; since: string };

/*
  PQ public keys are 2-3.5 KB in base64, over the 2048 bytes SecureStore
  promises to hold, so only their hash is pinned. Callers read the full key
  from profiles and check it against the pin.
*/
function pqPinStorage(kind: PqKeyKind, userId: string, peerId: string): string {
  if (!userId || !peerId) {
    throw new Error('A local user id and a peer id are required to reach a pinned PQ key');
  }
  return `peer_${kind}_key_${userId}_${peerId}`;
}

function pqKeyHash(publicKey: string): string {
  return btoa(String.fromCharCode(...sha256(new TextEncoder().encode(publicKey))));
}

/*
  Pins are namespaced by the LOCAL user, mirroring the identity-key storage
  in secured.ts: signing a second account in on the same device must not mix
  up who trusts which peer's key.
*/
function peerKeyStorage(userId: string, peerId: string): string {
  if (!userId || !peerId) {
    throw new Error('A local user id and a peer id are required to reach a pinned key');
  }
  return `peer_public_key_${userId}_${peerId}`;
}

// Message signing keys (security #8c) are pinned the same way, in their own slot.
function peerSigningKeyStorage(userId: string, peerId: string): string {
  if (!userId || !peerId) {
    throw new Error('A local user id and a peer id are required to reach a pinned signing key');
  }
  return `peer_signing_key_${userId}_${peerId}`;
}

const PIN_OPTIONS = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const PeerKeyPins = {
  /**
   * Trust-on-first-use: the first public key ever seen for a peer is pinned
   * immediately, since there is nothing to compare it against yet. Every
   * later call compares against that pin instead of trusting the key again.
   */
  async checkPeerKey(
    userId: string,
    peerId: string,
    publicKey: string
  ): Promise<{ state: PeerKeyState; pinned: string | null }> {
    const storageKey = peerKeyStorage(userId, peerId);
    const pinned = await SecureStore.getItemAsync(storageKey, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });

    if (!pinned) {
      await SecureStore.setItemAsync(storageKey, publicKey, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      return { state: 'new', pinned: publicKey };
    }

    return { state: pinned === publicKey ? 'match' : 'changed', pinned };
  },

  /**
   * Overwrite the pin for `peerId`. Call only after the user has explicitly
   * confirmed the new key - never on a bare key-mismatch.
   */
  async trustPeerKey(userId: string, peerId: string, publicKey: string): Promise<void> {
    await SecureStore.setItemAsync(peerKeyStorage(userId, peerId), publicKey, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    // The KEM key is derived from the identity key, so a new identity key
    // means a new KEM key: learn it again on first use.
    await SecureStore.deleteItemAsync(pqPinStorage('kem', userId, peerId), PIN_OPTIONS);
  },

  /**
   * Trust-on-first-use for a peer's PQ key (only its hash is stored, see
   * pqPinStorage). A changed key is reported, never re-pinned here: it can
   * only change with the identity / signing key it is derived from, and
   * trusting that one clears this pin.
   */
  async checkPeerPqKey(
    userId: string,
    peerId: string,
    kind: PqKeyKind,
    publicKey: string
  ): Promise<{ state: PeerKeyState; since: string }> {
    const pinned = await this.getPeerPqPin(userId, peerId, kind);
    const hash = pqKeyHash(publicKey);
    if (!pinned) {
      const pin: PqPin = { hash, since: new Date().toISOString() };
      await SecureStore.setItemAsync(pqPinStorage(kind, userId, peerId), JSON.stringify(pin), PIN_OPTIONS);
      return { state: 'new', since: pin.since };
    }
    return { state: pinned.hash === hash ? 'match' : 'changed', since: pinned.since };
  },

  async getPeerPqPin(userId: string, peerId: string, kind: PqKeyKind): Promise<PqPin | null> {
    const raw = await SecureStore.getItemAsync(pqPinStorage(kind, userId, peerId), PIN_OPTIONS);
    if (!raw) return null;
    try {
      const pin = JSON.parse(raw) as PqPin;
      return typeof pin?.hash === 'string' && typeof pin?.since === 'string' ? pin : null;
    } catch {
      return null;
    }
  },

  /** Trust-on-first-use for a peer's message signing key; see checkPeerKey. */
  async checkPeerSigningKey(
    userId: string,
    peerId: string,
    signingKey: string
  ): Promise<{ state: PeerKeyState; pinned: string | null }> {
    const storageKey = peerSigningKeyStorage(userId, peerId);
    const pinned = await SecureStore.getItemAsync(storageKey, PIN_OPTIONS);
    if (!pinned) {
      await SecureStore.setItemAsync(storageKey, signingKey, PIN_OPTIONS);
      return { state: 'new', pinned: signingKey };
    }
    return { state: pinned === signingKey ? 'match' : 'changed', pinned };
  },

  async getPinnedSigningKey(userId: string, peerId: string): Promise<string | null> {
    return SecureStore.getItemAsync(peerSigningKeyStorage(userId, peerId), PIN_OPTIONS);
  },

  /** Overwrite the signing-key pin. Only after the user confirmed the change. */
  async trustPeerSigningKey(userId: string, peerId: string, signingKey: string): Promise<void> {
    await SecureStore.setItemAsync(peerSigningKeyStorage(userId, peerId), signingKey, PIN_OPTIONS);
    // ML-DSA and Ed25519 come from the same identity key: re-learn the PQ one too.
    await SecureStore.deleteItemAsync(pqPinStorage('pq_signing', userId, peerId), PIN_OPTIONS);
  },

  /**
   * Ask the user whether to trust a peer's changed key. Resolves `true` only
   * on the explicit "Trust new key" action - dismissing or cancelling
   * refuses the new key, matching a fail-closed default.
   */
  confirmPeerKeyChange(peerLabel: string): Promise<boolean> {
    return new Promise((resolve) => {
      Alert.alert(
        'Security key changed',
        `${peerLabel || 'This contact'}'s security key has changed since you last spoke. ` +
          'This can happen after they reinstall the app or set up a new device, but it can ' +
          'also mean someone is trying to intercept your messages. Only continue if you trust this change.',
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Trust new key', style: 'destructive', onPress: () => resolve(true) },
        ],
        { cancelable: false }
      );
    });
  },
};
