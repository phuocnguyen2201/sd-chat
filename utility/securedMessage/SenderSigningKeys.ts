import { supabase } from '../connection';
import { ownPqSigningPublicKey, ownSigningPublicKey } from './MessageSigning';
import { PeerKeyPins } from './PeerKeyPins';
import { MessageEncryption } from './secured';

/*
  Where readers get the key to check a sender's signatures against
  (security #8c). A peer's published key is pinned on first sight; after
  that the pin wins, and a different published key is reported as `changed`
  for the caller to confirm with the user. The user's own messages (sent
  from any of their devices) are checked against this device's own key.
*/

export type SenderKey = {
  /** The key to verify with, or null when there is none. */
  key: string | null;
  /** Set when the published key differs from the pin; `key` is still the pin. */
  changedTo?: string;
  /**
   * The sender's ML-DSA-87 key, once it matches the pin, and when this device
   * pinned it: messages created after `since` must carry a PQ signature.
   */
  pq?: { key: string; since: string | null };
};

type PublishedKeys = {
  signing_public_key?: string | null;
  kem_public_key?: string | null;
  pq_signing_public_key?: string | null;
};

/**
 * Publish this device's signing key and post-quantum keys on the profile
 * when they are missing or out of date (e.g. after the identity key was
 * replaced). Best effort: a failure is retried on the next launch.
 */
export async function publishOwnPublicKeys(userId: string, published: PublishedKeys): Promise<void> {
  const kem = MessageEncryption.ownKemKeyPair(userId);
  const own: PublishedKeys = {
    signing_public_key: ownSigningPublicKey(userId),
    kem_public_key: kem ? MessageEncryption.bytesToBase64(kem.publicKey) : null,
    pq_signing_public_key: ownPqSigningPublicKey(userId),
  };
  const update = Object.fromEntries(
    Object.entries(own).filter(([column, value]) => value && value !== published[column as keyof PublishedKeys])
  );
  if (Object.keys(update).length === 0) return;

  const { error } = await supabase.from('profiles').update(update).eq('id', userId);
  if (error) {
    console.warn('Could not publish the public keys:', error.message);
  }
}

export async function resolveSenderKeys(
  localUserId: string,
  senderIds: string[]
): Promise<Map<string, SenderKey>> {
  const result = new Map<string, SenderKey>();
  const peers = [...new Set(senderIds.filter((id) => id && id !== localUserId))];

  if (senderIds.includes(localUserId)) {
    const ownPq = ownPqSigningPublicKey(localUserId);
    // Own messages from before this device had PQ keys are Ed25519-only, so no cutoff.
    result.set(localUserId, { key: ownSigningPublicKey(localUserId), pq: ownPq ? { key: ownPq, since: null } : undefined });
  }
  if (peers.length === 0) return result;

  type Row = { id: string; signing_public_key: string | null; pq_signing_public_key: string | null };
  const published = new Map<string, Row>();
  const { data, error } = await supabase
    .from('profiles')
    .select('id, signing_public_key, pq_signing_public_key')
    .in('id', peers);
  if (error) {
    // Offline or refused: fall back to whatever is pinned already.
    console.warn('Could not load signing keys:', error.message);
  }
  for (const row of (data ?? []) as Row[]) {
    published.set(row.id, row);
  }

  await Promise.all(
    peers.map(async (peerId) => {
      const current = published.get(peerId)?.signing_public_key ?? null;
      let entry: SenderKey;
      if (!current) {
        entry = { key: await PeerKeyPins.getPinnedSigningKey(localUserId, peerId) };
      } else {
        const { state, pinned } = await PeerKeyPins.checkPeerSigningKey(localUserId, peerId, current);
        entry = state === 'changed' ? { key: pinned, changedTo: current } : { key: current };
      }
      entry.pq = await resolvePqSigningKey(localUserId, peerId, published.get(peerId)?.pq_signing_public_key ?? null);
      result.set(peerId, entry);
    })
  );
  return result;
}

/*
  A PQ key that differs from its pin (or a pinned one that is no longer
  published) is not used, but its pin time still stands: messages after it
  then fail as `invalid` instead of quietly dropping to Ed25519 only.
*/
async function resolvePqSigningKey(
  userId: string,
  peerId: string,
  published: string | null
): Promise<SenderKey['pq']> {
  if (!published) {
    const pin = await PeerKeyPins.getPeerPqPin(userId, peerId, 'pq_signing');
    return pin ? { key: '', since: pin.since } : undefined;
  }
  const { state, since } = await PeerKeyPins.checkPeerPqKey(userId, peerId, 'pq_signing', published);
  return { key: state === 'changed' ? '' : published, since };
}
