import { conversationAPI, profileAPI } from '@/utility/messages';
import { ConversationKeyManager } from './ConversationKeyManagement';
import { MessageEncryption } from './secured';
import { PeerKeyPins } from './PeerKeyPins';
import { KEM_PUBLIC_KEY_BYTES } from './PqKeys';

/**
 * Identifies whose public key is expected to have wrapped a conversation
 * row, so a successful unwrap can be checked against that peer's pinned key
 * instead of being trusted outright. `publicKey` is an optional hint (e.g.
 * from a fresh profile fetch); when omitted the resolver looks it up itself.
 */
export type PeerKeyWrapper = { peerId: string; publicKey?: string | null };

/**
 * Outcome of looking for the key of a conversation this device is part of:
 * - `found`             the key is on this device, or was unwrapped from the participant row
 * - `absent`            no wrapped key is stored for this user yet, so one may be minted
 * - `failed`            a wrapped key exists but could not be opened (or opened with an
 *                        unidentifiable wrapper - see `resolveConversationKey`)
 * - `peer_key_changed`  the row opened, but with a public key that differs from the one
 *                        pinned for this peer on a previous device - do not trust yet
 * - `untrusted`         (only from `resolveConversationKeyInteractive`) the user declined
 *                        to trust a changed peer key
 *
 * The `absent` / `failed` split matters. Minting a fresh conversation key on top
 * of a wrapped key that merely failed to open is what leaves two devices holding
 * different keys, which then surfaces on the peer as `Key unwrapping failed`.
 */
export type ConversationKeyLookup =
  | { status: 'found'; key: Uint8Array }
  | { status: 'absent' }
  | { status: 'failed' }
  | { status: 'peer_key_changed'; peerId: string; pinnedKey: string; newKey: string }
  | { status: 'untrusted' };

/** A conversation key wrapped for one participant, in the shape storeConversationKey takes. */
export type WrappedConversationKey = {
  wrappedKey: string;
  nonce: string;
  /** Set for a hybrid (v2) wrap, null for X25519 only (v1). */
  kemCiphertext: string | null;
};

/**
 * The recipient's ML-KEM-1024 public key to wrap to, or null when they have
 * none yet (their app hasn't published one). Their own key for the user's own
 * row. A key published for the first time is pinned (trust on first use, like
 * the X25519 key); after that it must match the pin.
 *
 * Throws instead of returning null once a KEM key is pinned but is missing or
 * different: falling back to an X25519-only wrap then would be a downgrade.
 * `published` is the recipient's `profiles.kem_public_key` when the caller has
 * it already; undefined looks it up.
 */
async function recipientKemKey(
  userId: string,
  recipientId: string,
  published?: string | null
): Promise<Uint8Array | null> {
  if (recipientId === userId) {
    return MessageEncryption.ownKemKeyPair(userId)?.publicKey ?? null;
  }
  if (published === undefined) {
    const { data } = await profileAPI.getParticipantsPublicKey([recipientId]);
    published = data?.[0]?.kem_public_key ?? null;
  }
  if (!published) {
    if (await PeerKeyPins.getPeerPqPin(userId, recipientId, 'kem')) {
      throw new Error('The recipient no longer publishes the post-quantum key pinned for them');
    }
    return null;
  }
  const key = MessageEncryption.base64ToBytes(published);
  if (key.length !== KEM_PUBLIC_KEY_BYTES) {
    throw new Error('The recipient published a malformed post-quantum key');
  }
  const { state } = await PeerKeyPins.checkPeerPqKey(userId, recipientId, 'kem', published);
  if (state === 'changed') {
    throw new Error("The recipient's post-quantum key changed without their identity key changing");
  }
  return key;
}

/**
 * Wrap `conversationKey` for one participant with this device's identity key:
 * hybrid (v2) whenever the recipient has a KEM key, X25519 only (v1, logged)
 * otherwise. Throws like wrapConversationKey when this device has no identity
 * key, and when the recipient's pinned KEM key is gone or changed.
 */
export async function wrapConversationKeyFor(
  conversationKey: Uint8Array,
  userId: string,
  recipientId: string,
  recipientPublicKey: string,
  publishedKemKey?: string | null
): Promise<WrappedConversationKey> {
  const recipientKey = MessageEncryption.base64ToBytes(recipientPublicKey);
  const kemKey = await recipientKemKey(userId, recipientId, publishedKemKey);

  if (kemKey) {
    const wrapped = await MessageEncryption.wrapConversationKeyV2(conversationKey, recipientKey, kemKey, userId);
    return {
      wrappedKey: MessageEncryption.bytesToBase64(wrapped.wrappedKey),
      nonce: MessageEncryption.bytesToBase64(wrapped.nonce),
      kemCiphertext: MessageEncryption.bytesToBase64(wrapped.kemCiphertext),
    };
  }

  console.warn('Recipient has no post-quantum key yet; wrapping the conversation key X25519 only (v1):', recipientId);
  const wrapped = await MessageEncryption.wrapConversationKey(conversationKey, recipientKey, userId);
  return {
    wrappedKey: MessageEncryption.bytesToBase64(wrapped.wrappedKey),
    nonce: MessageEncryption.bytesToBase64(wrapped.nonce),
    kemCiphertext: null,
  };
}

/**
 * Work out whose public key is expected to have wrapped `conversationId`'s
 * key for `userId`, when the caller didn't already know: the creator for a
 * group (unless that's `userId` themself), or the other participant for a DM.
 * Returns null when nobody else can be identified (e.g. a DM whose other
 * participant has left).
 */
async function findKeyWrapperPeerId(conversationId: string, userId: string): Promise<string | null> {
  const { data } = await conversationAPI.getCurrentConversation(conversationId);
  if (!data) return null;

  if (data.is_group) {
    return data.created_by && data.created_by !== userId ? data.created_by : null;
  }

  const other = data.conversation_participants?.find(
    (participant) => participant?.profiles?.id && participant.profiles.id !== userId
  );
  return other?.profiles?.id ?? null;
}

/**
 * Resolve the conversation key for `userId`, in this order:
 *   1. the key this device already holds (memory cache, then secure storage)
 *   2. the wrapped key on this user's `conversation_participants` row
 *
 * Unwrapping is ECDH: it pairs THIS device's private key with the public key of
 * the device that wrapped the row - never with this user's own public key. The
 * row records that public key in `other_party_pub_key`, but rows written before
 * that was handled correctly need a second chance, so `wrapper.publicKey` lets
 * the caller supply what it believes the wrapper's key to be (for a DM, the other
 * participant; for a group, the creator). When a fallback is the one that works,
 * the row is corrected so no other device has to guess again.
 *
 * Before that correction is trusted, the wrapping key is checked against the
 * pin held for that peer (trust-on-first-use, see PeerKeyPins) - a row that
 * unwraps with a key that differs from the pin comes back as
 * `peer_key_changed` rather than being silently trusted and cached, since
 * whoever controls that key can otherwise swap it to intercept the
 * conversation. Prefer `resolveConversationKeyInteractive` from UI code,
 * which asks the user before trusting a changed key.
 */
export async function resolveConversationKey(
  conversationId: string,
  userId: string,
  wrapper?: PeerKeyWrapper
): Promise<ConversationKeyLookup> {
  const cached = await ConversationKeyManager.getKey(userId, conversationId);
  if (cached) {
    return { status: 'found', key: cached };
  }

  const getWrappedKey = await conversationAPI.getWrappedKeyCurrent(conversationId, userId);
  const wrappedKeyRow = getWrappedKey.data?.[0];

  if (!wrappedKeyRow?.wrapped_key || !wrappedKeyRow?.key_nonce) {
    // Nothing stored for this user: either the conversation is brand new, or
    // this device minted the key itself and never wrapped one for its own row.
    return { status: 'absent' };
  }

  const candidatePublicKeys = [wrappedKeyRow.other_party_pub_key, wrapper?.publicKey]
    .filter((candidate): candidate is string => !!candidate)
    .filter((candidate, index, all) => all.indexOf(candidate) === index);

  if (candidatePublicKeys.length === 0) {
    console.error('Cannot unwrap conversation key: wrapping public key unknown', {
      conversationId,
    });
    return { status: 'failed' };
  }

  const myPublicKey = await MessageEncryption.derivePublicKey(userId);

  /*
    Whose pin a candidate key is checked against (security #22):
    - the key the row records was written by `wrapped_by`, set by the database
      to whoever wrote the wrapped key. In a group that is often not the
      creator: any member's device can fill an empty row.
    - the caller's hint key belongs to the caller's hint peer.
    Rows from before `wrapped_by` existed (or written without a signed-in
    user) fall back to the hint, then to the creator / other DM participant.
    `wrapped_by` equal to this user tells us nothing about a peer, so it is
    treated the same as missing.
  */
  const recordedWrapper =
    wrappedKeyRow.wrapped_by && wrappedKeyRow.wrapped_by !== userId ? (wrappedKeyRow.wrapped_by as string) : null;
  let lookedUpPeerId: string | null | undefined;
  const peerFor = async (candidate: string): Promise<string | null> => {
    if (candidate === wrappedKeyRow.other_party_pub_key && recordedWrapper) {
      return recordedWrapper;
    }
    if (wrapper?.peerId) return wrapper.peerId;
    if (lookedUpPeerId === undefined) {
      lookedUpPeerId = await findKeyWrapperPeerId(conversationId, userId);
    }
    return lookedUpPeerId;
  };

  // Read by wrap_version: v1 keeps the X25519 path (with its legacy-KDF
  // fallback), v2 is hybrid. A row without the column (pre-migration) is v1.
  const isV2 = wrappedKeyRow.wrap_version === 2;
  const kemCiphertext: string | null = isV2 ? wrappedKeyRow.kem_ciphertext ?? null : null;
  if (isV2 && !kemCiphertext) {
    console.error('Cannot unwrap conversation key: v2 row without a KEM ciphertext', { conversationId });
    return { status: 'failed' };
  }

  for (const candidate of candidatePublicKeys) {
    try {
      const wrappedKey = MessageEncryption.base64ToBytes(wrappedKeyRow.wrapped_key);
      const keyNonce = MessageEncryption.base64ToBytes(wrappedKeyRow.key_nonce);
      const candidateKey = MessageEncryption.base64ToBytes(candidate);
      const conversationKey = kemCiphertext
        ? await MessageEncryption.unwrapConversationKeyV2(
            wrappedKey, keyNonce, MessageEncryption.base64ToBytes(kemCiphertext), candidateKey, userId
          )
        : await MessageEncryption.unwrapConversationKey(wrappedKey, keyNonce, candidateKey, userId);

      // A row this device wrapped for itself is self-trust, not peer trust -
      // there is no peer key to pin here.
      const isSelfWrapped = !!myPublicKey && candidate === myPublicKey;

      if (!isSelfWrapped) {
        const peerId = await peerFor(candidate);

        if (!peerId) {
          // The row opened, but there is nobody identified to vouch for that
          // key, so it cannot be pinned or trusted - fail closed.
          return { status: 'failed' };
        }

        const check = await PeerKeyPins.checkPeerKey(userId, peerId, candidate);
        if (check.state === 'changed') {
          return { status: 'peer_key_changed', peerId, pinnedKey: check.pinned!, newKey: candidate };
        }
      }

      if (candidate !== wrappedKeyRow.other_party_pub_key) {
        await conversationAPI.storeConversationKey(
          conversationId,
          userId,
          wrappedKeyRow.wrapped_key,
          wrappedKeyRow.key_nonce,
          candidate,
          kemCiphertext
        );
      }

      await ConversationKeyManager.setConversationKey(userId, conversationId, conversationKey);
      return { status: 'found', key: conversationKey };
    } catch {
      // Try the next candidate; only the final failure is worth reporting.
    }
  }

  console.error('Unable to unwrap the conversation key for', conversationId);

  return { status: 'failed' };
}

/**
 * Same as `resolveConversationKey`, but when the peer's key has changed it
 * asks the user before trusting it (`PeerKeyPins.confirmPeerKeyChange`)
 * instead of just reporting `peer_key_changed`. On confirmation the new key
 * is pinned and the lookup is retried; on refusal it resolves `untrusted`.
 * UI code should call this rather than `resolveConversationKey` directly.
 */
export async function resolveConversationKeyInteractive(
  conversationId: string,
  userId: string,
  wrapper?: PeerKeyWrapper,
  peerLabel?: string
): Promise<ConversationKeyLookup> {
  const lookup = await resolveConversationKey(conversationId, userId, wrapper);
  if (lookup.status !== 'peer_key_changed') {
    return lookup;
  }

  const trusted = await PeerKeyPins.confirmPeerKeyChange(peerLabel ?? '');
  if (!trusted) {
    return { status: 'untrusted' };
  }

  await PeerKeyPins.trustPeerKey(userId, lookup.peerId, lookup.newKey);
  return resolveConversationKey(conversationId, userId, wrapper);
}

/**
 * Wrap `conversationKey` for every participant whose row has no wrapped key,
 * and leave every other row alone.
 *
 * This repairs conversations created on a device that had no identity key:
 * the key was kept on that device only and no rows were written, so nobody
 * else could open the chat. Once that device has a valid identity key again,
 * opening the conversation there fills the rows in.
 *
 * Two rules keep this from making things worse:
 * - it only runs when this device's identity key matches `profilePublicKey`.
 *   A row wrapped with the wrong key is no longer empty, so it could never be
 *   repaired afterwards.
 * - it only fills empty rows (enforced by the database, see
 *   `fillMissingConversationKey`), so it never replaces a key another device
 *   already distributed.
 *
 * It also checks each recipient's key against their pin before wrapping for
 * them: this runs in the background with no UI, so a changed key is skipped
 * and logged rather than silently trusted - the next foreground open for
 * that peer will surface the normal confirmation prompt instead.
 */
export async function backfillMissingWrappedKeys(
  conversationId: string,
  userId: string,
  profilePublicKey: string,
  conversationKey: Uint8Array
): Promise<void> {
  const rows = await conversationAPI.getParticipantKeyRows(conversationId);
  const missingIds = (rows.data ?? [])
    .filter((row) => !row.wrapped_key)
    .map((row) => row.user_id);

  if (missingIds.length === 0) {
    return;
  }

  // Every row records the wrapper's public key, which has to be the key this
  // device really holds - derive it rather than trusting the profile alone.
  const myPublicKey = await MessageEncryption.derivePublicKey(userId);
  if (!myPublicKey || myPublicKey !== profilePublicKey) {
    return;
  }

  const { data: profiles } = await profileAPI.getParticipantsPublicKey(missingIds);

  for (const participant of profiles ?? []) {
    if (!participant?.id || !participant.public_key) continue;

    const recipientKey = MessageEncryption.base64ToBytes(participant.public_key);
    if (recipientKey.length !== 32) continue;

    const check = await PeerKeyPins.checkPeerKey(userId, participant.id, participant.public_key);
    if (check.state === 'changed') {
      console.warn('Skipping key backfill for peer with a changed key:', participant.id);
      continue;
    }

    let wrapped: WrappedConversationKey;
    try {
      wrapped = await wrapConversationKeyFor(
        conversationKey, userId, participant.id, participant.public_key, participant.kem_public_key ?? null
      );
    } catch (error) {
      console.warn('Skipping key backfill:', participant.id, error instanceof Error ? error.message : error);
      continue;
    }
    const { error } = await conversationAPI.fillMissingConversationKey(
      conversationId,
      participant.id,
      wrapped.wrappedKey,
      wrapped.nonce,
      myPublicKey,
      wrapped.kemCiphertext
    );

    if (error) {
      console.error('Unable to backfill the conversation key for', conversationId);
    }
  }
}
