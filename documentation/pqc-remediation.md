# SD Chat: post-quantum remediation instructions (for a coding agent)

**Audience:** a coding agent working in the SD Chat repo (Expo / React Native / TypeScript, Supabase backend).
**Goal:** make every public-key operation hybrid, classical plus post-quantum, so recorded traffic and stored rows can't be decrypted later by a quantum computer, and signatures stay unforgeable.
**Background inventory:** `sd-chat-crypto-inventory.md` (same folder). Written 2026-12-04.

## Ground rules
- **Do not change** ChaCha20-Poly1305 message and attachment encryption, the scrypt vault KDF, the HMAC pairing proof or the secretbox session storage. They are symmetric and already safe.
- **Hybrid, never replace.** Keep X25519 and Ed25519, and add ML-KEM and ML-DSA beside them. Security must hold if *either* half holds. (Early Dec 2026, CIRG advised hybrids at the highest security level an app supports, after new lattice research lowered long-term confidence in pure lattice schemes.)
- **Parameter choice:** **ML-KEM-1024** and **ML-DSA-87** (NIST category 5). Keep these sizes in constants so they can change in one place.
- **Library:** `@noble/post-quantum` (pure TS, MIT, same author as the `@noble/hashes` already in use). Use sub-path imports only:
  ```ts
  import { ml_kem1024 } from '@noble/post-quantum/ml-kem.js';
  import { ml_dsa87 } from '@noble/post-quantum/ml-dsa.js';
  ```
  API: `keygen(seed?) → {publicKey, secretKey}`; `encapsulate(pk) → {cipherText, sharedSecret}`; `decapsulate(ct, sk) → sharedSecret` (it does **not** throw on a wrong key; it returns a different secret, so rely on the Poly1305 check failing); `sign(msg, sk)`; `verify(sig, msg, pk) → boolean`.
  Sizes: ML-KEM-1024 pk 1568 / sk 3168 / ct 1568. ML-DSA-87 pk 2592 / sig 4627.
  `react-native-get-random-values` is already a dependency. Make sure it is imported first in the app entry so `crypto.getRandomValues` exists.
- Zero secret buffers after use, as the existing code does.
- **Do not push Supabase migrations to the hosted project or ship a build.** Leave migrations in `supabase/migrations/` for the owner to apply.
- Do every step on a branch, with tests passing at each commit.

## Step A: derive the PQ key pairs from the existing identity secret
Follow the pattern already in `MessageSigning.ts` (`deriveSigningKeyPair` derives the Ed25519 seed from the 32-byte X25519 identity secret with HKDF). Do the same for the PQ keys:
```ts
const kemSeed = hkdf(sha512, identitySecret, undefined, utf8('sd-chat/kem-mlkem1024/v1'), 64);
const kem = ml_kem1024.keygen(kemSeed);
const dsaSeed = hkdf(sha512, identitySecret, undefined, utf8('sd-chat/signing-mldsa87/v1'), 32);
const dsa = ml_dsa87.keygen(dsaSeed);
```
Why: nothing new has to be stored (an ML-KEM secret key is 3168 bytes, larger than SecureStore handles comfortably), and vault backup, QR and remote pairing keep working unchanged because they already carry the identity secret. Cache the derived pairs per user, as `ownKeyCache` does.

## Step B: publish the PQ public keys
New migration (e.g. `20261205000000_pq_public_keys.sql`):
- `profiles.kem_public_key text` and `profiles.pq_signing_public_key text`, both nullable, with CHECK constraints on base64 length (1568 bytes → 2092 chars; 2592 bytes → 3456 chars).
- Only the owner may write them (mirror the RLS and grants used for `signing_public_key` in `20261124000000_message_signatures.sql`).
- Client: after login and key load, publish them if they're missing or wrong (same place `signing_public_key` is published).
- Extend `PeerKeyPins.ts` / `IdentityKeyGuard.ts` so a peer's PQ keys are pinned (TOFU), like the X25519 key.

## Step C: hybrid conversation key wrapping (top priority)
In `utility/securedMessage/secured.ts` add `wrapConversationKeyV2` / `unwrapConversationKeyV2`:
```
ss_x   = X25519(sender_identity_sk, recipient_identity_pk)        // as today
{ct, ss_k} = ml_kem1024.encapsulate(recipient_kem_pk)
ikm    = ss_x || ss_k || ct || recipient_kem_pk                   // bind ct and pk
wrapKey = HKDF-SHA512(ikm, info = 'conversation-key-wrap-v2-hybrid', 32)
wrapped = ChaCha20Poly1305(wrapKey).seal(nonce12, conversationKey)
```
Unwrap: `ss_k = ml_kem1024.decapsulate(ct, own_kem_sk)`, then the same HKDF. If Poly1305 fails, throw.
Schema (new migration): add `kem_ciphertext text` and `wrap_version smallint not null default 1` to **`conversation_participants`** and to **`messages`** (messages also carries `wrapped_key`/`key_nonce`; find every reader, including `get_messages_with_reactions` and the push payload in `utility/push-notification/MessageNotification.ts` and `supabase/functions/push`). Update the column grants and the `participants_update_key_columns` policy, and the `wrapped_by` trigger from `20261124000100`.
Call sites to update: `app/tabs/(tabs)/Chat.tsx` (~lines 198, 307, 326), `ConversationKeyResolver.ts` (~137, 270), `ConversationKeyManagement.ts`.
Rules:
- **Write v2** whenever the recipient has a pinned `kem_public_key`. Otherwise write v1 and log it.
- **Read** by `wrap_version`: v1 goes to the existing path (including the legacy-KDF fallback), v2 goes to the new path.
- After upgrading, **rotate**: when both sides have PQ keys, create a fresh conversation key for new messages and wrap it v2. Re-wrapping an old key does not protect messages that were already recorded under v1.

## Step D: hybrid device pairing (seal/open)
`ecdhSeal` / `ecdhOpen` (used by `DevicePairing.ts` and `RemoteDevicePairing.ts`) carry the identity private key, so they must be hybrid too:
- The receiving device generates an **ephemeral** ML-KEM-1024 pair (random, in memory only, zeroed on cancel) next to its ephemeral X25519 pair.
- The sender encapsulates to it and uses the same combiner as Step C, with info `<existing info>-v2-hybrid`.
- Transport: the ML-KEM public key is 1568 bytes (~2.1 KB base64). Send it through the pairing row in Supabase (add `requesting_ephemeral_kem_public_key` and `kem_ciphertext` columns to the pairing table, next to `requesting_ephemeral_public_key` / `sender_ephemeral_public_key`). Bind it into the existing HMAC key proof (`LocalKeyTransfer.ts`: MAC over both public keys) so the server can't swap it. If the local QR flow puts the key inside the QR, put only the hash in the QR and fetch the key from the row.
- Reject a v1 (X25519-only) pairing once both devices support v2. **Downgrade protection** matters here.

## Step E: hybrid message signatures
In `MessageSigning.ts`:
- Add `pq_signature text` to `messages`. Sign the same `signingBytes(fields)` with ML-DSA-87, and keep the Ed25519 `signature`.
- Use a different domain string for the PQ signature (`'sdchat-msg-v2-mldsa87'`), prefixed to the signed bytes.
- Verify: if the sender has a pinned `pq_signing_public_key`, **both** signatures must verify, or the result is `invalid`. A missing `pq_signature` from such a sender is also `invalid`. Older senders verify Ed25519 only, as today.
- Signature size is about 6.2 KB base64 per message. Check the realtime and push payload limits; send the signature in the row, not in the push.

## Step F: cleanup
- Remove the unused dependencies `aes-js`, `crypto-js` and `expo-random` (no imports exist; grep again before removing).
- Keep `legacyKdfSha512` for reading only. Add a TODO to drop v1 reading after a set migration window.
- Update `documentation/` (`utility/README.md`, `security-scan.md`) and `progress.md`.

## Tests (add under `utility/securedMessage/__tests__/`)
- Derivation is deterministic: same identity secret gives the same KEM and DSA public keys, and different info strings give different keys.
- v2 wrap/unwrap round trip. Wrong recipient → throws. A tampered `ct`, `wrapped_key` or `nonce` → throws.
- A v1 row still unwraps (both the HKDF path and the legacy path).
- Pairing v2 round trip. A swapped ephemeral KEM key fails the key proof. A v1 offer is rejected when both sides are v2.
- Signatures: hybrid valid → `verified`. Bad PQ signature with good Ed25519 → `invalid`. Missing PQ signature from a PQ sender → `invalid`.
- Extend `utility/securedMessage/bench/cryptoBench.ts` with v2 wrap/unwrap, keygen and ML-DSA sign/verify, then run `npm run bench:crypto`. Report timings, and flag anything over ~50 ms on a mid-range phone.

## Done when
- `npm test -- --watchAll=false` passes.
- New and updated migrations are in `supabase/migrations/` with SQL tests in `supabase/tests/`, **not applied**.
- A short summary lists: files changed, new columns, the rollout order (apply migrations → ship app → wait for adoption → rotate keys → later drop v1 writes), and any open questions.

## Implementation notes (2026-12-04, branch `security/pqc-hybrid`)

Done as above, except where noted here.

**Where the plan changed**
- **Messages need no KEM column (step C).** `messages.wrapped_key` / `key_nonce` hold the per-message key sealed with the symmetric conversation key, not an X25519 wrap, so only `conversation_participants` got `kem_ciphertext` / `wrap_version`.
- **PQ pins store a hash (step B).** SecureStore values cap at 2048 bytes; the keys are 2092 and 3456 base64 characters. Pins hold SHA-256 of the key plus the time it was first seen, and the full key is read from `profiles`. Trusting a changed X25519 or Ed25519 key clears the matching PQ pin. `IdentityKeyGuard.ts` only routes this device's own missing key, so it needed no change.
- **"Missing PQ signature → invalid" applies after the pin time (step E).** Otherwise every message a sender sent before upgrading would turn invalid. Messages created before this device pinned the sender's PQ key are checked with Ed25519 alone.
- **Push previews check Ed25519 only.** The ML-DSA signature can't fit a 4 KB push.
- **Local pairing (step D).** The KEM *public* key goes with the pairing code (the QR never carried keys in that direction). The KEM *ciphertext* goes through `local_pairing_codes.kem_ciphertext` (new `local-code-kem` action), because the QR is capped at 2900 characters. The app refuses X25519-only pairing in both directions; the server accepts both during rollout.
- **Rotation (step C) is not built.** There is one key per conversation and messages don't say which key encrypted them, so rotation needs a key-epoch design (column on messages, per-epoch wrapped rows, multi-key local storage, pairing payload). Until then, conversations whose key was first sent X25519-only stay exposed to anyone who recorded those rows.

**Rollout order**
1. Apply `20261205000000`-`20261205000300` (the app reads `wrap_version` / `kem_ciphertext` and writes them, so this must come first).
2. Deploy `device-pairing`.
3. Ship the app. Old and new apps pair only new-to-new.
4. Wait for adoption (most active users have published `kem_public_key`).
5. Rotate conversation keys (needs the epoch design above).
6. Stop writing v1. Then, after a migration window of at least one release cycle plus the longest expected offline period, drop v1 reading and `legacyKdfSha512` (`TODO(pqc)` in `secured.ts`).

**Open questions**
- Key-epoch design for rotation (and whether to rotate on a schedule or only once).
- Should reading refuse a v1 conversation row from a peer whose KEM key is pinned, at least for rows written after the pin?
- Should push previews fetch `pq_signature` before showing text, or is Ed25519 enough for a preview?
- Hermes timings for ML-DSA-87 sign and verify on a mid-range phone.
