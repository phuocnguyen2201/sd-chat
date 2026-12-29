# Security Scan

## Current status (2026-12-18)

Latest status for every finding. The dated entries below keep their status as of that date, so some of them are out of date.

**2026-12-18 OWASP Top 10:2025 review (local stack):** new #33 (Medium, storage readable by any account), #34–#36 (Low), #37–#38 (Info). See the dated entry below. #10 is reopened by #33 for reads; #25 is now done (merged manifest checked).

**Live check 2026-11-27 (read-only, `supabase migration list --linked`, `supabase functions list`):** every migration up to `20261126000200` is applied. `device-pairing` v11 (deployed 2026-11-26 11:22, after the last commit to it), `push` v38 (2026-11-24), `delete-account` v5 (2026-11-23, after its last code change on 2026-10-26). So nothing server-side is waiting for a deploy. What's left is device checks and dashboard settings.

| Status | Findings |
|---|---|
| ✅ Done (16) | #1, #2, #3, #6, #9, #10 (writes only; reads: see #33), #11, #15, #16, #17, #19, #24, #25, #27, #29, #30 |
| 🟡 Live, not checked on a device (14) | #4, #5, #7, #8a, #8b, #8c, #12, #13, #18, #20, #22, #23, #26, #31 |
| 🟡 Needs a dashboard setting (2) | #14 (leaked-password protection is off), #21 (turn on Secure password change; also run the Maestro flows; `delete-account` still has no server-side recent sign-in check) |
| 🟡 Code + tests done, not applied (1) | #33 (Medium, storage reads; `20261218000000_storage_read_members.sql`, branch `security/33-storage-read-members`) |
| 🔴 Open (6) | #34 (Low, senders control `created_at`/`read_by`), #35 (Low, spoofable reaction names), #36 (Low, signed-out tokens work on the data API until expiry), #37 (Info, seed-user profile policy), #38 (Info, broad table grants), #28 (Info, `npm audit`) |
| 🟡 Merged, not applied or shipped (1) | #32 post-quantum hybrid (merged in PR #184; migrations `20261205*` not on the live project) |

Other follow-ups: #8c set `SIGNATURES_REQUIRED_AFTER` once most users are on the new build; #23 the remote pairing screens (S4.3.2, S4.3.3) must use the new `challenge`/`reveal`/`approve` API.

## 2026-12-29: mobile security research (reading only, no scan)

What commonly goes wrong in mobile apps, compared with this code. "Seen" means read in the code, not exploited; nothing here has a finding number yet.

**Handled in the new forgot-password flow**
| Risk | What we do |
|---|---|
| Reset link caught by another app using our URL scheme ([React Native](https://reactnative.dev/docs/security), [Android](https://developer.android.com/privacy-and-security/risks/unsafe-use-of-deeplinks)) | Typed code, no link |
| The code alone signs someone in ([OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html)) | Separate client that saves nothing; user logs in afterwards |
| Finding out who has an account | Same message for unknown emails and per-user limits |
| Old sessions survive a reset | All signed out. Access tokens already issued still work until they expire (up to 1 h, see #36) |
| Reset destroys chat keys | Keys are not touched; the screen says a new phone also needs the key backup |

**Open, to triage**
| Severity | Issue | Suggested fix |
|---|---|---|
| High | QR / linked-device phishing is used against messaging apps ([FBI](https://www.ic3.gov/PSA/2026/PSA260320)). Our pairing protocol was not reviewed for this | Show the new device's name, warn never to share the code, notify other devices |
| Medium-high | Decrypted text in notifications can show on the lock screen (`MessageNotification.ts:123`) | "Hide message text" setting |
| Medium | "Secure password change" accepts any session under 24 h old; the current-password check is only in the app ([Supabase](https://supabase.com/docs/guides/auth/password-security)) | Server-side "require current password". Installed supabase-js 2.89.0 has no `current_password` type, so upgrade first |
| Medium | No screenshot protection on key, pairing and password screens | `expo-screen-capture` |
| Medium | Decrypted attachments stay in the cache if the app is killed (`EncryptedAttachment.tsx:104`) | Delete `att-*` at start and sign-out |
| Medium | The local `android/` folder looks stale and has `allowBackup="true"`, while `app.json` says false | Prebuild again before any local release build |
| Medium | Chat screen takes its id and title from the URL (`[room_id].tsx:70`) | Check the id, load the name from data |
| Medium | Key backup uses scrypt N=2^15, p=1; [OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) lists p=3 at that N | Raise the cost for new backups |
| Low | Push sends without an Expo access token; many `console.*` calls in release; URL scheme is still the template's `starterkitexpo` | Expo push security; strip logs; rename the scheme |

**Not verified:** hosted Supabase settings, a release APK, certificate pinning, the vault server.

## 2026-12-18 — OWASP Top 10:2025 review (manual, local stack, `main` @ `8aad774`)

Done with the project skill `.claude/skills/owasp-top-10-review/` (Strix's agents weren't run: no LLM key). Only what was reproduced counts as a finding.

**Scope:** local Supabase with every migration up to `20261205000300` applied, edge functions served locally (`supabase functions serve`), app source. Accounts: A and B (a DM and a group), O (outsider). Storage buckets were created locally (they don't exist in the local seed). **Production was not touched.** It differs from local: the four `20261205*` PQC migrations aren't live yet, the live Realtime publication and dashboard auth settings weren't checked.
**Baseline:** pgTAP 186/186, Jest 246/246. `npm audit --omit=dev`: 1 critical, 8 high, 9 moderate (see #28).

| Category | Attempted | Result |
|---|---|---|
| A01 Broken Access Control | Outsider reads, counts and embeds on all 13 tables; cross-user updates; message/reaction moves into foreign conversations; participant insert; `wrapped_key` overwrite; storage list/download/upload/overwrite/delete; Realtime as outsider (with a member control); RPCs with other users' ids | **#33 proven** (storage reads). Tables, RPCs, Realtime (`conversations`) hold. Moves into foreign conversations are blocked: Postgres applies the SELECT policy to the new row, not the UPDATE policy's `with check` |
| A02 Security Misconfiguration | `config.toml` auth, function `verify_jwt`, CORS, grants, keys in `.env`/`eas.json`, anon access | **#37, #38** (Info). Only publishable keys present (#1, #15 still fixed). CORS `*` on functions is harmless with bearer tokens |
| A03 Supply Chain | `npm audit`, function imports, workflow actions and triggers | #28 updated. Functions import `npm:@supabase/supabase-js@2` (floating within v2); actions pinned by tag, not SHA. Default workflow token is read-only; no `pull_request_target` |
| A04 Cryptographic Failures | CSPRNG use, nonce generation, constant-time compares, logging, signed fields, plaintext at rest on server | Nothing new proven. All randomness from `expo-crypto`/`nacl.randomBytes`; proofs compared in constant time; logs carry ids only. `created_at` is not signed (part of #34). Legacy plaintext attachments exposed via #33 |
| A05 Injection | Dynamic SQL in migrations, PostgREST filter strings, HTML sinks, confirm page | Nothing found: no `execute` in SQL, no server-side `or`/`ilike` filters built from input, the confirm page uses `textContent` |
| A06 Insecure Design | Group creation, membership, key backfill, impersonation | **#35** (Low). Design notes below |
| A07 Authentication Failures | Weak password signup, brute force, token reuse after sign-out, function token checks | **#36** (Low). Weak passwords refused (8+ chars, all classes); 25 wrong passwords gave no 429 (limit is 30 per 5 min per IP); refresh token revoked on sign-out; edge functions reject signed-out tokens |
| A08 Integrity Failures | Signature coverage, OTA updates, CI artifacts | **#34** (Low). No `expo-updates`, so no OTA channel to abuse |
| A09 Logging & Alerting | Not testable from outside | Code review only: functions log failures without secrets; there is no alerting on repeated auth or pairing failures. Not assessed at runtime |
| A10 Exceptional Conditions | Malformed JSON, wrong types, unknown actions, 5 MB body, missing secret; client signature errors | Nothing found: 400/401 with generic messages, no stack traces; `push` refuses everything when its secret is unset; signature checks fail closed |

### New findings

**#33 (Medium, A01) Any signed-in account can list and download every object in all three storage buckets.** `app_objects_select` (from `20261023000000_storage_ownership_rls.sql`) only checks `bucket_id`. Signup is open, so "any account" means anyone. **Proof:** A uploaded `chat-files/<A–B DM id>/medical-report.pdf`; O listed `chat-files/` (got every conversation folder id), listed the DM folder (name and size) and downloaded the file contents. O's upload, overwrite and delete in that folder were refused (#10's write half holds). **Impact:** attachments sent before #5 are plaintext (the 2026-10-23 live check counted 17 at old filename-based paths), group and profile avatars are readable by non-members, and every conversation's id, file count, sizes and upload times are listable. #10 accepted open reads because attachments are ciphertext since #5; the legacy files and the metadata weren't weighed then. **Fix:** SELECT on `chat-files` and `storage-msg` (and group folders in `avatars`) only when `is_conversation_member((storage.foldername(name))[2]::uuid)`; keep `avatars/<user id>/` readable by signed-in users. Then re-encrypt or delete the legacy plaintext objects. Add the outsider cases to `storage_rls.test.sql`. Status: open.

**#33 fix (2026-12-18, code + tests, applied locally only).** `supabase/migrations/20261218000000_storage_read_members.sql` replaces `app_objects_select`: an object is readable by its uploader (`owner_id`), by any signed-in user if it's in a profile picture folder (`avatars/<profile id>/`), and otherwise only by members of the conversation in its folder (`is_conversation_member`). The app shows files through stored signed URLs, which don't go through this policy, so display is unaffected. `storage_rls.test.sql` now has 29 checks (11 for reads); with the old policy 6 of them fail (every outsider case), with the new one all pass. Full pgTAP 195/195. Storage API replay on the local stack: O's listing of `chat-files/` and of the DM folder return `[]`, O's download and signed-URL request fail; A can still upload, create a signed URL (which works without a login), B (member) can download and list, O can read A's profile picture but not a group avatar, and A can delete their own avatar. **Still to do:** `supabase db push` on the live project; then re-encrypt or delete the legacy plaintext attachments, which stay reachable through any signed URL already stored in `files` (365-day tokens) for members.

**#34 (Low, A08/A01) Senders control `created_at` and `read_by` on their own messages.** `authenticated` has INSERT and UPDATE on every `messages` column, and the policies only check `sender_id`. **Proof:** B inserted a message with `created_at = 2020-01-01` (stored as given) and set `read_by` on its own message to O's id. **Impact:** a member can plant messages that appear weeks back in the history (ordering is by `created_at`, which isn't covered by the signature, so they still show as verified) and fake read receipts. It also corrects #32's residual note: `created_at` is not server-set. A normal user can't use this to skip another sender's PQ check, because they can only write their own rows. **Fix:** revoke INSERT/UPDATE on `created_at`, `read_by` and `id` from `authenticated` (`read_by` is already written by `mark_messages_as_read`, a security definer), or force `created_at = now()` in a trigger. Status: open.

**#35 (Low, A06) Reaction sender names are client-supplied.** `reactions.sender_username` is free text in the insert, and `app/tabs/msg/[room_id].tsx:1050` shows it as-is. **Proof:** B reacted to A's message with `sender_username = "A (spoofed)"`; the row was stored. **Impact:** a member can make a reaction appear to come from another member. **Fix:** show the name from `profiles` via `sender_id` (or set the column in a trigger) and drop it from the client insert. Status: open.

**#36 (Low, A07) Signed-out access tokens keep working on the data API until they expire.** **Proof:** O signed in, signed out (204), then used the old access token: `/auth/v1/user` returned 403 and `device-pairing` 401, but `POST /rest/v1/messages` returned 201. **Impact:** "Sign Out" on a lost or compromised device doesn't stop a copied token for up to `jwt_expiry` (1 hour). This is Supabase's default JWT behaviour. **Fix options:** shorter `jwt_expiry`, or have RLS check that the token's `session_id` still exists in `auth.sessions` (costs a lookup per query). Status: open, decide.

**#37 (Info, A02) Leftover seed-user policy exposes profiles to anonymous users.** `profiles_seed_users_select` (`20261010000000`) lets `anon` read profiles whose `displayname` is `Testing` or `Android Simulator`. **Proof:** B set its display name to `Testing`, and an anonymous request then returned B's profile. A user can only expose their own profile, but the policy shouldn't be on the live project. Related to GitHub #138. **Fix:** drop the policy once Maestro no longer needs it. Status: open.

**#38 (Info, A02) Broad table grants.** `anon` and `authenticated` hold TRUNCATE, TRIGGER and REFERENCES on the public tables, and `anon` holds INSERT/UPDATE/DELETE on most of them (Supabase defaults). PostgREST can't issue TRUNCATE and RLS blocks the rest, so nothing is reachable today, but TRUNCATE ignores RLS. **Fix:** revoke TRUNCATE, TRIGGER, REFERENCES from both roles, and table writes from `anon`. Status: open.

### Re-verified
- #1, #15: `.env` and `eas.json` hold only `sb_publishable_` keys.
- #9: an outsider can't insert participant rows (`permission denied`) or read others' rows.
- #10 (writes): outsiders can't upload, overwrite or delete in another conversation's folder.
- #11, #30: RPC bodies take the caller from `auth.uid()`; `p_user_id` is ignored; no RPC is executable by `anon`; all have `search_path = ''`.
- #21: still open on the server: `delete-account` accepts any valid session token (it does reject signed-out ones).
- #22: a member can fill another member's empty `wrapped_key`, and `wrapped_by` records who did, as designed.
- #24: usernames come back masked.
- #25: `android:allowBackup="false"` in the source and the Gradle-merged manifest (GitHub #163).
- #31: members can update only `name` and `avatar_url` on `conversations`.
- `push`: no secret, wrong secret or a user JWT all get 401.

### Suspected, not proven
- Realtime on `messages` and `reactions`: the local publication only has `conversations`, so outsider subscriptions to messages couldn't be tested. Check the live publication, then repeat the probe.
- No per-account lockout on sign-in (only the per-IP limit). Strong password rules make this low risk.
- Design notes (A06), not findings: any user can add anyone to a group without consent; display names and usernames aren't unique, so impersonation in the user list relies on key pinning and the "Security key changed" dialog.

## 2026-12-04 — #32 post-quantum hybrid for every public-key operation (code + tests, not applied, deployed or shipped)

**Finding (#32, Medium, harvest-now-decrypt-later).** Every public-key step was classical only: X25519 conversation-key wraps on `conversation_participants`, X25519 pairing seals (which carry the identity key), Ed25519 message signatures. Anyone recording the rows or pairing traffic today can decrypt them once a quantum computer can break X25519. Signatures are not a recording risk (forging needs the computer at send time), but they were hardened at the same time. The work followed `documentation/pqc-remediation.md`.

**Fix: hybrid, not replace.** ML-KEM-1024 next to X25519, and ML-DSA-87 next to Ed25519 (`@noble/post-quantum` 0.7.1). Each holds if either half holds. Symmetric parts (ChaCha20-Poly1305, scrypt, HMAC) are unchanged.
- **Keys** (`PqKeys.ts`): both PQ pairs are derived from the X25519 identity secret with HKDF, so pairing, the QR and vault backup need no change. Published in `profiles.kem_public_key` / `pq_signing_public_key`. Peers' PQ keys are pinned on first use **by SHA-256**, because SecureStore values cap at 2048 bytes and the keys are 2-3.5 KB base64.
- **Conversation keys** (`wrapConversationKeyV2`, `wrapConversationKeyFor`): HKDF over `ss_x || ss_k || ct || kem_pk`. Rows record `wrap_version` and `kem_ciphertext`; readers go by version. Writes are v2 whenever the recipient has a KEM key. Once a peer's KEM key is pinned, a missing or changed one throws instead of falling back to v1. Group and DM creation now wrap every row before storing anything.
- **Pairing** (`hybridSeal` / `hybridOpen`): the new device adds a one-time ML-KEM key. Local QR: the key proof (HMAC, now `-v2`) and the 4-hex on-screen check cover both keys, and the 2 KB KEM ciphertext goes through the code row (`local-code-kem`) because the QR is capped at 2900 characters. Remote: the commitment and the 6-digit check cover SHA-256 of the KEM key, so a server can't swap it or grind one after seeing Na. **Downgrade:** the app refuses X25519-only pairing in both directions (`PairingVersionError`, `RemotePairingVersionError`, missing `kemCiphertext`). The server accepts both during rollout, since only the devices can tell a downgrade.
- **Signatures**: `messages.pq_signature` (ML-DSA-87 over `"sdchat-msg-v2-mldsa87" || signingBytes`). For a sender with a pinned PQ key, both signatures must verify, and a message created after this device pinned the key without a PQ signature is `invalid`. Older messages stay Ed25519-only, so history doesn't turn red.

**Bug caught by the new pgTAP test:** the first `wrap_version` CHECK let `(2, null)` through (`char_length(null) = 2092` is null, and a CHECK only rejects false). Fixed with `kem_ciphertext is not null`.

**Not fixed / residual:**
- **No key rotation yet.** Conversations have one key and messages don't record which key encrypted them, so there is nothing to rotate to. A conversation whose key was first sent X25519-only (every conversation today) stays exposed to anyone who recorded those v1 rows, even after its rows are re-wrapped v2. Only conversations created after both sides have PQ keys are protected. Needs a key-epoch design (open question in `in-progress.md`).
- **No downgrade check when reading conversation rows.** A v1 row from a peer with a pinned KEM key is still accepted (old rows are legitimately v1). An attacker who can break X25519 *and* write rows could plant a v1 wrap of a key they chose.
- **Push previews** check Ed25519 only: a 6.2 KB ML-DSA signature doesn't fit a 4 KB FCM push (`shortcut:` comment in `MessageNotification.ts`).
- `created_at` is set by the server, so a database-level attacker can backdate a message to before the PQ pin time and skip the PQ check (same residual as `SIGNATURES_REQUIRED_AFTER`).
- The local QR flow's 16-bit on-screen check and 4-digit proof are still grindable by a server (noted under #23); hybrid means it now has to swap both keys.

**Tests:** Jest 246/246 (39 new or changed: `PostQuantum.test.ts` 15, plus hybrid cases in `MessageSigning`, `PeerKeyPins` (resolver), `LocalKeyTransfer`, `RemoteDevicePairing`). pgTAP `supabase/tests/pq_columns.test.sql` (29); all 10 files 186/186 on the local stack. `device-pairing` was not type-checked (no Deno here) or served locally.

**Pending:** in order: apply the 4 migrations (`20261205000000`-`300`), deploy `device-pairing`, ship the app, wait for adoption, design and run conversation-key rotation, then stop writing v1 and later drop v1 reading (`TODO(pqc)` in `secured.ts`).

## 2026-11-26 — #23 fixed in code: remote pairing needs a check value typed on the old device (not applied or deployed)

**Re-review (the original detail was lost).** Walked the remote flow in `device-pairing` and `RemoteDevicePairing.ts`.
- *Stolen session alone:* can't get keys. The local-code gate in `create` can be passed by a session holder (it can call `local-code-create` itself), but `approve` needs a device that holds the identity key to seal it, and the old 6-character code was shown only on that device.
- *The real gap:* nothing tied the new device's one-time key to anything the user saw. The old device sealed the identity key to whatever `requestingEphemeralPublicKey` the server returned, and the server generated (and knew) the confirmation code. So whoever controls the server or the database could swap in its own key, confirm with its own code, and fetch the identity key. `approve` also wasn't tied to a request id.
- A fingerprint of the key alone wouldn't fix it: the server sees the real key first and can grind one of its own with the same short value. (The local QR flow's 4-hex `pairingCheck` and 4-digit `keyProof` have the same weakness against a server; not changed here.)

**Fix: commit-then-reveal check value** (same idea as Bluetooth numeric comparison). `utility/securedMessage/RemotePairingCheck.ts`:
1. New device: one-time key K and random 32-byte nonce Nn; `create` sends K and H("sd-chat-remote-pairing-commit-v1" || K || Nn).
2. Old device, after the identity check: `challenge` sends a random nonce Na, bound to the request id, K and the commitment it was shown. It remembers K and the commitment.
3. New device: `reveal` sends Nn; the server checks it opens the commitment. The new device shows a 6-digit value from SHA-256 over user id, request id, K, Na and Nn.
4. Old device: checks Nn against the commitment it remembered, and the user types the 6 digits. Only a match seals the key, and only to the remembered K. A mismatch calls `deny`, so each request gets one try.

A server in the middle must commit to its nonce before it sees Na, so it gets one guess at 6 digits (1 in 10^6).

**Server** (`supabase/functions/device-pairing/index.ts`): `create` refuses requests without a commitment ("Update SD Chat…"); new `challenge` (own device, not the requester, matching key + commitment, pending only), `reveal` (requesting device only, nonce must open the commitment), `deny` (another own device; clears key material). `approve` needs the request id, state `revealed`, and the device that challenged. The server-issued code and the `confirm` action are removed.

**Schema:** `supabase/migrations/20261126000200_remote_pairing_check.sql`: columns `requester_commitment`, `approver_nonce`, `requester_nonce`, `challenged_by_device_id`; statuses `challenged` and `revealed`; the one-active-request index covers them. Also revokes the baseline `GRANT ALL` on `device_pairing_requests` and `local_pairing_codes` from `anon`/`authenticated` (RLS already had no policies). Old columns (`code_hash`, …) are kept, unused, so the deployed function doesn't break before the redeploy.

**Not done here:** "approve only from an already-trusted device" on the server. The `devices` flags are client-writable, so the server can't tell; the protection is that only a device holding the identity key can produce a useful sealed payload, and the user's typed check value.

**Tests:**
- Jest `utility/securedMessage/__tests__/RemoteDevicePairing.test.ts` (9): full flow, wrong value (denied, nothing sealed, no retry), a server swapping in its own key, a nonce chosen after seeing Na, sealing only to the challenged key. Full suite 207/207.
- pgTAP `supabase/tests/remote_pairing.test.sql` (10). All 9 files, 157/157.
- End to end against the function served locally (`supabase functions serve`): 27/27, including another account, the requesting device, and a non-challenging device being refused at each step, single-use fetch, and REST access to the table refused.

**Pending:** `supabase db push`, `supabase functions deploy device-pairing`, then build the screens (S4.3.2 new-device request: show the 6 digits; S4.3.3 old-device approval: identity check → `challenge` → type the digits → `approve`, Deny → `deny`).

## 2026-11-26 — #31 fixed in code: members can only change `name` and `avatar_url` (not applied)

**Checked first:** the app updates `conversations` in two places only, `name` (`ChatRoomEditing.tsx:124`) and `avatar_url` (`conversationAPI.updateGroupAvatarForGroupChat`, `utility/messages.ts:488`). Nothing writes `epoch` or `meta_data`. Conversations are created only by the `SECURITY DEFINER` RPCs (`create_conversation_with_participants`, `create_dm_conversation`) and deleted only by `delete-account` (service role). There are no INSERT/DELETE policies, so RLS already blocked those for clients.

**Fix:** `supabase/migrations/20261126000100_conversations_update_columns.sql`:
- `revoke all` on `public.conversations` from `anon` and `authenticated`.
- `grant select` to `authenticated` (the app and realtime need it) and `grant update (name, avatar_url)` to `authenticated`.
- The UPDATE policy is unchanged. With no `WITH CHECK`, Postgres reuses `USING` for UPDATE, so the row must still belong to a conversation the caller is in.

**Tests:** new `supabase/tests/conversations_update.test.sql`, 16 checks: the column grants; a non-creator member can rename and change the avatar; the same member gets 42501 on `created_by`, `is_group` and DELETE; an outsider's rename changes nothing; anon has no access. With the old `GRANT ALL` restored, 10 of the 16 fail. Full local run after `supabase db reset`: **147/147 pass across 8 files**.

**Pending:** `supabase db push`, then on a device: rename a group and change its avatar as a non-creator member (should still work), and confirm the live rename from #176 still shows up.

## 2026-11-26 — Review of #176 (live group renames) and #121; new finding #31

Method: read the merged #176 diff (`2ed8c3c`) and the `conversations` policies and grants in the migrations. No live checks.

- **#176 is fine on its own.** The chat-list listener has no filter, but realtime applies the members-only SELECT policy ("Authenticated can view their conversations") to each subscriber, so non-members get no events. The payload is the `conversations` row, which members can already read. The room listener only takes `name` for groups, so a DM's title can't be changed this way.
- **#121 (deleting `biometricSecurity.ts`)** removes dead code that allowed the device-passcode fallback (`disableDeviceFallback: false`). Nothing imported it. No risk.

| # | Severity | Finding | Where | Status |
|---|---|---|---|---|
| 31 | Low | **Any member can change any column of a conversation, not just its name and avatar.** The UPDATE policy "Allow users update own conversations" only checks membership (`USING`, no `WITH CHECK`), and `authenticated` has `GRANT ALL` on the table. So a member can set `created_by` to themselves or someone else, or flip `is_group`. `created_by` is still trusted in two places: the key-wrapper fallback in `findKeyWrapperPeerId` (used when `wrapped_by` is null, e.g. legacy rows) and `delete-account`'s `.eq("created_by", userId)`. Flipping `is_group` changes how clients name and resolve keys for the chat. #176 makes renames visible live but doesn't widen access. **Fix:** `revoke update on public.conversations from authenticated, anon; grant update (name, avatar_url) on public.conversations to authenticated;`, plus a pgTAP test that a member can rename but can't change `created_by`/`is_group`. Check first that no client or RPC updates other columns as `authenticated`. | `supabase/migrations/20260925000000_baseline_schema.sql:842`, `:1093-1094`; `ConversationKeyResolver.ts:48`; `supabase/functions/delete-account/index.ts:68` | 🟡 **Fixed in code (2026-11-26),** see the entry above. Migration not applied. |

## 2026-11-24 — #22 pin group keys to the member who wrapped the row (code + tests, not deployed)

**The problem:** when a row's key opened, the resolver checked it against the pin for "the wrapper". For a group, the app always took that to be `conversations.created_by`, through the caller's hint in `Chat.tsx` or `findKeyWrapperPeerId`. But any member's device fills empty rows (`backfillMissingWrappedKeys`). So a row backfilled by member M was checked against the creator's pin. That gave a false "Security key changed" dialog, or on first use it pinned M's key under the creator's id, and the real creator's key later looked "changed".

**The fix:**
- **Recording the wrapper:** new column `conversation_participants.wrapped_by`, with a foreign key to `profiles` (`on delete set null`). A `BEFORE INSERT OR UPDATE` trigger sets it to `auth.uid()` whenever `wrapped_key` or `key_nonce` is written. Any other update keeps the old value, such as the reader correcting `other_party_pub_key`. A write without a signed-in user (service role, SQL editor) leaves it null.
- **Clients can't set it:** they have no UPDATE grant on the column. I chose a trigger instead of the RLS check the task suggested: an RLS rule `wrapped_by = auth.uid()` would block the reader's own `other_party_pub_key` correction, and it would still let a client pick the value.
- **Existing rows:** filled in once from `other_party_pub_key`, matched to the single profile holding that public key. Live, read-only: 29 of 34 wrapped rows can be matched, and no public key is shared by two profiles. No live group row currently has this problem, so the fix is preventive.
- **Resolver:** the key the row records is checked against `wrapped_by`. The caller's fallback key is checked against the caller's peer. If `wrapped_by` is missing, or equals the reader, the resolver falls back to the old creator / other-DM-participant logic.

**Residual risk:** `wrapped_by` is server data. A database-level attacker can name any member, but the key still has to match that member's pin. A member who has never been pinned is trusted on first use, the same as #7 and the same as the old `created_by` check.

**Tests:**
- 5 new Jest tests in `PeerKeyPins.test.ts`: a backfilled group row, a pre-#22 row (shows the old false warning), a changed member key, `wrapped_by` equal to self, and the fallback key.
- New pgTAP `supabase/tests/wrapped_by.test.sql` (11 checks).
- 179/179 Jest, and all 6 pgTAP suites pass on the local database.

**Pending:** `supabase db push` (`20261124000100_participants_wrapped_by.sql`). No function deploy is needed.

## 2026-11-24 — #8c per-sender message signatures (code + unit tests, not deployed or tested on a device)

**The problem:** every member of a chat holds the same conversation key, so the AEAD tag only proves "someone in this chat wrote this". The `messages` RLS already requires `sender_id = auth.uid()` on insert and update, so a member can't post as someone else through the API. The remaining risk was a database-level attacker (leaked service key, or the server itself) together with anyone holding the conversation key.

**The fix:**
- **Signing key:** Ed25519, seeded with HKDF-SHA512 from the X25519 identity secret (`info = "sd-chat/signing/v1"`). Every device that holds the identity key has the same signing key, so pairing, QR transfer and vault backup needed no changes. If the identity key leaks, the signing key leaks with it.
- **Publishing:** the app writes the public key to `profiles.signing_public_key` once the tabs gate confirms the identity key. Readers pin it on first use in SecureStore (`peer_signing_key_<me>_<peer>`, next to the #7 pins). A different published key raises the same "Security key changed" dialog. Until the user trusts it, the pin is used.
- **What's signed:** `messages.signature` signs, length-prefixed, `"sdchat-msg-v1"`, `id`, `conversation_id`, `sender_id`, `message_type`, `content`, `nonce`, `wrapped_key` and `key_nonce`. The client creates the message id itself, so a signed row can't be moved to another chat, given to another sender, retyped, or re-inserted under a new id.
- **Where rows are signed:** text send, edit (signed again over the same id), forward of text and attachments (signed by the person forwarding), and image/file upload.
- **Reading:** a message whose signature doesn't verify shows "⚠ Couldn't verify who sent this" under the bubble (testID `signature-warning`). Results are cached for as long as the app runs, and the screen gives the UI thread a turn between checks.
- **Unsigned messages (decision c):** they show normally while `SIGNATURES_REQUIRED_AFTER` (`MessageSigning.ts`) is null. Once it's set to a date, unsigned messages created at or after that date get the warning.
- **Push previews (decision: yes):** the push function now sends `signature`, `created_at` and the sender's `signing_public_key`. The app checks the signature with no network call: it uses the pinned key, or pins the key the push carries for a sender it has never seen. A changed key is never trusted from a push. If the check fails, the notification says "New message".

**Residual risks:**
- (1) Trust on first use: a key swapped before the first pin is trusted, same as #7.
- (2) `created_at` is set by the server, so after the cutoff a database attacker can backdate a forged unsigned message to before it.
- (3) A database attacker can still delete or roll back a message to an earlier signed version (no edit counter). Rollback only works within the same id.
- (4) Ed25519 in plain JS costs about 36 ms to sign and 72 ms to check under Jest. Run CryptoBench on a phone for the real numbers.

**Schema:** `20261124000000_message_signatures.sql`. Both columns are added with `if not exists`, because they were already added by hand on the live project. It also adds base64 format checks and recreates `get_messages_with_reactions` so it returns `signature`. Execute is revoked from `public`/`anon` and granted to `authenticated`/`service_role`.

**Tests:** 30 new (`MessageSigning.test.ts`, `push-notification/__tests__/MessageNotification.test.ts`), and `handleStorage.test.ts` now also checks that the upload row is signed. 160/160 pass. Signing rows were added to the crypto bench.

**Pending:**
- Apply the migration. Without the RPC change, the chat screen doesn't receive `signature` and every signed message looks unsigned.
- Deploy the `push` function.
- Test on two devices.
- Set `SIGNATURES_REQUIRED_AFTER` once most users are on this version.

## 2026-11-23 — #25 session storage, #26 per-account cache, remembered accounts on the login screen (code + unit tests, not on a device yet)

**#25: the session is no longer stored in plaintext.** `utility/auth/SecureSessionStorage.ts` is the Supabase client's `auth.storage` now. A random 32-byte key sits in SecureStore (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`: never in a backup, never moved to another phone). Every value is sealed with tweetnacl secretbox, and only ciphertext goes into AsyncStorage under `enc:<name>`. Without the key a copy opens nothing, and the value reads as missing (sign in again). The old plaintext session moves over on first read, then the plaintext is deleted, so signed-in users stay signed in. `app.json` has `android.allowBackup: false` (needs a new native build).

**The "Invalid Refresh Token" error at the bottom of the screen:**
- `connection.ts` now starts and stops the token refresh with the app's foreground/background state (Supabase's React Native setup). This removes the refresh race on resume.
- `SessionProvider` treats a rejected refresh token as a normal sign-out (it signs out locally, and the card asks for the password) instead of logging an error and leaving the user half signed in.

**#26: one message-cache database per account.** `snapshot.ts` opens `snapshot_<userId>`, and SessionProvider points it at the signed-in account on every account change. The old shared file is deleted the first time a per-account one opens; it's a cache, and Chat rebuilds it. Account deletion reads the cached conversation ids before signing out, then deletes the account's cache file.

**Remembered accounts (user feedback: people forget their account or password):**
- Every account that signs in on the device gets a card on the login screen: name, email, and a locally saved avatar (initials if none). Its latest session is saved on every sign-in and token refresh. Cards, sessions and avatars all go through the sealed storage.
- While any cards exist, the email/password form is hidden. "Sign in to another account" / "Create account" show it, and "Back to saved accounts" returns to the cards. 4 cards per page (2×2), swipe between pages, with page dots.
- Tapping a card that has a session: that account's Face ID / fingerprint (if the user turned it on), else its app PIN, else its password. No grace window. Then it's restored with `setSession`, without a password.
- Tapping a card without one (signed out, or the server rejected it): a password box with the email filled in. Offline: a message, and the session is kept.
- **Sign Out** keeps the card but forgets its session (choice a), and is now `scope: 'local'`. Before, it signed the user out on every device. The **⋯** button on a card → "Remove from this device" deletes the card, its session and its avatar. Account deletion also removes the card and the app PIN.
- **Settings → Switch Account** opens the cards while still signed in. Switching never revokes the previous account's session, so its card keeps working.
- **Pushes:** before another account takes over, this device's push token is turned off for the current account (`deactivateThisDevice`, needs its session) and turned back on if the switch is cancelled. Only the account in use gets pushes on this device. Bootstrap now saves the device's push token for this.
- **Account switch safety:** when the signed-in account changes, SessionProvider clears the old profile and conversation state and holds `loading` until the new profile has loaded, so Bootstrap can't route the new user with the old user's profile.

**Tests:** new `SecureSessionStorage.test.ts`, which checks:
- a round trip, including non-ASCII text;
- no token ever appears in AsyncStorage;
- the key lives only in SecureStore, and every write gets a fresh nonce;
- without the key, nothing opens;
- tampering is refused;
- the plaintext session moves over once;
- removing a value clears both copies.

New `RememberedAccounts.test.ts`, which checks:
- the order of the cards, and no duplicates;
- the avatar is saved and downloaded again only when it changes;
- Sign Out keeps the card, and Remove deletes everything;
- restoring a session gives ok, needs-password, offline, or a refusal when the session belongs to someone else.

Full suite **130/130**, and `tsc` shows no new errors. Maestro:
- new `remembered-account.yaml`;
- new `subflows/show-login-form.yaml`, used everywhere a flow waited for the form;
- `ci/teardown-account.yaml` now answers the PIN wall before deleting (I missed this in #21).

**None of the Maestro flows have been run.**

**Limits:**
- A rooted or jailbroken phone, or malware running as the app, can still read the session.
- Saved sessions for inactive accounts last as long as Supabase refresh tokens do. If the project turns on a session time limit or an inactivity timeout, those cards will ask for the password.
- If the account the user switches away from has no PIN and they choose the password fallback, that account's push token can't be turned off first. It's switched off the next time that account goes through Bootstrap.

| # | Status (2026-11-23) |
|---|---|
| 25 | 🟡 Written, unit tests green. **2026-11-26:** Android project regenerated, `AndroidManifest.xml` now has `allowBackup="false"`. Still to do: confirm it in a built APK. Device check: an existing signed-in install stays signed in, and backgrounding for over an hour no longer shows the refresh error. |
| 26 | 🟡 Written. Device check: switch accounts, and each one sees only its own chat list. |
| Remembered accounts | 🟡 Written. Run `remembered-account.yaml` and try it with 5+ accounts (paging). |

## 2026-11-23 — #21: confirm it's you before sensitive actions (code + unit tests, not on a device yet)

**What it does:** before a sensitive action the app asks for Face ID / fingerprint, **if the user turned them on** (EnableBiometric). If they didn't turn them on, or biometrics don't work (failed match, locked out, nothing enrolled, or the user taps "Use app PIN" on the prompt), the **app PIN wall** appears, 4 or 6 digits (the user picks the length), with a note when biometrics failed. With no PIN set yet, it asks for the account password, then offers to set a PIN. The prompt's fallback is the app PIN, not the device passcode (`disableDeviceFallback: true`). Cancelling the wall itself refuses the action.

| Action | Where | Rule |
|---|---|---|
| Open Manage Keys | `ManageKeys.tsx`, on every open | biometric, else PIN, else password, **every time, no grace window**. Nothing of the screen renders behind it, and Cancel goes back. Settings opens ManageKeys directly; the old `BiometricAuthentication` screen is removed (it failed outright with nothing enrolled). The only exception is the hand-off from PairingCode, which confirmed the user itself and left an issued code (`LocalKeyTransfer.hasIssuedCode`). |
| Show the pairing code (key export) | `PairingCode.tsx`, before a code is made | same, with a 60 s grace window after the Manage Keys check |
| Write or replace the vault backup | `BackupKey.tsx`, before the upload | same |
| Delete account | `Settings.tsx`, `ScanningKeys.tsx` | same, but **always asked** (no grace window) |
| Change password | `Settings.tsx` | new "Current Password" field, checked by signing in again |
| Set up / change the PIN | Settings → App PIN | password to set the first one; biometric or the old PIN to change it |

**The PIN:** `utility/auth/AppPin.ts`. Only a salted PBKDF2-SHA256 hash (10k rounds) is kept in Secure Store (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), per account. After **5 wrong tries the PIN is removed** and the password is needed. The count is stored, so restarting the app doesn't reset it. The hash doesn't really protect a 4-digit PIN; the attempt limit and the Keychain do.

**Server:** `secure_password_change = true` in `config.toml`. That file only affects the local stack, so **the live project needs it turned on in the dashboard** (Authentication → Email → Secure password change). The app's "Current password" sign-in is the recent sign-in it looks for.

**Also fixed:** Change Password used to show "Password updated successfully" even when the update failed (the success message was in `finally`).

**Tests:** 28 new Jest tests in `utility/auth/__tests__/` (PIN storage, attempt limit, salts, per-account separation; biometric cancel vs fallback; the password check). Full suite: 106/106 pass. `tsc` shows no errors in the changed files. Maestro: new `subflows/confirm-identity.yaml` (test PIN 1234) used by open-manage-keys, show-pairing-code, pairing-code-cancel, backup-key and delete-account. change-password types the current password. **The Maestro flows haven't been run yet.**

**Limits:** these checks run in the app. A stolen session used outside the app gets past all of them except the password change, which the server enforces. A server-side recent-sign-in check in `delete-account` would close that for deletion.

| # | Status (2026-11-23) |
|---|---|
| 21 | 🟡 Written, unit tests green. Pending: turn on Secure password change in the dashboard, run the Maestro flows, try it on a device with and without Face ID. |

## 2026-11-23 — Status check (read-only: `supabase migration list --linked`, `supabase functions list`)

- **Applied live:** every migration up to `20261026000000`, so **#9, #11 and #30 are live** (the 2026-10-26 entry below says "not applied"; that's out of date). Still to do for them: rerun the advisors and a device check of read receipts.
- **Not applied:** `20261026000100_drop_profiles_fcm_token.sql` (#13) and `20261026000200_conversations_created_by_no_fk.sql` (#12).
- **`delete-account` live is v3, deployed around 2026-10-10.** That predates the 2026-10-26 change, so creators of groups that still have members probably get the 409. Apply `…000200` first, then redeploy.
- **#27 fixed by the user (2026-11-23):** the private-key byte log is gone from `secured.ts`.
- **#12/#13 re-checked after the user's manual update (2026-11-23):** the live DB still has `profiles.fcm_token` and `conversations_created_by_fkey`, and `delete-account` is still v3. Not applied on the linked project yet.
- **Confirmed still open in the code:** #25 (`connection.ts` uses AsyncStorage; `allowBackup="true"`), #24 (no scrypt bounds, `VaultBackup.ts:290`), #21 (`secure_password_change = false`, `config.toml:180`).

## 2026-10-26 — #11 and #30: RPCs act as the caller (written and tested, not applied)

**#10 storage half is applied live** (the user applied every migration up to `20261023000000` by hand). `storage_rls.test.sql` ran for the first time today: 20/20 pass.

**Fix:** `supabase/migrations/20261026000000_rpc_caller_identity.sql`. Signatures are unchanged, so the app's calls in `utility/messages.ts` keep working.

| Function | Change |
|---|---|
| `create_conversation_with_participants` | Creator and member = `auth.uid()`. `p_user_id` is ignored. Refuses a null caller. |
| `create_dm_conversation` | Already used `auth.uid()`. Now refuses a null caller (it used to fail on a NOT NULL error). |
| `mark_messages_as_read` | `SECURITY DEFINER`, members only (`is_conversation_member`), records `auth.uid()` instead of `p_user_id`, touches only `read_by`. |
| All three | `search_path = ''` (part of #14). EXECUTE revoked from `anon` and `PUBLIC`, granted to `authenticated` and `service_role`. |

**Tests:** `supabase/tests/rpc_auth.test.sql`, 15 checks. Local run: **91/91 pass** across all 4 test files. With the new migration left out, 11 of the 15 fail. That confirms #11 live as described (a group "owned" by `p_user_id`, without the caller in it) and #30 (`read_by` stayed `{}` when another member read the chat).

**Behaviour change:** read receipts now get recorded. Anything in the UI that reads `read_by` will start showing them.

| # | Status (2026-10-26) |
|---|---|
| 10 (storage) | ✅ Applied live (by the user). Device check pending. |
| 11 | 🟡 Migration + tests written, local tests green. **Not applied.** |
| 30 | 🟡 Same migration. **Not applied.** |
| 14 | 🟡 Partly: these 3 functions get a pinned `search_path`. The other mutable ones and leaked-password protection are still open. |

### Later the same day: #20, #13 (`fcm_token`), #12 group creators

- **#20, fixed in code.** `push-Notification.ts` `updateTokenStatus` now deactivates the caller's own tokens on other devices (`.eq('profile_id', …)`), not other users' tokens. Redone by hand rather than popping `stash@{0}`, which also holds old doc edits and the user's `run-maestro.sh` change (the `--data-urlencode` part isn't in the tree yet).
- **#13 `fcm_token`, migration written.** Nothing reads `profiles.fcm_token`: the `push` function uses `push_notification_tokens` (owner-only RLS). The only writer was `components/Push.tsx`, which nothing imports (and which called `useSession()` outside a component), so it's deleted. `20261026000100_drop_profiles_fcm_token.sql` drops the column, and `rls_enabled.test.sql` checks it stays gone. With the reactions half fixed on 2026-10-12, this closes #13 once applied.
- **#12 group creators: decided (user, 2026-10-26).** Keep the creator's id. `20261026000200_conversations_created_by_no_fk.sql` drops `conversations_created_by_fkey`, so `created_by` can keep a deleted account's id. Members' rows were wrapped by the creator, the creator's public key is already on each row (`other_party_pub_key`), and the pin is keyed by `created_by`, so remaining members can still open the group on a new device. `delete-account` no longer refuses with a 409 and no longer clears `created_by` on DMs. It still deletes every conversation the account was in or created that has nobody left. Deno isn't installed, so the function isn't type-checked. **Order:** apply the migration before deploying the function.
- **Also found and fixed:** `app/tabs/msg/[room_id].tsx:440` called `resolveConversationKey`, which isn't imported there. It's a leftover from merging the attachment and key-pinning branches. Forwarding an attachment to a chat whose key isn't cached on this device would throw a ReferenceError. It now uses `resolveConversationKeyInteractive`, like the text-forward path. The other 55 `tsc` errors existed before this change.

| # | Status (2026-10-26) |
|---|---|
| 12 | 🟡 Decision made; migration + function change written, **not applied or deployed**. |
| 13 | 🟡 `fcm_token` migration written, **not applied**. Reactions half done (2026-10-12). |
| 20 | 🟡 Fixed in code, not on a device yet. Still to check live whether other users' tokens were ever deactivated (RLS on `push_notification_tokens` is owner-only, so the old query probably did nothing). |
| 21 | 🟡 The Back button part was fixed in `8552bef` (it now goes to Settings). The rest is open. |

## 2026-10-23 — #10 storage half: bucket ownership policies (written, not applied)

**Live check (read-only, `supabase db query --linked`):** `storage.objects` had 12 policies, one per verb per bucket (`avatars`, `chat-files`, `storage-msg`), each checking only `bucket_id`. Any signed-in user could overwrite or delete anyone's avatar or attachment. All 3 buckets are private. Object names are `<bucket>/<id>/<file>`. Of 72 objects, 3 have no `owner_id` (uploaded with the service key), 17 legacy attachments use old filename-based paths, and 3 avatars sit in a group's folder rather than the uploader's.

**Fix:** `supabase/migrations/20261023000000_storage_ownership_rls.sql` drops the 12 policies by their live names and replaces them with:

| Verb | Rule |
|---|---|
| SELECT | Any signed-in user, all 3 buckets (others' avatars and attachments are displayed; attachments are ciphertext since #5). |
| INSERT | `avatars/<your id>/…`, or `<bucket>/<conversation id>/…` for a conversation you're a member of (group avatars, images, files). |
| UPDATE | Only objects you uploaded (`owner_id`), and only to a name you could insert. |
| DELETE | Only objects you uploaded. |

**Tests:** `supabase/tests/storage_rls.test.sql`, 20 checks. **Not run yet:** Docker isn't running, so there's no local DB. Direct SQL deletes are blocked by `storage.protect_delete` (42501) unless `storage.allow_delete_query` is set, so the test sets it.

**Behaviour notes:** an outsider can still *read* any object (by request). Objects without an `owner_id` can't be changed by clients. Group avatars can be replaced by any member, but only the uploader can delete the old file (the app doesn't delete old group avatars today anyway).

| # | Status (2026-10-23) |
|---|---|
| 10 (storage) | 🟡 Migration + tests written, **not run, not applied.** |

## 2026-10-12 — RLS regression tests (pgTAP) and the ownership gaps they found

**Method:** read the live public schema with `supabase db dump --linked --schema public` (read-only), saved as the baseline migration `20260925000000_baseline_schema.sql`, and built a local database from the migrations. `supabase/tests/ownership_rls.test.sql` checks 55 rules as 3 users (A and B share a DM and a group; O is an outsider), and `rls_enabled.test.sql` checks that RLS is on for every public table. They run in CI (`.github/workflows/rls-tests.yml`) on a throwaway database, never on production.

**Live state at the time of the check:** RLS is on for all 13 public tables. `conversation_participants` (#9), `profiles` (read all, write own), `push_notification_tokens` (own only), and `messages` read/update/delete are correct. Before the fix, 14 checks failed:

| # | Severity | Finding | Status |
|---|---|---|---|
| 10 (tables) | High | `files`, `files_group` and `files_profiles` have an `ALL true` policy: anyone can read, change, add or delete any attachment row or avatar row. | ✅ **Applied live 2026-10-12** (`20261012000000_ownership_rls.sql`, checked in a fresh dump; tests green). The storage-bucket half of #10 is still open. |
| 29 | High | **Message impersonation.** The `messages` INSERT policy checks membership but not `sender_id`, so any member can post a message that shows up as another member's. | ✅ Applied live 2026-10-12: INSERT requires `sender_id = auth.uid()`. |
| 13 (reactions) | Medium | `reactions` SELECT is `true`, and INSERT doesn't check membership, so an outsider can see and add reactions in any chat. | ✅ Applied live 2026-10-12: members only. The `profiles.fcm_token` half of #13 is still open. |
| 30 | Low (functional) | `mark_messages_as_read` isn't `SECURITY DEFINER`, so under "update own messages only" it can't mark the other person's messages as read. Read receipts likely do nothing today. | 🔴 Open. Fix: make it `SECURITY DEFINER`, use `auth.uid()` instead of the `p_user_id` parameter, and only touch `read_by`. |

**To apply:**
1. Mark the baseline as already applied: `supabase migration repair --status applied 20260925000000`.
2. Run `supabase db push`, which applies only `20261012000000_ownership_rls.sql`.
3. Test on a device: send, edit, delete, forward, attachments and the gallery, profile and group avatars, reactions.

## 2026-10-09 — #9 and #12: fixed in code, not yet applied to the live project

**Live check first.** #9 was thought to be resolved, but it is not. The live `conversation_participants` policies (read via `supabase db query --linked`, 2026-10-09) are still `true` for SELECT, INSERT, UPDATE and DELETE. No migration in the repo touched them.

- **#9 — migration written and tested in a rolled-back transaction, not applied.** `supabase/migrations/20261009000000_conversation_participants_rls.sql`:
  - SELECT: members of the conversation only (`is_conversation_member`, SECURITY DEFINER, pinned `search_path`).
  - INSERT: no policy and no grant. Rows come only from the creation RPCs, which run as `postgres` and bypass RLS (checked live).
  - UPDATE: column grant limited to `wrapped_key`, `key_nonce`, `other_party_pub_key`. A user can always update their own row. Another member's row only while its `wrapped_key` is empty (the backfill and group-creation paths). Overwriting an existing key is refused.
  - DELETE: own row only.
  - Test (inside a transaction that ends in `RAISE EXCEPTION`, so it rolls back): outsider SELECT 0 rows, outsider INSERT/UPDATE/DELETE refused, member can't overwrite another member's key, can't change `user_id`, can't delete another member's row, can fill an empty row, and can update its own row. All as expected.
  - Client paths checked: `storeConversationKey` (own row, or a fresh group's rows, which are created empty), `fillMissingConversationKey` (fill-only), `leaveConversation` (own row). No client-side INSERT exists.
- **#12 — code changed, not deployed.** `supabase/functions/delete-account/index.ts` no longer deletes whole conversations. It removes only the caller's participant rows. A conversation is deleted only when nobody is left in it. DMs the caller created get `created_by` cleared, which is safe because DM key lookup doesn't read it. **Open decision:** a group the caller created that still has other members is refused with a 409, before anything changes. Clearing that group's `created_by` would break key lookup for every remaining member (`findKeyWrapperPeerId`). The client currently shows a generic failure for this case. Deno isn't installed here, so the function hasn't been type-checked.

| # | Status (2026-10-09) |
|---|---|
| 9 | 🟡 Migration written and tested (rolled back), **not applied to the live project**. Live policies still open as of this check. |
| 12 | 🟡 Code changed, **not deployed**. The group-creator case needs a decision (see above). |

## 2026-10-03 — Pass 4: manual audit of `main` @ `cb824e5` (#20–#28)

**Source note:** this pass's full write-up was never committed and is lost. This section is rebuilt (2026-10-26) from the summary in `progress.md`, and each item was re-checked against the current code. Severities are re-assessed, not the original ones. #23's original detail is lost, so it's marked to re-check. Method at the time: reading the code only, with no strix skill and no live checks.

| # | Severity | Finding | Where | Status (re-checked 2026-10-26) |
|---|---|---|---|---|
| 20 | Medium | `updateTokenStatus` deactivated tokens with `.neq('profile_id', user.id)`: other users' tokens instead of this user's other devices. Owner-only RLS probably made it a no-op, so a user's old devices were never deactivated either. | `utility/push-notification/push-Notification.ts:124` | 🟡 Fixed in code 2026-10-26. |
| 21 | Medium | No re-authentication for sensitive actions: `secure_password_change = false` (a stolen session can change the password), and key export (ManageKeys / PairingCode), vault backup overwrite (BackupKey) and account deletion need no biometric or password re-check. The biometric screen's Back button used to skip straight to ManageKeys. | `supabase/config.toml:180`, `app/tabs/managekeys/*` | 🟡 Back button fixed (`8552bef`). The rest is 🔴 open. |
| 22 | Low | Group key pinning is keyed by `conversations.created_by`, not by the member who actually wrapped the row. A group row backfilled by another member (`backfillMissingWrappedKeys`) opens with that member's key, which is then checked against the creator's pin. That gives a false "key changed" dialog, or pins the wrong key on first use. Fix: record `wrapped_by` on the row and pin against it. | `ConversationKeyResolver.ts:43` (`findKeyWrapperPeerId`) | 🟡 **Fixed in code (2026-11-24),** see the entry at the top of this file. Migration not applied yet. |
| 23 | Low | Remote (server-relayed) pairing gate. The detail was lost. The remote flow still has no UI, and `create` requires a verified local code (#6). | `supabase/functions/device-pairing/index.ts` | 🟡 **Re-reviewed and fixed in code (2026-11-26),** see the entry at the top. Not applied or deployed. |
| 24 | Low | Vault recovery feeds `kdf_n` / `kdf_r` / `kdf_p` from the `key_backups` row straight into scrypt with no bounds. A huge `N` written to the row (owner-only RLS, so the owner or a DB-level attacker) hangs or crashes the app at recovery. Fix: refuse values outside a fixed range (e.g. `N` ≤ 2^17, `r` ≤ 16, `p` ≤ 4). | `utility/securedMessage/VaultBackup.ts:289-293` | ✅ **Fixed 2026-11-26** (`VaultKdfParams.ts`, merged in PR #175). |
| 25 | Low | The Supabase session (with its refresh token) is kept in AsyncStorage, which is unencrypted, and Android has `allowBackup="true"`, so it can end up in device backups. Fix: SecureStore-backed session storage, or `allowBackup=false`. | `utility/connection.ts:11`, `android/app/src/main/AndroidManifest.xml` | 🔴 Open. |
| 26 | Info | The local snapshot SQLite DB is one file for every account on the device, not namespaced per user like SecureStore keys, so switching accounts can show the previous account's cached data. | `utility/localstorage/snapshot.ts:4` | 🔴 Open. |
| 27 | Info | `secured.ts` logs the first 10 bytes of the **sender private key** when its size is wrong. Rare, but it's key material in device logs. | `utility/securedMessage/secured.ts:340` | 🔴 Open (delete the line). |
| 28 | Info | `npm audit`: 24 high, all build tooling (not shipped in the app). The vault container is less hardened than Traefik in the same compose file (Traefik has `read_only`, `cap_drop`, a non-root user and `no-new-privileges`). vault-service's own `npm audit` was clean. | `package.json`, `sd-chat-vault/docker-compose.yml` | 🔴 Open. |

## 2026-09-29 — Fixes for #5, #7, #8a, #8b (code only, not deployed/tested on device)

Implemented the three remaining findings from the 2026-09-26 manual white-box review pass, each as its own commit on its own local branch, not pushed to GitHub and not merged into `main` yet:

- `security/attachment-encryption` (#5)
- `security/peer-key-pinning` (#7)
- `security/key-import-and-hkdf` (#8a, #8b)

**Method:** code changes only, following the existing envelope-encryption/ECDH patterns already in `secured.ts`. Nothing was run against the live Supabase project for this pass (no live checks, no on-device test) - see "Pending" under each item below.

| # | Fix | Where | Status |
|---|---|---|---|
| 5 | **Attachments are now end-to-end encrypted.** A random per-file key seals the raw bytes with ChaCha20-Poly1305 before upload; only ciphertext reaches storage, under an opaque uuid path instead of a filename-derived one. The filename/mime/size/per-file-key travel inside an encrypted descriptor stored in the message's existing `content`/`nonce`/`wrapped_key`/`key_nonce` columns (no schema change). New `EncryptedAttachment` component decrypts to a local temp file for display (images) or share (files, via `expo-sharing`). | `utility/securedMessage/secured.ts` (`encryptAttachment`/`decryptAttachment`), `utility/handleStorage.ts`, `components/EncryptedAttachment.tsx` | 🟡 **Fixed in code (2026-09-29), not deployed/tested.** `expo-sharing` is a new native dependency - needs a dev-client rebuild before this branch can be tested at all. Attachments uploaded before this change stay plaintext in the buckets. Storage-bucket RLS itself (#10) is unchanged and still lets any authenticated user read any object in `chat-files`/`storage-msg` - it just now only ever contains ciphertext. |
| 7 | **Peer public keys are now pinned (trust-on-first-use).** The first key seen for a peer is pinned in SecureStore; a later unwrap with a different key returns `peer_key_changed` instead of being silently trusted/cached, and UI code (`resolveConversationKeyInteractive`) blocks with a confirmation dialog before trusting the change. The unauthenticated `public_key` notification route param is no longer fed into the resolver as a trust input. | `utility/securedMessage/PeerKeyPins.ts` (new), `utility/securedMessage/ConversationKeyResolver.ts`, `app/tabs/(tabs)/Chat.tsx`, `app/tabs/msg/[room_id].tsx` | 🟡 **Fixed in code (2026-09-29), not deployed/tested.** No live/on-device verification yet. Known limitation: TOFU trusts whatever key a new device first sees - inherent to the pattern, still a real improvement over unconditional trust on every use. |
| 8a | **`ScanningKeys` now verifies a scanned key before installing it,** using the account's advertised `profiles.public_key` (mirrors `VaultBackup.recoverIdentityKey`'s existing `IdentityMismatchError` check, which already existed but wasn't reused here). Extracted as `ScannedKeyVerification.verifyScannedIdentityKey`. | `app/tabs/managekeys/ScanningKeys.tsx`, `utility/securedMessage/ScannedKeyVerification.ts` (new) | ✅ **Fixed in code (2026-09-29), unit-tested.** Not tested on-device yet. |
| 8b | **The hand-rolled HKDF is replaced** with RFC-5869 HKDF via `@noble/hashes` (already a dependency). "Write new, read both": new wraps/seals use the correct derivation immediately; unwrapping tries it first and falls back to the old derivation (kept as `legacyKdfSha512`) so every key already wrapped in the database keeps opening - no migration needed. | `utility/securedMessage/secured.ts` (`hkdfSha512`, `legacyKdfSha512`, `unwrapConversationKey`, `ecdhOpen`) | ✅ **Fixed in code (2026-09-29), unit-tested** (round trip on the new derivation, legacy-wrapped data still opens, wrong key still throws). Not tested on-device yet. |
| 8c | ~~Deferred.~~ **Fixed 2026-11-24**, see the entry at the top of this file. Originally: no per-sender authentication within a conversation; all participants share one symmetric key, so an AEAD tag proves "some group member sent this," not which one. | `utility/securedMessage/MessageSigning.ts`, `SenderSigningKeys.ts` | 🟡 **Fixed in code (2026-11-24), unit-tested.** Not deployed or tested on a device. |

**Also fixed (test infra, not a security finding):** the project's Jest config couldn't run any crypto unit test at all - `@stablelib/chacha20poly1305` and `expo-modules-core` ship ESM/TS sources outside jest-expo's default `transformIgnorePatterns`, and `jest-expo` now needs `@react-native/jest-preset` as an explicit peer dependency it wasn't declaring. Fixed on all three branches so `npx jest utility/securedMessage --watchAll=false` actually runs (62 tests total across the three branches, all passing).

**Pending before any of this is real protection:** apply each branch (they're not merged into `main`), rebuild the dev client for `expo-file-system`/`expo-sharing` before testing `security/attachment-encryption`, and do the live/on-device verification passes 1-3 did for earlier fixes. See `need-action.md`.

## 2026-09-28 — Status update after the manual steps (checked live, read-only)

The user completed every step in need-action.md. Checked live: the trigger is applied (#16, #17), `push` v37 + Vault secret + `notify_push` trigger (#3), `device-pairing` v8 (#6), `delete-account` deployed, `.env` on the publishable key (#15, #1), and the probe users are deleted. Dashboard settings and key rotation are recorded as reported, since SQL can't see them.

**Still open:** **#12 is now live in production** (deploying `delete-account` shipped the whole-conversation wipe). #9 (`conversation_participants` still fully open), #10, #11, #13, #14 (leaked-password protection off). #4 is fixed in code (sealed QR); the migration and the `device-pairing` deploy are pending.

## 2026-09-28 (pass 3) — Email confirmation flow (following Strix `find-security-vulnerabilities-in-code`)

Scope: "Confirm email" (now ON), the new browser confirmation page `confirm-page/`, the `handle_new_user` trigger, `authAPI.signUp`, `app/login.tsx`, the Maestro confirmation script. Method: trust-boundary and data-flow review, plus live checks against project `kblseanmnntpxqzgmsho`:
- two real probe sign-ups to mail.tm inboxes, confirmed by `maestro/scripts/confirm-email.js`
- the trigger run against the live schema inside a rolled-back transaction
- the verify endpoint called with a bogus token (403 `otp_expired`)
- the page loaded in headless Chrome (no CSP violations, token stripped, no auto-verify)

Strix itself was not run (no Docker or LLM key), same as passes 1–2.

### Design decision: confirm in the browser, not through a deep link
The link opens `confirm-page/` in the browser and the user logs in afterwards. There is no redirect back into the app. This removes custom-scheme interception entirely: the app's scheme is the generic `starterkitexpo`, so any app built from the same starter template could register it and receive tokens.

| # | Risk in a browser confirmation page | Mitigation | Status |
|---|---|---|---|
| R1 | Supabase's default link redirects to the Site URL with a live access and refresh token in the URL fragment. **Seen live:** the first probe (logout bug in the script) left a session with a live refresh token. | Email template links straight to the page with `token_hash`. The page calls `verifyOtp` then `signOut()` (revokes the session), with `persistSession: false`. Second probe: 0 sessions, 0 live refresh tokens. |  ✅ Live: template changed (reported by the user, 2026-09-28) |
| R2 | Mail scanners (Safe Links etc.) prefetch the link and burn the one-time token. | Nothing happens on load; `verifyOtp` only runs on a button tap. | ✅ |
| R3 | Redirect allowlist wildcards (e.g. `https://*.vercel.app/**`) let a third party receive tokens. | Site URL = the exact page URL; Redirect URLs = that exact URL only; the app sends no `emailRedirectTo`. |  ✅ Done (reported by the user, 2026-09-28; not visible through SQL) |
| R4 | `token_hash` leaking through Referer or third-party scripts. | No third-party resources (supabase-js 2.89.0 is vendored), `no-referrer`, CSP `default-src 'none'; script-src 'self'; connect-src <project>`. The token is removed from the address bar with `history.replaceState` on load. | ✅ |
| R5 | Domain takeover of an abandoned page URL. | Host on a domain you keep. If retired, remove it from the URL config. |  ✅ Hosted (reported by the user, 2026-09-28) |
| R6 | Phishing habit. | The page never asks for a password or email and shows no server error text or account data. | ✅ |
| R7 | Account enumeration through sign-up. | Same message for new and existing emails. No private key is stored for Supabase's obfuscated user (`identities: []`). The username collision oracle is closed (#17). | ✅ |
| R8 | Email bombing through resend. | 60 s UI cooldown; `max_frequency = 60s` (config.toml; set the same in the dashboard). |  ✅ Done (UI cooldown in code; dashboard interval reported by the user) |
| R9 | Anon (publishable) key on a public page. | Already public in the app. RLS is the guard, so #9–#11 still matter most. | n/a |

### New findings (pass 3)
| # | Severity | Issue | Where | Status |
|---|---|---|---|---|
| 15 | **Critical** | **The local `.env` gives the app's main client a secret key.** `EXPO_PUBLIC_SUPABASE_KEY` starts with `sb_secret_`. `eas.json` and CI use a publishable key, but every local build (`expo run:*`, the `build-*.apk` files) bundles a key that bypasses all RLS. It also hides RLS bugs in local testing: the broken sign-up (#16) would have "worked" locally. | `.env` (gitignored; not in git history: `git log -S` only matches doc text) |  ✅ **Resolved (2026-09-28).** `.env` now uses the publishable key (checked). Rotation reported by the user. |
| 16 | High (availability) | **Sign-up broke once "Confirm email" was turned on.** `signUp` returns no session, so the app's `profiles` insert fails RLS (`auth.uid() = id`). The user sees an error although the account exists and the email was sent. Confirmed live: the probe users have no profile. | `utility/messages.ts` (old `signUp`) |  ✅ **Resolved (2026-09-28, checked live).** The trigger `on_auth_user_created → handle_new_user` is applied; EXECUTE only for postgres and service_role. |
| 17 | Medium | **Username collision fails sign-up and leaks existence.** `profiles.username` is `UNIQUE` and derived from the email's local part, so `john@a.com` then `john@b.com` failed. With the trigger, that would be a 500 "Database error saving new user", an oracle for whether a local part is taken. | `profiles_username_key` |  ✅ **Resolved (2026-09-28, checked live).** The deployed function contains the collision fallback and the key-format check. |
| 18 | Low | **Email local parts are world-readable.** `username` = the email local part, and `profiles` SELECT is `true`, so every user can list other users' email prefixes (helps targeting and phishing). | live `profiles` RLS | 🔴 **Open** (pre-existing behaviour kept). Consider a random or user-chosen handle, or fold into #13. |
| 19 | Info | Live password policy is lower + upper + digit + symbol. The client now checks the same rules on sign-up, with readable messages. `minimum_password_length` is 8 in config.toml; check that the dashboard matches. | `app/login.tsx`, `supabase/config.toml` | ✅ |

~~Left in the live project by this pass: two probe users~~ **Deleted by the user (checked 2026-09-28).** Separately, one legacy user (created 2026-01-14) has no profile row. It predates the trigger; note only.

## 2026-09-26 (pass 2) — Re-scan after commit `755073d`, with live Supabase checks

**Method:** The same Strix method (`find-security-vulnerabilities-in-code`), done by hand again. Strix is installed (`~/.strix/bin/strix`), but it couldn't run locally: Docker isn't running and no LLM key is set. This time the Supabase MCP was connected, so the live project (`kblseanmnntpxqzgmsho`) was inspected read-only: RLS policies, RPC bodies and grants, storage buckets and policies, foreign keys, deployed Edge Functions and the security advisors. That closes the "RLS and RPC not covered" gap from pass 1.

**Verification:** Nothing was exploited and nothing was written to the database. The live checks confirm the policies are configured as described below, but no attack was actually run. The code has not changed since pass 1 except for `755073d`, so #3–#8 were re-checked against the same code.

**Live state of the #1/#2 fixes:**
- `messages_delete_own` **is applied**, so #2 is resolved.
- `delete-account` is **not deployed**. Only `push` (v35) and `device-pairing` (v5) exist. Account deletion in current builds calls a function that doesn't exist, so it fails.
- The service key hasn't been rotated, and the local tag `stale-dark-mode-ee561d1` still exists.

### New findings (pass 2)

| # | Severity | Issue | Where | Status |
|---|---|---|---|---|
| 9 | **Critical** | **Any signed-up user can join any conversation and get its decryption key.** Every `conversation_participants` policy for `authenticated` is `true`: SELECT, INSERT, UPDATE and DELETE. The attack: (1) SELECT lists every conversation id and its members. (2) The attacker INSERTs a row for themselves, with no `wrapped_key`. (3) The next time a real member opens the chat, `backfillMissingWrappedKeys` sees the empty row and wraps the conversation key for the attacker's public key. (4) The attacker now meets the `messages` SELECT policy and can decrypt the full history and everything after it. Signup is open with no email confirmation, so anyone can do this. UPDATE also lets anyone overwrite another member's `wrapped_key` / `other_party_pub_key` (key substitution), and DELETE lets anyone remove anyone from any chat. **Fix:** SELECT only for rows in conversations you belong to. INSERT only through the RPCs (or `user_id = auth.uid()` plus creator checks). UPDATE only on your own row, or only the key columns of rows in a conversation you're in. DELETE only your own row. | live RLS on `conversation_participants`; `utility/securedMessage/ConversationKeyResolver.ts:104` |  🟡 **Fix written 2026-10-09** (migration `20261009000000_conversation_participants_rls.sql`, tested in a rolled-back transaction). **Not applied yet.** Live policies were still `true` on 2026-10-09. |
| 10 | High | **Every user can read, overwrite and delete every attachment and avatar.** The storage policies on `storage-msg`, `chat-files` and `avatars` only check `bucket_id`, for all four verbs. The `files`, `files_group` and `files_profiles` tables have an `ALL` policy of `true`, so any user can list every attachment's path, original filename and 365-day signed-URL token, and can edit or delete the rows. Attachments aren't E2E encrypted (#5), so this exposes the real files. **Fix:** scope object paths to the conversation (e.g. `<conversation_id>/…`) and check membership in the storage policy. Scope the `files*` policies through `messages` → `conversation_participants`. | live storage and `files*` RLS | 🔴 **Open** |
| 11 | High | **`create_conversation_with_participants` trusts the caller's `p_user_id` and can be called without signing in.** It is `SECURITY DEFINER`, `anon` and `authenticated` have EXECUTE, and it uses `p_user_id` as the creator and a member instead of `auth.uid()`. With just the public publishable key, anyone can create group chats "owned" by any user and put any users in them. **Fix:** use `auth.uid()`, reject a null caller, `REVOKE EXECUTE … FROM anon`, and set `search_path`. | live function `public.create_conversation_with_participants` (called from `utility/messages.ts:361`) |  🔴 **Open (re-checked 2026-09-28):** the advisor still flags anon EXECUTE on this function and on `create_dm_conversation`. |
| 12 | Medium | **`delete-account` deletes whole conversations for every member.** It deletes every conversation the caller was in, and `messages`, `reactions` and `files` cascade from `conversations`. So deleting your account wipes group chats and DMs for everyone else too. Combined with #9, any user could join any conversation and then delete their own account to destroy it. The function isn't deployed yet, so this is latent. **Fix:** delete only the caller's participant rows, and delete a conversation only when it has no members left. Fix #9 before deploying. | `supabase/functions/delete-account/index.ts:59-86` |  🔴 **Open, now LIVE (2026-09-28).** `delete-account` was deployed without this fix: any user who deletes their account wipes every shared conversation for all members. **Fix written 2026-10-09, not deployed.** Open decision: group creators (see the 2026-10-09 section). |
| 13 | Medium | **Too much metadata is readable by every user.** `profiles` SELECT is `true`, including `fcm_token` and `public_key`. `reactions` SELECT is `true` across all conversations, so anyone can see who reacted to which message, when. **Fix:** move `fcm_token` out of `profiles`, or expose profiles through a view without it. Scope `reactions` SELECT to conversation members. | live RLS on `profiles` and `reactions` | 🔴 **Open** |
| 14 | Low | **Supabase advisors:** 8 functions have a mutable `search_path`, which matters most for the `SECURITY DEFINER` ones (#11, `create_dm_conversation`, `messages_notify_new`). `messages_notify_new` (a trigger function) can be called by `authenticated`. Leaked-password protection (HaveIBeenPwned) is off. `device_pairing_requests` and `local_pairing_codes` have RLS with no policies, which is fine because only the Edge Function uses them. Separately, and not a security issue: `realtime.messages` has RLS on with no policies, so no client can join the private `user:<id>:notifications` channels that `messages_notify_new` sends to. | live advisors |  🔴 **Open (re-checked 2026-09-28):** still 8 functions with a mutable `search_path`; leaked-password protection still off (may need the Pro plan). |

### Pass 2 status summary
- **Resolved:** #2.
- **Partly fixed:** #1 (code only; rotation and deploy pending).
- **Fixed in code, not deployed:** #3, #6 (2026-09-27).
- **Open:** #4, #5, #7–#14. Suggested order: **#9** (critical, and #12 depends on it) → #10 → #11 → rotate the key and deploy `delete-account` after fixing #12 → #3 → #4.
- **Still not covered:** a dependency (SCA) scan, the gluestack UI components, and running Strix with a live sandbox (needs Docker and an LLM key, or `strix cloud`).

---

## 2026-09-26 — Manual white-box review (following Strix `find-security-vulnerabilities-in-code`)

**Method:** The review followed the method in `.agents/skills/find-security-vulnerabilities-in-code`: map the trust boundaries, trace data flow, and rank findings by what an attacker can actually reach. It was done by reading the code. Strix itself was not run.

**Verification:** Nothing was exploited live. Every finding is confirmed only by reading the code, with no working proof-of-concept. No code or config was changed.

### Findings

| # | Severity | Issue | Where | Status |
|---|---|---|---|---|
| 1 | **Critical** | **The service-role key ships inside every build.** `EXPO_PUBLIC_*` variables are inlined into the JS bundle, and this key (`sb_secret_…`) is set in `.env`, `eas.json` and the CI workflow. Anyone who unpacks the APK gets full access to the database, storage and admin auth. `eas.json` isn't gitignored and holds the key in plaintext. The key was also printed into the 2026-09-26 session transcript. **Rotate it.** | `utility/connection.ts:18` |  ✅ **Resolved (2026-09-28).** `.env` now holds the publishable key (checked), `delete-account` is deployed, the `stale-dark-mode-ee561d1` tag and old APKs are gone (checked). The user reports the key has been rotated; that isn't visible through SQL. |
| 2 | High | **Any user can delete any message.** `deleteMessage` uses the admin client with only a message id and no ownership check. | `utility/messages.ts:677` | ✅ **Resolved.** `deleteMessage` uses the user's session, and the live `messages_delete_own` policy (`sender_id = auth.uid()`) is applied (checked on the live DB). Still worth one on-device test. |
| 3 | High | **Anyone can send spoofed push notifications.** The function accepts any JWT, including the public anon/publishable key. It trusts `sender_id`, `conversation_id` and `content` from the request body, so an attacker can push any text under any sender name to members of any conversation. It also echoes the payload back and leaks the sender's public key. | `supabase/functions/push/index.ts:46-81` |  ✅ **Resolved (2026-09-28, checked live).** `push` v37 deployed with `verify_jwt=false`, Vault `push_webhook_secret` present, `messages` has only `push_notification → private.notify_push`, `preview_capable` column present. |
| 4 | High | **The key-sharing QR code is unencrypted.** It holds the identity private key and every conversation key in plaintext, so a photo of the screen within the 5-minute window exposes all messages. The ECDH seal helpers still exist in `secured.ts` but are unused. | `app/tabs/managekeys/ManageKeys.tsx:37`, `utility/securedMessage/KeySyncPayload.ts` |  🟡 **Fixed in code (2026-09-28), not deployed.** The new device creates a one-time X25519 key while entering the pairing code and sends the public half with `keyProof` = HMAC(code). The old device checks the proof against the code it displayed, then seals the payload (`DevicePairing.sealForPeer`), so the QR holds only ciphertext. Plaintext QRs are refused, and the server refuses `local-code-verify` without the key fields. 10 unit tests (round trip; another device's key, tampering, expiry and a wrong code/user/key all fail). Tested on an iOS simulator: code entry → scanner with the pairing check. Residual: a DB-level attacker could brute-force the 4-digit `code_hash` and swap the key; the pairing check on both screens covers it (same trust as #7). Pending: apply `20260928000100_local_pairing_ephemeral_key.sql`, deploy `device-pairing`, two-device test. |
| 5 | Medium | **Attachments are not end-to-end encrypted.** Images and files are uploaded raw, the filename goes into `messages.content` in plaintext, and signed URLs last 365 days with their tokens stored in the `files` table. | `utility/handleStorage.ts:19-44` | 🟡 **Fixed in code (2026-09-29, branch `security/attachment-encryption`), not deployed/tested.** See the 2026-09-29 entry above. |
| 6 | Medium | **The 4-digit local pairing code is enforced only in the client.** The server's `create` action never checks for a verified `local_pairing_codes` row. The 6-character confirm code is still the real gate. | `supabase/functions/device-pairing/index.ts:134` |  ✅ **Resolved on the server (2026-09-28).** `device-pairing` v8 deployed. The local QR gate is being fixed together with #4. |
| 7 | Medium | **Peer public keys are never verified.** Keys are read from `profiles.public_key` with no fingerprint or safety-number check, so whoever controls the database (or holds the leaked key) can swap keys and intercept new conversations. | `utility/securedMessage/ConversationKeyResolver.ts`, `secured.ts` | 🟡 **Fixed in code (2026-09-29, branch `security/peer-key-pinning`), not deployed/tested.** See the 2026-09-29 entry above. |
| 8 | Low | `ScanningKeys` overwrites the stored identity key without checking it against the profile. Messages aren't sender-authenticated within a conversation, because all participants share one symmetric key. The HKDF is hand-rolled. `minimum_password_length = 6` and `enable_confirmations = false` (**2026-09-28:** confirmations ON live, config.toml now 8 chars + character classes, see pass 3). The vault holds the HS256 JWT secret, which is already documented. | various | 🟡 **Parts a & b fixed in code (2026-09-29, branch `security/key-import-and-hkdf`), not deployed/tested; part c (no sender authentication) fixed in code 2026-11-24, not deployed.** See the 2026-09-29 entry above. |

### Looks solid
- **Vault service** (`sd-chat-vault/vault-service`): verifies JWTs locally, validates the UUID format before building file paths, and writes atomically.
- **`device-pairing` function:** single-attempt confirm, single-use fetch-and-delete, and rejection-sampled codes.
- **`key_backups` table:** RLS is scoped to the owner for all four verbs.

### Not covered
- *(Covered in pass 2 against the live DB; see #9–#14.)* **RLS and RPC SQL** for `profiles`, `conversations`, `conversation_participants`, `messages`, `files*`, `reactions` and the storage buckets. None of it is in the repo, so it couldn't be reviewed. Export it with `supabase db dump --schema public` and review it separately.
- **Dependencies:** no dependency (SCA) scan was run.
- **gluestack UI components** (`components/ui/`).

### Status
- **#1 fixed in code (2026-09-26), key not rotated yet.** `supabaseAdmin` and `EXPO_PUBLIC_SUPABASE_SERVICE_KEY` are gone from the app, `.env`, `eas.json` and the CI workflow. Account deletion now runs in the new `delete-account` Edge Function, which deletes whichever account the caller's JWT belongs to. `eas.json` was **not** gitignored after all: EAS needs it at build time, and what's left in it is `EXPO_PUBLIC_*` values that ship in the bundle anyway. Until the leaked key is revoked in the dashboard, every existing APK still leaks full access.
- **#2 fixed in code, policy not applied yet.** `deleteMessage` uses the user's session and fails when no row was deleted. The ownership check is the RLS policy in `supabase/migrations/20260926000000_messages_delete_own.sql`, which still has to be applied (check the existing `messages` policies first; the file says how). The chat screen now only removes a message from the list once the server delete succeeds.
- Git history: the key was committed in `ee561d1`, which was never pushed. It is only reachable from the local tag `stale-dark-mode-ee561d1`.
- **#3 fixed in code (2026-09-27), not deployed.** See the #3 row. Rollout: `supabase secrets set PUSH_WEBHOOK_SECRET`, `vault.create_secret(…, 'push_webhook_secret')`, deploy `push`, then apply `20260927000000_push_webhook_secret.sql` straight away.
- **#6 fixed in code (2026-09-27), not deployed.** See the #6 row; deploy with `supabase functions deploy device-pairing`.
- **#5, #7, #8a, #8b fixed in code (2026-09-29), each on its own unmerged branch** (`security/attachment-encryption`, `security/peer-key-pinning`, `security/key-import-and-hkdf`). See the 2026-09-29 entry at the top of this file. **#8c deferred by design.**
- Still open: 4 (deploy pending), 9-14 (see pass 2/3 above).
