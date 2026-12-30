# In Progress / Open Items

## Settings, theme, forgot password (2026-12-29): code done, not committed
1. **Manual, before release:** the "Reset password" email template in the Supabase dashboard (`need-action.md`). Until then the email has a link and no code, so Forgot password can't be finished.
2. Then run `maestro/forgot-password.yaml` (mail.tm account). Also not run: the new `change-password.yaml` (it changes the account's password and back), `change-display-name`, `open-manage-keys` and the flows using it, the key-recovery branch in `sign-out.yaml`.
3. The app crashed natively once while starting the dev build (React Native `MountingCoordinator::pullTransaction`). Not seen again in 24 more launches during the regression. Cause unknown; watch for it.
4. Not checked: iOS, and TalkBack/VoiceOver speech for the new rows and sheet.
5. Triage the mobile security research in `security-scan.md`.
6. Key recovery screen, "Sign in to a different account": opening the login screen and Back were checked on the Android emulator. Finishing the sign-in as another account from there was not, nor the edited `recover-key-from-backup.yaml`.

## Chat reading order and media buttons (2026-12-28): code done, not committed
1. Check with VoiceOver on an iPhone: same order, opens on the newest message, stays there when the keyboard opens and when a message arrives.
2. With TalkBack or VoiceOver: press "Access media" while there is text; focus should land on "Send a photo". Also open Message options on the top message.
3. On iOS: the header name is centred and opens Chat Info; the folding of the media buttons looks smooth.
4. Run `interactive-users.yaml` and `rename-group-chat.yaml` (page title changed to "Chat Info").

## Accessibility (2026-12-28): code done, device test pending, not committed
1. Run the device test in `documentation/accessibility/accessibility-audit.md` on a real iPhone and Android phone: speech, focus, and custom actions. The reading order (L7) is fixed, see above.
2. Decide whether the key QR may last longer than 30 s (M3): longer helps people who can't see the screen, but leaves the code on display longer.
3. Run the edited Maestro flows (listed in the report). They change real accounts, so use test ones.
4. Not opened after the change: Manage Keys, Pairing Code, Complete Profile, photo viewer, file messages.
5. Dev only: Metro crashes when a Tailwind class not used before is added while it runs (`react-native-css-interop` calls Metro's change handler with an old event shape). Restart `npx expo start`.

## Performance (2026-12-27): measured, not done
1. Sign and verify with `@noble/curves` Ed25519 instead of tweetnacl: in Node sign 3.06 -> 0.37 ms, verify 5.33 -> 1.49 ms, identical signatures. Keep tweetnacl for X25519 (noble was slower: 0.96 vs 0.58 ms).
2. Attachments: keep the decrypted file (or the ciphertext) on disk; now it is downloaded and decrypted every time a message mounts.
3. Chat list: `FlatList` instead of `ScrollView` + `map`, which draws every chat (92 ms for 50).
4. A 10 MB attachment blocks the JS thread for about 200 ms in Node, longer on a phone.
5. Opening a room loads its messages twice (mount and SUBSCRIBED).
6. No runtime numbers (FPS, RAM, start time): Flashlight needs a release build. CryptoBench has not been run on a phone.

## Maestro (2026-12-27): flows fixed, CI still red
1. CI is green: run 52613972771 (attempt 2, 2026-12-29) passed all 16 flows, with sign-up through testmail.app. Its clean-up failed: delete the left-over account `sdchat-ci-52613972771-2-17756@inbox.testmail.app` in Supabase. The fix and the six added flows are not pushed yet.
   - Next, in order: a receiving test (a script signs in as a second test user and sends an encrypted message; needs its own account), then `backup-key` / `recover-key-from-backup` / the pairing flows.
   - Never covered on emulators: push (the app skips it there), QR key transfer, real fingerprint or Face ID.
2. Not run on a device after the edits: sign-out, change-password, login. Also not run: login-ios, login-errors, change-display-name, backup-key, recover-key-from-backup, remembered-account, pairing-*, account creation and deletion, send-images, send-files.
3. The flows need "Android Simulator" and "Testing" in the first 15 of the users bar (sorted by username). Past 15 users they can drop out.
4. On a dev build, drag Expo's floating Tools button off the "+" first.

## Two-device smoke test (2026-12-27, Android 16 + 17 emulators, dev build): found, not fixed
Items 1, 2, 3 and 6 (missed messages, blank screen after Back, deletes, reactions) are fixed, see progress.md. Not checked on a release build or iOS.
4. Medium: chat list goes stale while it is open (it reloads on focus and on a push).
7. Medium (code only): a room loads its newest 25 messages and has no way to load older ones.
8. Low: a group can be created with only yourself; deselecting someone leaves their name in the group name (code only).
Not tested: push notifications (need a physical device), QR pairing, key recovery, dark-mode sweep, image zoom.

## Key recovery Back fix (2026-12-27): code + test done, device check pending
1. On a device without the key: recover with the passphrase, open Chats, press Back: the app should close, not show the 3 options. Same after QR pairing.
2. After login, press Skip on Enable Biometric, then Back from the chats: the app should close, not show Enable Biometric again.

## Login error dialog (2026-12-27): fixed, not committed
1. Log in with a correct password right after a failed attempt, and run `maestro/login-errors.yaml` (it clears app state, including the device's private key).
2. Not fixed: in `signInAsync`, a failed login while another account is signed in turns off that account's pushes and doesn't turn them back on (the saved-account password box does).

## OWASP review findings (2026-12-18): found, not fixed
0. **The repo is public and security-scan.md is tracked.** Decide before committing the 2026-12-18 entry (it has a working PoC for #33).
1. #33 (Medium): fix written and tested locally on branch `security/33-storage-read-members` (uncommitted). Next: commit and open a PR, then `supabase db push` (applies `20261218000000_storage_read_members.sql`); on a device check that chat images, files, profile pictures and a group avatar still show. Then re-encrypt or delete the legacy plaintext attachments on the live project.
2. #34: revoke INSERT/UPDATE on `messages.created_at`, `read_by`, `id` from `authenticated` (or force `created_at` in a trigger).
3. #35: show reaction names from `profiles`, not `reactions.sender_username`.
4. #36: decide on shorter `jwt_expiry` or an `auth.sessions` check in RLS.
5. #37: drop `profiles_seed_users_select` once Maestro doesn't need the seed users (#138). #38: revoke TRUNCATE/TRIGGER/REFERENCES and anon writes.
6. Check the live Realtime publication; if `messages`/`reactions` are in it, repeat the outsider probe (`.claude/skills/owasp-top-10-review/references/probes.md`).
7. Close GitHub #163 (allowBackup confirmed in the merged manifest).

## #32 post-quantum hybrid (2026-12-04): code + tests done on `security/pqc-hybrid`, nothing applied or shipped
1. Review and open a PR from `security/pqc-hybrid`.
2. `supabase db push` (applies `20261205000000`-`20261205000300`). Must come before the app ships: the new app reads and writes `wrap_version` / `kem_ciphertext`.
3. `supabase functions deploy device-pairing` (not type-checked locally; run `deno check` first).
4. Device checks: create a DM and a group between two updated accounts and confirm the rows are `wrap_version = 2`; an updated and an old account still chat (v1 rows); send, edit, forward show no signature warning; local QR pairing new-to-new works, and an old app on either side gets "Update needed"; Android push previews still show text.
5. Run CryptoBench on a mid-range phone: if hybrid sign/verify is too slow, switch Ed25519 to `@noble/curves` first.
6. **Open: conversation-key rotation.** Needs a key-epoch design (column on messages, per-epoch wrapped rows, multi-key local storage, pairing payload). Until then, existing conversations stay exposed to recordings of their v1 rows.
7. Open: refuse v1 rows from peers with a pinned KEM key when reading? Fetch `pq_signature` for push previews?
8. Later: stop writing v1, then drop v1 reading and `legacyKdfSha512` (`TODO(pqc)` in `secured.ts`).

## Dark mode sweep (2026-11-27): code done, device check pending
1. In dark mode, check: Chat tab (search bar, borders), Create Group Chat panel (+ button), Forward Message panel (long-press a message → Forward), chat room input and the 🖼️/📎 buttons, Chat Info avatar placeholder, the loading modal, and Manage Keys / Pairing Code / Enter Pairing Code / Crypto Bench card borders. Then switch back to light mode and check nothing changed.
2. Run `toggle-darkmode.yaml`.

## SEC-23 / #180 remote pairing check value (2026-11-26): code + tests done, not applied or deployed
1. Commit and open a PR from `security/sec-23-remote-pairing-check`.
2. `supabase db push` (applies `20261126000200_remote_pairing_check.sql`), then `supabase functions deploy device-pairing`. Order doesn't matter much: no screen uses remote pairing yet.
3. When building S4.3.2 / S4.3.3 (#84, #85): new device shows the 6 digits from `reveal()`; old device runs the identity check, then `challenge()`, asks the user to type the digits, then `approve()`; Deny calls `deny()`. Show `RemotePairingCheckError` as "codes don't match, start again".
4. Later: drop the unused `code_hash`, `code_issued_by_device_id`, `attempts` columns and the `code_issued` status once the new function is live.
5. Close GitHub #180 (and mark its backlog task done) after the screens use it.

## SEC-31 / #181 conversation column grants (2026-11-26): code + pgTAP done, not applied
1. Commit and open a PR from `security/sec-31-conversation-columns`.
2. `supabase db push` (applies `20261126000100_conversations_update_columns.sql`).
3. On a device, as a member who didn't create the group: rename it and change its avatar (both should still work); another member sees the rename live (#176).
4. Close GitHub #181 and mark S7.1.11 done in `backlog.json`.

## #176 live group renames (2026-11-26): code done, migration not applied
1. `supabase db push` (applies `20261126000000_conversations_realtime.sql`; it's a no-op if the table is already in the publication).
2. Two simulators: A renames the group in chat settings; B sees the new name in the open room header and on the chat list within a few seconds, without refreshing.
3. A third account that isn't in the group gets no event.
4. Then close GitHub #176 and mark the S2.1 task done in `backlog.json`.
## Settings Security & Backup group (2026-11-24): code done, device check pending
0. Run `npx expo start` once so `.expo/types` knows `/tabs/managekeys/SecurityBackup` (clears TS2820 in Settings.tsx).
1. On a device, in light and dark mode: Settings → Open goes to Security & Backup, each of the three buttons works, and Back returns each time (including from Enable Biometric).
2. Run Maestro on Android: `toggle-darkmode.yaml`, `security-backup.yaml` (new), and one flow using `open-manage-keys.yaml` (e.g. `backup-key.yaml`). Maestro couldn't drive the iOS simulator this session ("Device became unreachable during deviceInfo").

## Group chat sender-name fix (2026-11-24): code done, device check pending
1. In a 3-person group, with the room open on one device, send from the other two: each new message shows its sender name, and it stays after the message is read (read_by update). Images and reactions also stay after a read.

## Chat list PGRST201 fix (2026-11-24): code done, device check pending
1. Reload the app: the Chat tab should list conversations again; open a DM and a group; create a new DM from another account and check that it appears live.
2. Commit the `utility/messages.ts` change on `security/sec-22-wrapped-by` (it fixes a regression from that branch's commit).

## SEC-22 wrapped_by (2026-11-24): code + tests done, migration not applied
1. `supabase db push` applies `20261124000100_participants_wrapped_by.sql` (together with SEC-8c's `20261124000000`).
2. Device test: in a 3-person group, let a non-creator member's device backfill a new member's row, then open the group on the new member's device. There should be no "Security key changed" dialog.
3. Commit with SEC-8c or on its own branch, then close GitHub #69 after the device test.

## SEC-8c message signatures (2026-11-24): code + unit tests done, not deployed or on a device
0. **Before `db push`:** `git pull --ff-only origin main` (brings `20261123000100_pin_search_path.sql`) and `git checkout backup/sec-24-18-14 -- supabase/migrations/20261123000000_mask_usernames.sql`. `backup/sec-24-18-14` was merged in PR #175 (2026-11-26).
1. **Apply `supabase/migrations/20261124000000_message_signatures.sql`.** The columns already exist live; the RPC change is what matters. Until it's applied the chat screen gets no `signature`, so signed messages look unsigned (no warning, no protection).
2. **Deploy the `push` function** (`supabase functions deploy push`). Until then, notification previews treat signed messages as having no signature (still shown while the cutoff is null).
3. Two-device test: send, edit, forward, image and file all show no warning. Changing a row's `content` or `sender_id` in the dashboard shows the warning. Changing a peer's `signing_public_key` shows the "Security key changed" dialog. Old messages show normally.
4. Run CryptoBench on a phone: if `verifyMessageSignature` is slow on Hermes, consider `@noble/curves` ed25519 (about 2× faster in Node).
5. Later: set `SIGNATURES_REQUIRED_AFTER` in `MessageSigning.ts` once most users run this version.
6. Maestro: no flow checks `signature-warning` yet.
7. Close GitHub #70 and mark SEC-8c done in `backlog.json` when it's verified on a device.

## #25 / #26 / remembered accounts (2026-11-23): code + unit tests done, not on a device
1. ~~Regenerate Android~~ done 2026-11-26 (manifest has `allowBackup="false"`). Build an APK and confirm: `aapt dump xmltree app.apk AndroidManifest.xml | grep allowBackup`.
2. Restart Metro with `npx expo start -c` (the Tailwind config changed too).
3. Device checks:
   - Update over an existing signed-in install: you should stay signed in, and AsyncStorage should hold no `sb-…-auth-token` plaintext.
   - Background the app for over an hour, then resume: no "Invalid Refresh Token" error.
   - Sign Out → the card shows "Password needed" → a tap opens the password box.
   - Switch Account → tap the card → the PIN wall → in.
   - 5+ accounts: paging works.
   - ⋯ → Remove deletes the card.
   - Two accounts: each sees only its own chats (#26), and only the active one gets pushes.
4. Run Maestro: `remembered-account.yaml`, plus everything that now uses `subflows/show-login-form.yaml`.
5. Decide whether Supabase should have a session time limit, or an inactivity timeout for refresh tokens. It decides how long a card works without a password.

## GitHub Project backlog (2026-11-23): synced to https://github.com/users/phuocnguyen2201/projects/1
1. Commit `documentation/backlog/` including `.github-sync.json` (it maps backlog ids to issue numbers; without it a re-run falls back to title matching).
2. From now on, change a task's status in `backlog.json` and re-run `python3 documentation/backlog/sync_github_project.py`. Issues closed by hand get reopened by the next run if the JSON still says todo.

## #21 re-authentication (2026-11-23): code + unit tests done, not on a device
1. **Manual:** turn on "Secure password change" in the Supabase dashboard (Authentication → Email). `config.toml` only covers the local stack.
2. Run the Maestro flows touched: open-manage-keys (all pairing flows), backup-key, delete-account, change-password, pairing-code-cancel. They use `subflows/confirm-identity.yaml` (PIN 1234).
3. Device check: with Face ID (cancel must refuse), without (PIN path, 5 wrong tries removes the PIN, then the password), the 4 vs 6 digit choice, and Settings → App PIN change.
4. Optional: a server-side recent-sign-in check in `delete-account`.
5. ~~`biometricSecurity.ts`~~ deleted 2026-11-26 (#121).

## App performance testing (2026-11-02): tools set up, device runs pending
Details in `documentation/testing/performance.md`.
1. Run `npx expo start` once so `.expo/types` picks up the new `CryptoBench` route (clears the tsc error in ManageKeys.tsx).
2. Install Flashlight (`curl https://get.flashlight.dev | bash`), install a release APK, sign in, then run `perf/flashlight/run.sh` and fill in the runtime table in performance.md.
3. Build a release APK with `EXPO_PUBLIC_PERF_BENCH=1`, run Manage Keys → Crypto benchmark on a mid-range Android phone, and record the Hermes numbers.
4. Push a PR to see `perf-render.yml` run. The first run has no baseline on `main` (that step is allowed to fail).
4b. Trigger `maestro-e2e.yml` by hand (workflow_dispatch). Check that the `perf` summary has the crypto table, Reassure and bundle size, and that `e2e` waits for `perf`. Check that Flashlight works on the swiftshader emulator (look for `::warning::Flashlight scenario` lines) and that `maestro-results/flashlight/*.json` exists.
5. Not started: a perf test for `components/EncryptedAttachment.tsx` (it needs expo-file-system mocks).
6. Possible fixes the measurements point at (not started; measure before and after): debounce or memoize the chat list search; move decryption out of render and the composer into its own component; switch the room to FlatList/FlashList; import lucide icons per file; lazy-load the emoji picker.

## RPC caller identity (#11, #30, 2026-10-26): APPLIED LIVE (seen in `migration list`, 2026-11-23); advisor rerun + device check pending
1. Apply: `supabase db push` (only `20261026000000_rpc_caller_identity.sql` should be pending). Then check that `select has_function_privilege('anon', 'public.create_conversation_with_participants(text, uuid, uuid[])', 'execute');` returns false, and rerun the security advisors (3 fewer mutable `search_path` warnings).
2. On device: create a group and a DM, then open a chat as the other member and check that the sender's messages get `read_by` filled in.
3. Next: the rest of #14, #21 (re-auth), #22 (`wrapped_by`), #24 (KDF bounds), #25 (session storage), #27 (delete the key-byte log). Pass 4 is now in security-scan.md.

## #12, #13, #20 (2026-10-26): written, not applied/deployed
1. ~~Run the DB tests~~: 95/95 pass locally (2026-10-26). Without `…000200`, the #12 checks fail as expected. Use `supabase db reset` (not `db start`) after adding a migration: `db start` reuses the old local DB.
2. Before the `fcm_token` drop: `select count(*) from public.profiles where fcm_token is not null;` (stale tokens, nothing reads them).
3. Apply in one push: `20261026000000`, `…000100` (drop `fcm_token`), `…000200` (drop the `created_by` FK). **Then** `supabase functions deploy delete-account`. The function no longer clears `created_by`, so it fails for creators until the FK is gone.
4. Device: delete a throwaway account that created a group with members; the others keep the group and can open it on a fresh install. Log in on two devices with one account; only the latest device keeps an active push token.
5. `stash@{0}`: the #20 part is redone in the tree. The `run-maestro.sh` `--data-urlencode` change is still only in the stash. Pick it out with `git checkout stash@{0} -- .github/scripts/run-maestro.sh` if you want it, then drop the stash.

## Storage bucket RLS (#10, 2026-10-23): APPLIED LIVE by the user; tests 20/20 locally (2026-10-26)
1. On device: change your profile avatar, change a group avatar, send an image and a file, open others' avatars and attachments, delete account (removes own avatar).


## Key recovery lands on ScanningKeys (2026-10-23): code done, not tested on device
1. Simulator: sign in on a wiped device -> alert -> ScanningKeys with no camera -> Enter pairing code / Back to other options / Recover from backup all work.
2. Run `maestro/recover-key-from-backup.yaml` (after `backup-key.yaml` + `login-errors.yaml`).

## RLS tests + ownership migration (2026-10-12): APPLIED LIVE (checked by dump); on-device check pending
1. Push a branch and check that the `RLS tests` Action is green.
2. Applied live by the user (repair + db push), and the policies were checked in a fresh dump. Still needed: an on-device check of send, edit, delete, forward, attachments and the gallery, profile and group avatars, reactions.
3. ~~#20~~: redone in the tree 2026-10-26 (see the #12/#13/#20 section at the top).
4. ~~#30~~: written 2026-10-26, see the RPC caller identity section at the top.
5. ~~`profiles.fcm_token` (#13)~~: migration written 2026-10-26.
6. Chat unit tests from the brainstorm: not started.

## Security pass 4 (2026-10-03): fix list, details in security-scan.md
Nothing fixed yet. Suggested order:
1. **#12 + #9 together:** `delete-account` should remove only the caller's participant row (and a conversation only when it's empty). Then a tracked migration for the `conversation_participants` RLS (member-only, and cross-user UPDATE only when `wrapped_key is null`, via an RPC that sets `wrapped_by`).
2. **#20:** `push-Notification.ts:124` `.neq('profile_id', …)` → `.eq`. Then check live whether other users' tokens were mass-deactivated.
3. #10, #11 (carried).
4. **#21:** `secure_password_change = true` plus re-authentication, a biometric check inside ManageKeys/BackupKey/PairingCode/delete account, and fix the Back button. **#22:** pin against the wrapping member (`wrapped_by`), not `created_by`.
5. Low/info: #23–#28.
Coverage gap: export the live schema (`supabase db dump --schema public`) so the RLS and RPCs can be reviewed from the repo.

## Security #5, #7, #8a, #8b (2026-09-29): code + unit tests only, three unmerged branches
Full detail in progress.md and security-scan.md. Manual steps in need-action.md. To pick up next session:
1. **Merge the three branches** into `main`: `security/attachment-encryption`, `security/peer-key-pinning`, `security/key-import-and-hkdf`. They're independent (off `main`, not off each other); `[room_id].tsx` and `secured.ts` are the only files more than one branch touches, and both diffs are small.
2. **`security/attachment-encryption` needs a dev-client rebuild first** (new native dependency, `expo-sharing`) before any of it can be tested. Once built: upload an image/file and confirm the storage object is opaque ciphertext, confirm image render/zoom and file share-sheet open, confirm forwarding works, confirm the Images & Files gallery renders, confirm a pre-existing (legacy) attachment still opens.
3. **`security/peer-key-pinning`:** on a test project, change a test peer's `profiles.public_key` (or a row's `other_party_pub_key`), clear the local conversation-key cache, open the chat - confirm the "Security key changed" dialog appears, Cancel gives no access/no DB write, "Trust new key" restores access.
4. **`security/key-import-and-hkdf`:** scan a QR with a private key that doesn't match the account and confirm it's rejected with nothing changed; open an existing chat with the local key cache cleared (exercises the legacy-HKDF fallback) and confirm it still opens; create a new chat between two up-to-date devices.
5. **None of this has touched the live Supabase project.** No live checks were run this pass (unlike passes 2/3), since these three findings are pure client-side crypto/logic fixes with no RLS/RPC/schema component.
6. ~~**#8c is deferred**~~ Implemented 2026-11-24, see the SEC-8c section at the top.

## Sealed key QR (security #4, 2026-09-28): code done, deploy pending (need-action.md)
1. Apply `20260928000100_local_pairing_ephemeral_key.sql`, then deploy `device-pairing`, then test on two devices (the old device's sealing path is untested on a device).
2. Ship iOS and Android together: pairing needs both devices on the new build.
3. QR capacity is about 20 conversations. If users hit it, switch the inner payload to a compact binary encoding (16-byte uuid + 32-byte key per conversation, about 2× more).
4. Maestro: make `open-manage-keys` / `show-pairing-code` work on iOS too (tab text "Settings, tab, …", no `back`). Fix the `jest-expo` preset (`npm i -D @react-native/jest-preset`) so `npm test` works.
5. Delete the `sdchat-e2e-*@uberip.com` user left by the simulator run.

## #9 + #12 (2026-10-09): written, not applied or deployed
- #9 was **not** resolved. Live policies on `conversation_participants` were still `true` on 2026-10-09. Migration `20261009000000_conversation_participants_rls.sql` is written and tested in a rolled-back transaction. Not applied.
- #12: `delete-account` now removes only the caller's rows (see security-scan.md). Not deployed.
- **Open decision:** a group the caller created that still has members. The function returns 409 for now. Options are in security-scan.md (2026-10-09).
- Steps: need-action.md, "#9 and #12".
- Also: `/supabase/migrations` is gitignored (`.gitignore` line 47), so new migrations aren't committed.

## Email confirmation (2026-09-28): DONE (user did all manual steps; checked live where possible)
- Leftovers: the mail.tm rate limit in CI (add a retry if it flakes); reinstall-before-first-login key loss; #18.

## Security re-scan pass 2 (2026-09-26): new live-DB findings, full detail in security-scan.md
Fix in this order. Nothing has been changed yet:
1. **#9 Critical**: lock down `conversation_participants` RLS (currently `true` for SELECT/INSERT/UPDATE/DELETE). Any user can insert themselves into any chat, and a member's device then backfills the conversation key to them. Write it as a migration file.
2. **#10 High**: scope storage policies (`storage-msg`, `chat-files`, `avatars`) and the `files`, `files_group` and `files_profiles` RLS to conversation membership or the owner.
3. **#11 High**: `create_conversation_with_participants` should use `auth.uid()` instead of `p_user_id`, `REVOKE EXECUTE FROM anon`, and set `search_path`.
4. **#12**: change `delete-account` to remove only the caller's participant rows (it currently cascades whole conversations' messages for everyone), **then** deploy it. It isn't deployed yet, so account deletion in the app is currently broken.
5. Then the existing items below: rotate the key, #4 QR (#3 is fixed in code, deploy steps under item 3 below).
6. #13/#14: move `fcm_token` off the world-readable `profiles`, scope `reactions` SELECT, fix function `search_path`, turn on leaked-password protection.

## Security review findings (2026-09-26) — #1 and #2 fixed in code, deploy/rotation pending
Manual review, not live-exploited. Ranked by reachability:
1. **Critical: service-role key — code fixed 2026-09-26, rest is manual.** Nothing in the app, `.env`, `eas.json` or CI references it any more. Still to do, in order:
   - Deploy: `supabase functions deploy delete-account` (new function, `verify_jwt = true`). **Fix security-scan #12 first.**
   - ~~Apply `20260926000000_messages_delete_own.sql`~~: confirmed applied (pass 2).
   - Build and test: delete own message, try deleting someone else's (should fail), delete account end to end. Check `unzip -p <apk> assets/index.android.bundle | grep -c sb_secret` is 0.
   - **Rotate:** Supabase Dashboard → Project Settings → API Keys → create a new secret key, delete the leaked `sb_secret_…` one. Check `delete-account` still works afterwards.
   - Delete the GitHub secret `EXPO_PUBLIC_SUPABASE_SERVICE_KEY` and any copy in EAS env vars (`eas env:list`).
   - `git tag -d stale-dark-mode-ee561d1` (the only ref holding the commit with the key, never pushed) and delete the old `build-*.apk` files in the repo root.
   - Old installed builds lose account and message deletion once the key is revoked. Expected.
2. **High: any user could delete any message — RESOLVED.** `messages_delete_own` confirmed live on 2026-09-26 (pass 2). Only an on-device test is left.
3. **High: push function spoofing — FIXED IN CODE 2026-09-27, not deployed.** Order matters:
   - `openssl rand -base64 32`, then `supabase secrets set PUSH_WEBHOOK_SECRET='<secret>'` and `select vault.create_secret('<secret>', 'push_webhook_secret');`
   - Apply `20260927000100_push_tokens_preview_capable.sql` (the new function selects `preview_capable`, and the new app writes it).
   - `supabase functions deploy push`, then **immediately** apply `20260927000000_push_webhook_secret.sql` (replaces the dashboard webhook; pushes 401 in between).
   - Test: curl with the anon key → 401; `select tgname, tgfoid::regproc from pg_trigger where tgrelid='public.messages'::regclass and not tgisinternal;` → only `push_notification → private.notify_push`.
4. **High: the local key-sharing QR carries the identity private key and every conversation key in plaintext** (`ManageKeys.tsx:37`, `KeySyncPayload.ts`). Anyone who photographs the screen within the 5-minute window can read all past and future messages. The ECDH seal helpers still exist in `secured.ts`.
5. **Medium: attachments aren't end-to-end encrypted.** Images and files are uploaded raw (`handleStorage.ts:19-28`), and the file name goes into `messages.content` in plaintext. Signed URLs last 365 days, and their tokens are stored in the `files` table.
6. **Medium: local pairing-code gate — FIXED IN CODE 2026-09-27, not deployed.** `create` now claims (deletes) a verified local code bound to the requesting device, else 403. Deploy `device-pairing`. When the remote flow gets its UI: the new device must call `createRequest` right after `LocalPairingCode.verify` succeeds, and the old device should move on by watching `RemoteDevicePairing.status` (the verified code row is gone once `create` runs, so `LocalPairingCode.status` goes inactive). The local QR flow is still gated only in the client until #4.
7. **Medium: no identity-key verification.** Peer public keys are taken from `profiles.public_key` without a fingerprint or safety-number check, so whoever controls the DB (or the leaked service key) can swap keys and MITM new conversations.
8. **Low/info:** `ScanningKeys` overwrites the local identity key without checking it against the profile public key. Messages aren't sender-authenticated within a conversation (shared symmetric key). The HKDF is hand-rolled. `minimum_password_length = 6` and `enable_confirmations = false` in `config.toml`. The vault holds the HS256 JWT secret, which is already documented.
Coverage gap: the RLS and RPC SQL for the core tables isn't in the repo, so it couldn't be reviewed. It needs exporting (`supabase db dump --schema public`) and a review of its own.

## Remote (server-relayed) device pairing — built but not wired to UI
`supabase/functions/device-pairing`, `RemoteDevicePairing.ts`, and `DeviceIdentity.ts` are fully implemented and callable, but no screen calls them yet. Still needed:
- Login/Bootstrap flow: detect "no local private key" and offer this as an option (currently only the local QR flow in `ManageKeys`/`ScanningKeys` is reachable from the UI).
- An "old device" approval screen: list incoming pairing requests, show the one-time code, call `RemoteDevicePairing.approve()`.
- A "new device" screen: call `createRequest()`, poll `status()`, enter the code via `confirm()`, then `fetchAndUnwrap()`.

## Schema not tracked in-repo
The `devices`, `device_pairing_requests`, and now `local_pairing_codes` tables (and their RLS) were applied by hand-running SQL directly against the Supabase project. There's no `supabase/migrations/` entry for any of them, so a fresh environment/CI wouldn't get this schema automatically. Worth adding migration files for traceability if/when convenient.

## Next up (2026-09-18): `ManageKeys` QR screen — `Done`/`Cancel` should return to Settings
On the **sharing** device, while the QR is displayed (`show_sealed` phase), pressing `Done` currently calls `cancel()`, which only clears `sealedQr` and drops the screen back to the `idle` phase — the user is left sitting on `ManageKeys` with a `Share Keys` button again. Desired behavior: `Done` (and any Cancel path on the QR screen) should navigate to the **Settings** screen instead, i.e. `router.replace({ pathname: '/tabs/(tabs)/Settings' })` — matching what `ScanningKeys` already does on the receiving side when its completion dialog's `Ok` is pressed. To implement next session.
- Decide whether the 30s TTL expiry path (`timeLeft === 0`, which currently also falls back to `idle`) should likewise bounce to Settings, or stay on `ManageKeys` so the user can regenerate — these are currently the same code path and would need splitting.

## Local pairing-code gate + single-QR key sharing — QR scan verified, rest still needs on-device testing
`PairingCode.tsx` / `EnterPairingCode.tsx` + the `local-code-*` Edge Function actions (2026-09-15) sit in front of key sharing; as of 2026-09-16 (commit `4e02cce`) the QR step behind that gate went back to a single plaintext-`KeyObject` QR (the two-QR ECDH handshake was removed — see progress.md).

**Confirmed working on a real device 2026-09-17:** the QR scan itself now completes, after fixing the missing quiet zone on the generated QR (see progress.md's 2026-09-17 entry). Still untested:
- Run through the full flow on two real devices: Settings → Biometric → Share Keys → code shown → other device → Receive Keys → enter code → confirm the (now single) QR scan completes correctly and both accounts match.
- Exercise the failure paths: wrong code (attempts-remaining message), 5 wrong attempts (lockout countdown), code expiry (regenerate button on `PairingCode`), QR expiry (30s, `ManageKeys` clears back to idle), Cancel on all four screens.
- Re-test the **inline** `QrScannerView` camera specifically. The scan was confirmed working while temporarily routed through `CameraView.launchScanner()` (Google's full-screen Code Scanner); that path was then reverted back to the inline `CameraView` and has not itself been re-verified against the fixed QR.
- Check the QR renders and scans in **both light and dark mode** — dark mode was the condition that made it undecodable in the first place.
- `.expo/types/router.d.ts` was hand-patched to add the `PairingCode`/`EnterPairingCode` routes so `tsc` would pass without a running dev server — once `expo start` runs normally it'll regenerate that file properly; just confirm it doesn't collide with the manual patch (it shouldn't, since that file is gitignored and fully regenerated, not merged).
- `BiometricAuthentication.tsx` was deliberately left unchanged (still routes to `ManageKeys`, which now gates both directions via the two new screens) — flag if a different entry point was actually intended.

## Dead code: `utility/securedMessage/DevicePairing.ts`
No longer imported by anything after commit `4e02cce` removed the two-QR ECDH handshake from `ManageKeys`/`ScanningKeys` (see progress.md's 2026-09-16 entry). Left in the tree, not deleted. Worth either removing it (and its `isPairInitPayload`/`isPairDataPayload` guards, and the now-unused `PairInitPayload`/`PairDataPayload` types in `utility/types/user.ts`) or confirming with the user whether the two-QR handshake is meant to come back later — flag before deleting, since it may be intentionally kept as a reference for restoring stronger security later.

## Maestro suite — 6 new flows written 2026-09-17, none run on a device yet
`create-group-chat`, `rename-group-chat`, `edit-message`, `delete-message`, `delete-chat`, `delete-account` were added under `maestro/`. They are YAML-validated only — **none has been executed against an emulator or device**. Expect selector drift on first run, most likely at:
- `rename-group-chat.yaml`'s `point: 88%,7%` header-edit tap (copied from `interactive-users.yaml`, Android-tuned).
- `rename-group-chat.yaml`'s `tapOn: { below: "Group Name" }` relative selector for the pre-filled room-name `TextInput`.
- `delete-chat.yaml`'s `tapOn: "^Delete$"` — depends on Maestro treating text selectors as full-match regex, which the existing flows' `.*Foo.*` style implies but which hasn't been confirmed for an anchored pattern.
- `delete-account.yaml`'s `tapOn: "Skip"` on `EnableBiometric` — the existing account-creation flow taps "Enable Touch ID" instead, so the Skip path is unproven.

Also still uncovered, and all single-device (no blocker, just unwritten): zoom image, shared files tab in `ChatRoomEditing`, standalone logout, Bootstrap's 4 routing branches, `PairingCode` countdown/expiry/regenerate, and every `EnterPairingCode` failure path.

## Maestro — seeded-fixture fragility
~8 of the 15 pre-existing flows depend on a hand-seeded peer account named `"Android Simulator"` and a message with the exact text `"Testing message"` already present in that DM. Nothing creates these; if the Supabase data is reset the suite breaks with confusing selector failures. Worth replacing with a `runScript` + `http` setup step that provisions the peer and the message against Supabase before the flow runs — this is the same mechanism that would remove the need for a second device on the realtime/push tests.

## `BiometricAuthentication` "Back" button navigates forward — decide if intended
`app/tabs/managekeys/BiometricAuthentication.tsx:62`: the button labelled **"Back"** calls `router.push('/tabs/managekeys/ManageKeys')`, so it skips the biometric check entirely and lands on key management. Either the label is wrong (should be `router.back()`) or the bypass is intentional for testing. Flagged, not changed — it currently doubles as the only way a Maestro flow can reach `ManageKeys` without a biometric sensor.

## Conversation-key divergence fix — needs two-device verification (2026-09-17 session 3)
The `Key unwrapping failed` re-keying bug is fixed in code (see progress.md) but **nothing has been run on a device**. To verify:
- Fresh accounts on both devices. A taps B in the **user avatar list**, sends a message; B opens from the **chat list** and reads it. Then B taps A in the **user avatar list** (the path that used to re-key) and confirms the thread still decrypts on both sides.
- Repeat with "Delete chat" in the middle: B deletes the chat, then reopens it via A's avatar. B should recover its own key rather than mint a new one, and A should still read every message.
- Group chat: create a group, confirm each invited participant can open it. The group path (`other_party_pub_key` = creator's key, and the restored `isGroup` branch in `handleConversationPress`) has never worked correctly, so this is effectively a first test, not a regression check.
- Confirm a message that genuinely cannot be decrypted now renders as `Message cannot be decrypted on this device` instead of blanking the screen.

**Known gap:** conversations already broken by the old behaviour will stay broken — each device keeps its own key in Secure Store and the local cache deliberately wins over the database row. Clear app storage on one device or use a new conversation when testing.

**Still unverified assumption:** `get_conversation_between_users` (hand-applied SQL, not in `utility/types/supabse.ts`) is assumed to return rows shaped `{ conversation_id }`. `verifyDMConversation` no longer decides whether a key is minted, so a wrong shape is no longer dangerous — but it is worth confirming the column name, since a mismatch means that guard has silently never worked.

## OPEN EDGE CASE — legacy conversations still unopenable after the 2026-09-17 key fixes

**Observed 2026-09-17, on device.** After the conversation-key fixes (see progress.md), a **brand new pair of accounts sends and receives normally in both directions** — DM and group. The fixed resolution path is therefore correct. But a **pre-existing** group conversation still fails with `[resolveConversationKey] no candidate public key could unwrap this row`, meaning neither the row's `other_party_pub_key` **nor** the computed creator/other-participant public key opens it. Both ECDH candidates were rejected by Poly1305.

This is not a logic bug in the current code — it is data written under the old behaviour that the client can no longer open. Deferred deliberately; capture the cause before choosing a remedy.

### What is already ruled out
- Wrong public key *selection* in the client. Every path now tries the row's recorded key and the computed wrapper key, and repairs the row when the fallback wins. Fresh accounts prove the selection is right.
- Key *sizes* and the wrap direction: `unwrapConversationKey` validates 32/32 and throws a distinct error otherwise; the wrap is `sender_priv` + `receiver_pub`, which is correct.

### Leading hypotheses, in order
1. **A keypair changed after the conversation was created.** Either the reading member's or the creator's. `profiles.public_key` gets written once at signup (`app/login.tsx` → `getPublicKey()`), while the private key lives only in that device's Secure Store, and **nothing verifies the two still correspond**. A reinstall, a re-signup, or a QR key-sync that overwrote the private key all silently break every row wrapped for the old public key. If the **creator's** pair changed, those rows are unopenable by anyone and the group can only be recreated.
2. **The wrapper is not `conversations.created_by`.** `createGroupChat` wraps with whoever ran it; the client assumes that is `created_by`. The RPC behind `createGroupConversation(name, userId, recipientIds)` is hand-applied SQL, not in `utility/types/supabse.ts`, so this is unverified — confirm it sets `created_by` to that `userId`.
3. Stored bytes damaged — cheap to exclude: the `[unwrapConversationKey]` log prints `wrappedKeyLength` (must be 48) and `nonceLength` (must be 12).

### What to capture next time it reproduces
The three instrumented logs, now `JSON.stringify`'d so Metro prints values rather than `[Object]`:
- `[handleConversationPress] could not resolve conversation key` — roster, `createdBy`, `resolvedOtherPublicKey`, `myProfilePublicKey`
- `[resolveConversationKey] no candidate public key could unwrap this row` — `rowPublicKey`, `candidatesTried`
- `[unwrapConversationKey] Poly1305 tag did not verify` — fires once per candidate with `otherPartyPublicKey`, `thisDeviceDerivedPublicKey`, byte lengths

**The single decisive comparison is `thisDeviceDerivedPublicKey` vs that user's `profiles.public_key`.** If they differ, hypothesis 1 is confirmed and no client-side fallback can help.

### Candidate solutions to evaluate later
- **Identity-key guard at startup** (`app/Bootstrap.tsx`): derive the public key from the stored private key and compare against `profile.public_key`; on mismatch or absence, route to key sync instead of letting the user into chats. Turns a silent late failure into an early actionable one. Does not recover data.
- **A real re-key / re-share flow**: an existing member who still holds the conversation key re-wraps it for a member whose identity key changed. This is the only path that recovers history, and nothing like it exists yet.
- **Accept and document**: conversations predating the fix must be recreated. Cheapest, and probably fine for a test dataset.

### Instrumentation has been removed (2026-09-17)
All `debugger` statements and the three verbose `console.error` diagnostic blocks were stripped once the edge case was recorded. What remains on the failure paths is concise and logs no key material: `Unable to unwrap the conversation key for <conversationId>` in `ConversationKeyResolver.ts`, and `Unable to decrypt message` in `app/tabs/msg/[room_id].tsx`. **If this edge case is picked up again, the instrumentation has to be re-added** - the three logs and their fields are described above.

## Per-user key storage (2026-09-18) — needs on-device verification
Implemented, typechecks, never run. To verify:
- **Fresh sign-up** on a clean install: key is stored only after sign-up succeeds, Bootstrap passes the identity check, DM and group both work.
- **Existing install** whose legacy `user_encryption_key` belongs to the logged-in account: should be adopted silently on the first Bootstrap pass and everything keeps working, including conversations whose `ck_*` entries are still under the old unnamespaced name.
- **Account switch on one device** (the original bug): sign in as a second account and confirm Bootstrap reports `missing` and routes to `ScanningKeys` rather than silently using the first account's key. Then switch back and confirm the first account still works — this is the case that used to destroy the key permanently.
- **Failed sign-up** (duplicate email, network drop): confirm no key is left in Secure Store, since `generateKeyPair()` no longer persists.
- **Account deletion** from Settings: confirm both the namespaced and legacy slots are cleared.
- Watch for a **navigation loop** on `ScanningKeys` if a user backs out of it without syncing — Bootstrap's `hasNavigated` ref guards one pass per mount, but this path has not been exercised.

Open question deliberately not addressed: `verifyIdentityKey` returns `ok` when `profiles.public_key` is empty and a key is present, because there is nothing to compare against. If an account can legitimately have a null public key, that is a hole worth closing.

## Doomsday key-backup vault — Pi deployed and reachable, app not yet built (2026-09-23)
The vault service is **live on the Pi and serving through the tunnel**. Verified
end to end from outside: `curl https://sd-chat-tunnel.bid/backup/<uuid>` returns
**401**, which means the tunnel reached the service and the service refused an
unauthenticated caller — both halves working. Nothing has touched it from a
phone yet.

### Pick up here
1. **Confirm the migration is applied.** `select * from key_backups;` in the
   Supabase SQL editor — `0 rows` is right, `relation does not exist` means it
   still needs running from
   `sd-chat-vault/supabase/migrations/20260922000000_key_backups.sql`. The 401
   above does **not** prove this: the vault never calls Supabase for an
   unauthenticated request.
2. **Build the app.** `eas build --platform android --profile production`.
   `EXPO_PUBLIC_VAULT_URL` was added to `eas.json` this session (see
   progress.md) — without it the build ships the variable undefined. Use
   `production` or `development`; `preview` has no `env` block at all and gets
   none of the Supabase vars either.
3. **Device test**, in this order, with `docker compose logs -f vault-service`
   open on the Pi: back up on a device that holds a key (expect `PUT` + `204`)
   → `docker compose exec vault-service ls -l /opt/sd-chat-vault/backups/` (one
   `<user-id>.b64`, 64 bytes) → check the `key_backups` row → reinstall or use a
   second device → sign in → `Recover from backup` → open a conversation and
   confirm messages decrypt.
4. **Time the passphrase steps.** That is scrypt on Hermes, the one number that
   could not be measured off-device. ~140ms on Node; if it is more than a few
   seconds on a phone, drop `SCRYPT_PARAMS.N` to `1 << 14` in
   `utility/securedMessage/VaultBackup.ts`. Backups written at the old value
   still open — the parameters travel with each one.

The failure worth watching for at step 3 is **"This backup does not match this
account"**: the recovered key did not match `profiles.public_key`, nothing was
written, and that would point at a real bug rather than user error.

### Still open after that
- **Promote ES256, then delete `SUPABASE_JWT_SECRET` from the Pi's `.env` and
  restart.** (2026-09-24: this is STILL needed. The 2026-09-23 note saying
  the promotion had already happened was wrong; see progress.md. Until then
  `SUPABASE_JWT_SECRET` **must stay** in `.env`, or every backup and recovery
  returns 401. Order: check that `jwks-cache.json` exists, promote in the
  dashboard, wait ~1h for sessions to refresh, then remove the secret.) The verifier picks the scheme per token, so no code change. Until
  then the Pi holds a symmetric secret that can mint `service_role` tokens,
  which makes it as sensitive as the service key. `DEPLOY.md` step 9.
- **Blob durability.** The volume is the SD card and nothing replicates it. The
  blobs are client-encrypted, so syncing them anywhere leaks nothing; there is a
  one-line `tar` snapshot command at the end of `DEPLOY.md`.
- **Rate limiting.** Now in Traefik (deployed 2026-09-24; the `429` path has not been checked). A
  Cloudflare WAF rule on the hostname is still worth adding, to stop requests
  at the edge.
- **Unmeasured gap**: conversations where this user has no wrapped key of their
  own stay unreadable after vault recovery. Worth counting before deciding
  whether to widen what the blob holds.

### Decisions taken (2026-09-22/23, user)
- **KDF**: scrypt via `@noble/hashes` (pure JS, no native module). Parameters
  stored per backup as `kdf_n` / `kdf_r` / `kdf_p`.
- **Blob scope**: identity private key only.
- **UX**: `BackupKey` from ManageKeys, `RecoverKey` from ScanningKeys.
- **Rotation**: overwrite, paired with a confirm-passphrase field and an
  explicit warning when a backup already exists.
- **JWT**: dual-mode now, ES256 promoted later.
- **Deployment**: Docker Compose in `/home/<user>/clouflared/` on the Pi,
  token-managed cloudflared with ingress in the Zero Trust dashboard
  (`backup/.*` → `http://vault-service:8443`). The `systemd/` units and
  `cloudflared/config.yml` are unused. Compose project name pinned to
  `sd-chat-vault` so the volume is not named after the directory.
- **Durability**: accepted as unsolved for now.

## Supabase → Pi replication — planning (2026-09-23), nothing built
Goal not yet fixed: **cold backup** (scheduled `pg_dump` + storage sync to the
Pi), **warm standby** (logical replication into Postgres on the Pi), or
**failover** (Pi serves the app when Supabase is down). Recommended: cold backup
first. Gaps found:
- No schema in the repo: no `supabase/migrations/` for the main project. Hand-applied
  tables and RPCs (`devices`, `device_pairing_requests`, `local_pairing_codes`,
  `key_backups`, `get_conversation_between_users`, `create_conversation_with_participants`,
  `get_messages_with_reactions`, …) exist only in the live DB. Capture them with
  `supabase db pull` before anything else.
- No DB connection string or DB password anywhere (only REST URL + keys).
  Direct connection is IPv6-only; from a home network use the session pooler (5432).
  Logical replication needs the direct connection.
- No Postgres on the Pi: `docker-compose.yml` only has vault + cloudflared + jwks.
  Match Supabase's PG major version; arm64 image.
- The Supabase-specific pieces won't restore into plain Postgres: `auth` schema,
  the `anon`/`authenticated`/`service_role` roles, RLS policies that call `auth.uid()`.
  Either dump `public` only with `--no-owner --no-acl`, or pre-create stubs.
- Storage buckets (`files`, `files_profiles`, `files_group`) are not in `pg_dump`.
  Needs Supabase S3 access keys + rclone. **Files are uploaded unencrypted**
  (`utility/handleStorage.ts`), unlike messages.
- Disk: the vault volume is already on the SD card with no replication; a DB
  replica needs a USB SSD.
- Privacy: the replica holds message ciphertext (fine) but also plaintext
  metadata, emails, push tokens, files and possibly `auth.users` password hashes.
  Needs to be encrypted at rest, and deleted accounts/messages stay in old
  snapshots, so a retention period has to be set.
- No scheduler, retention, monitoring or restore test yet.

## Keyless new device creates orphan chats — FIXED IN CODE 2026-09-24, needs device testing

**Status:** fixes 1–4 below are implemented (see progress.md, 2026-09-24).
Nothing has been run on a device yet. The crash (item 5) is still unexplained.
The diagnosis is kept below for reference.

### Reproduction (user's report)
1. Sign in on a **new device** that has no private key for the account.
2. Login succeeds and lands on the chat list, **not** the recovery screen.
3. Create a chat with user X. It opens and appears to work.
4. A few seconds later the app crashes to the phone's home screen.
5. Relaunch: the recovery screen appears (correct). Recover from the vault backup.
6. Create a chat with a **different** user Y.
7. On the **original** device, same account: the chat with Y opens, the
   **chat with X does not**.

### Why step 2 happens: the guard runs too late
`app/Bootstrap.tsx` runs its checks in this order: session → profile →
**biometric flags** → `verifyIdentityKey`. The biometric flags
(`SKIP`/`TOUCH_ID`/`FACE_ID` + userId) live in AsyncStorage, so **every new
device fails that check**. Bootstrap routes to `EnableBiometric` and returns.
`EnableBiometric.tsx` (lines 33, 48, 55) then goes straight to
`/tabs/(tabs)/Chat`. The identity check is never reached. On relaunch the flags
exist, Bootstrap gets as far as the identity check, and the recovery screen
appears. That is exactly what the user saw.

### Why step 3 "works" without a key
`MessageEncryption.wrapConversationKey` (`secured.ts:239`) **returns `null`**
when there is no private key; it does not throw. The callers treat `null` as
"skip":
- `createAndDistributeConversationKey` (`Chat.tsx` ~line 219): writes no row
  for the recipient and none for itself, **then returns the fresh key anyway**.
  `handleUserPress` saves it through `setCurrentConversation` (Secure Store,
  `ck_<userId>_<hash>`) and opens the room.
- `createGroupChat` (`Chat.tsx:99`): same pattern. Every participant's row is
  skipped, and the key is saved locally only.
- Also, `getOrCreateDM` / `createGroupConversation` have **already inserted the
  conversation and its participants** before any key exists. The conversation
  row is left behind even when key minting fails.

The result is an **orphan conversation**: the only copy of its key is in the
new device's Secure Store, and there are no wrapped key rows in
`conversation_participants`. Messages sent in it are encrypted with a key that
only that device holds.

### Why step 7: the first chat fails and the second works
- The chat with X has no wrapped row for this user, so the original device has
  nothing to unwrap (`resolveConversationKey` returns `absent`), and X cannot
  read it either.
- The chat with Y was created **after** recovery, when the private key existed
  and matched `profiles.public_key`, so its rows were wrapped correctly.

**Hidden risk:** in the `absent` case, `handleUserPress` (tapping the person in
the avatar list) **mints a new key** and writes rows. If the original device or
X does that for the orphan chat, the conversation ends up with **two different
keys**. The new device keeps its local one (local cache wins), and every
message it sent before becomes unreadable for everyone else. **Don't open the
orphan chat through the avatar list before the fix below is in.**

### The crash in step 4 is still unexplained
It is not proven by the code. Leading suspect: `unwrapConversationKey` **throws**
`No private key found` (`secured.ts:301`), unlike `wrap`, which returns null.
Anything that unwraps on the chat list or in the room (opening an existing
conversation, a realtime insert, a notification) will throw. An unhandled
rejection or a render-time throw in a release build would close the app. **If
it happens again, capture `adb logcat *:E ReactNativeJS:V`** (or the iOS device
console) before changing anything. Fix 1 below should make it impossible to
reach, but it is still worth confirming.

### Fix plan (implemented 2026-09-24, except item 5)
1. **Close the gate (main fix).** In `Bootstrap.tsx`, move
   `verifyIdentityKey` **above** the biometric branch, so a keyless device goes
   to `ScanningKeys` (recovery) before anything else. Also change
   `EnableBiometric` to `router.replace('/Bootstrap')` instead of going to
   `Chat` directly, so Bootstrap stays the only way in. For extra safety, add
   the same check to `app/tabs/(tabs)/_layout.tsx`, so no route (a deep link,
   a notification tap, `router.push` from anywhere) can reach the tabs without
   a valid key.
2. **Make key minting fail closed.** `wrapConversationKey` should **throw**
   when the private key is missing, not return `null`. In
   `createAndDistributeConversationKey` and `createGroupChat`, require the
   **self** row to be written before the key is saved locally or the room is
   opened. If that fails, show an alert, don't store anything and don't
   navigate. Optionally call `verifyIdentityKey` first, so we never mint with a
   key that doesn't match the profile either.
3. **Don't leave empty conversations behind.** Either run the key check before
   `getOrCreateDM` / `createGroupConversation`, or delete the conversation when
   minting fails. The check-first option is simpler and needs no server change.
4. **Repair the existing orphan chat (self-heal backfill).** The recovered
   device **still holds the X chat's key** in Secure Store, and now has a valid
   identity key. When a conversation opens and the key is found **locally**
   but this user's participant row has no `wrapped_key`, wrap the key for
   **every participant whose row is empty** (including self) and write those
   rows. **Only fill empty rows, never overwrite existing ones**, or we recreate
   the two-key problem. That recovers the X chat for the original device and
   for X, without the user having to do anything. Run it from the recovered
   device.
5. **Crash:** reproduce once with logs attached (see above), before or after
   fix 1, to confirm the suspect.

### Checks after the fix
- New device, no key, first login: lands on the recovery screen, never on the
  chat list. Check both **Skip** and **Enable Touch/Face ID** on `EnableBiometric`.
- Force a missing key (delete the Secure Store entry): creating a DM or a group
  shows an error, **no conversation row** appears in Supabase, and nothing is
  saved locally.
- Orphan X chat: open it on the recovered device → the rows are filled in →
  it opens on the original device and on X's device, and the old messages
  decrypt.
- A chat whose rows are already filled is left untouched by the backfill.
- **Avatar-list guard:** on the original device, tapping X in the avatar list
  *before* the recovered device has repaired the chat should show "Conversation
  key not available", not open a new, second key.
- **Group creator row:** create a group, then check in Supabase that the
  creator's own `conversation_participants` row now has a `wrapped_key`. It
  used to stay empty.
- **After recovery:** a new device that recovers its key lands on Settings and
  skips `EnableBiometric` that first time. It should appear on the next launch.
  Confirm, and decide whether that is acceptable.
- **RLS assumption:** the backfill writes *other* participants' rows, and
  `hasMessages` counts with `head: true`. Group creation already writes other
  people's rows, so the first should be allowed. If either query is refused,
  the console shows `Unable to backfill…`, or the avatar-list alert appears
  for every existing chat.

## Traefik + load-balanced vault replicas — DEPLOYED, working (2026-09-24)
Live on the Pi and confirmed by the user: backups go through
`cloudflared → traefik:8000 → vault-1/vault-2`. The tunnel's Public Hostname
now points at `http://traefik:8000` (path `backup/.*`).

### Still to do
1. **Confirm which 401 fix was applied**: `grep SUPABASE_JWT_SECRET ~/clouflared/.env`
   and check which key is Current in Supabase → JWT Keys.
   - If the secret was restored, promoting ES256 is still pending (see the
     vault section above for the order).
   - If ES256 was promoted, delete the secret from `.env` (if it is still
     there) and run `docker compose up -d`.
2. **Check the parts nobody has tested yet**:
   - the rate limit (about 20 fast `curl`s from outside should return `429`)
   - a normal backup, then recover, from the app, without hitting that limit
   - a rolling restart (`up -d --no-deps vault-1`, then `vault-2`) with no
     failed requests
   - the dashboard over SSH, showing both servers up
3. **Pin the images**: `traefik:v3` → the exact version now running
   (`docker compose exec traefik traefik version`), and `cloudflared:latest`
   → its running version.
4. **Optional**: a Cloudflare WAF rate-limit rule on `sd-chat-tunnel.bid`, to
   stop abusive traffic at the edge instead of on the Pi.

### Decisions taken (defaults, not confirmed by the user)
- Tunnel only, no LAN access. Answered implicitly by going ahead; revisit if
  LAN access is wanted.
- File provider, no Docker socket. Two replicas, round-robin, health check
  every 10s, retry ×2 on connection errors only.
- The load balancer is **single-host**: it covers crashes and zero-downtime
  restarts, not a dead Pi or SD card. A second machine needs shared or
  replicated blob storage first, which is the same gap as "Blob durability"
  above.

## Maestro CI workflow — needs secrets + a first run (added 2026-09-24)
`.github/workflows/maestro-e2e.yml` hasn't run yet. Before it can:
- Add repo secrets: `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_KEY`, `EXPO_PUBLIC_SUPABASE_SERVICE_KEY`, `EXPO_PUBLIC_PAIRING_KEY_URL`, `EXPO_PUBLIC_VAULT_URL`, `MAESTRO_PASSWORD`, `GOOGLE_SERVICES_JSON_BASE64` (`base64 -i google-services.json`).
- Expect first-run failures: `maestro/ci/setup-account.yaml` reuses `delete-account.yaml`'s unproven "Skip" biometric path; Supabase may reject `@example.com` emails; the chat flows still need the seeded `"Android Simulator"` peer and `search-bar` needs a user matching "iphone" in the DB.
- Not in CI yet: gallery-based flows (would need `addMedia` + selectors that don't match a specific photo date), and iOS.

## EAS Workflows Maestro run — needs EAS env vars + a first run (added 2026-09-24)
`.eas/workflows/e2e-test-android.yml` hasn't run yet. Before it can:
- Commit `eas.json`, `app.config.js`, `.eas/` (all currently untracked).
- In the EAS **preview** environment, create: `GOOGLE_SERVICES_JSON` (type file: `eas env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --visibility secret --environment preview`), `MAESTRO_PASSWORD` (secret), and every `EXPO_PUBLIC_*` the GitHub workflow sets (SUPABASE_URL/KEY/SERVICE_KEY, PREPATH_STORAGE, SQLITE, NOTIFICATION_URL, PAIRING_KEY_URL, VAULT_URL).
- Unverified: whether the EAS `maestro` job keeps going past a failed flow. If it stops, teardown won't run and the `sdchat-eas-*` account is left in Supabase.
- Trigger is `pull_request` (every PR costs an EAS build). Run by hand with `eas workflow:run .eas/workflows/e2e-test-android.yml`.

## Forward-cancel → edit bug — fixed in code 2026-09-26, needs device check
See progress.md (2026-09-26). To verify on a new APK:
- The user's repro: Forward → one tap on a recipient selects it (shows `Forward (1)`), Cancel, then send → a **new** message appears and the original is unchanged.
- No stale bottom padding on the input bar after the Forward dialog closes (Android). If it is still there, the next suspect is `KeyboardAvoidingView behavior="padding"` + `keyboardVerticalOffset=80` on Android, where `behavior="height"` or `undefined` (with `softwareKeyboardLayoutMode: "resize"`) is usually the fix.
- Edit still works, and the new "Editing message · Cancel" row cancels it.
- Run `maestro/forward-cancel-then-send.yaml` (never run yet).

## Open: `interactive-users.yaml` probably runs in the wrong room (found 2026-09-26)
- After `forward-message.yaml` the open chat is the DM with "Testing", but `interactive-users.yaml` expects "Android Simulator" on Chat Info. Decide whether the flow should go back to the "Android Simulator" DM first, or assert "Testing" instead. The suite also needs a second seeded user named exactly "Testing".
- Update: the flow now switches to the "Android Simulator" DM itself, so this item is fixed in the YAML. Still to do: run it on a device, and confirm that `tapOn` with `childOf: { id: "user-list" }` finds the strip label.

## Decrypted message text in notifications (2026-09-27) — Android built, not tested on a device
- `npm install` (adds `expo-task-manager` ~56.0.24; `package-lock.json` not updated because Node wasn't on PATH in that session), then a new dev/EAS build — it's a native module.
- Deploy steps are the same as security item 3 above (migration `…000100` must be live before the new build ships, or saving the push token fails on the unknown column).
- On-device checks (Android, Play-services): app killed / backgrounded / foreground → decrypted text, one notification, tap opens the room; conversation with no local key, >3 KB message, image/file → "New message"; iOS and old Android builds → visible "New message", never ciphertext.
- Unverified assumption: the task payload arrives as `data.dataString` (JSON) per the expo-notifications 56 types; `readPushData` also accepts plain `data`. Check on a device.
- Later: iOS Notification Service Extension (Swift CryptoKit ChaCha20-Poly1305 + shared keychain group; conversation keys are `WHEN_UNLOCKED` so a keychain migration too).
- Consider `lockscreenVisibility: PRIVATE` on the Android `default` channel so the decrypted text only shows once unlocked.
- Group chats get no push at all: `push` uses `.single()` on the other participants (now logs a warning and returns).
- Pre-existing bug spotted: `updateTokenStatus` deactivates "other" tokens with `.neq('profile_id', user.id)`, which RLS turns into a no-op; it was probably meant to deactivate this user's other tokens.

## CI job order in `maestro-e2e.yml` (2026-10-08)
- `unit-test` has `needs: build` but doesn't use the APK. Proposed: drop it, and make `build` depend on `unit-test` so failing tests skip the APK build. Waiting on the user's decision.

## Found 2026-12-28, not fixed
- Web export fails: `expo-sqlite` needs `wasm` in Metro `assetExts` (`metro.config.js`).
- `expo-doctor`: two versions of react-native-screens (4.25.2 and 4.28.0 under expo-router), `edgeToEdgeEnabled` no longer allowed in app.json, 10 packages behind SDK 56, Hermes memory regression (fixed in SDK 57).
- Run a fresh native build after the package cleanup.

## Offline mode: left to check (2026-12-28)
- On a device with an expired login token, sign-out and account switch (unit tests only), iOS, a release build, and `offline-mode` in CI.
- Not built: sending later, saved photos/files, more than 25 messages per chat, an offline banner.

## Message box crash (2026-12-30): needs CI runs
- Search the `logcat.txt` of the next runs for `addViewAt: failed`. If it comes back, the fade-out wasn't the cause; try Reanimated 4.3.3 (needs a native build).

## CI fixes from 2026-12-30: need a CI run
- Commit `plugins/` together with `app.json` (prebuild fails without it), push, and check that `delete-chat` and `login-errors` pass.
- If no GWP-ASan crash shows up over several runs, the setup retry in `run-maestro.sh` can go.

## Archived chats (2026-12-30): not live yet
- Rollout steps are in need-action.md. Then check on a device: marked chats are gone from Chats, the archive opens one read-only and deletes one, normal chats still send.
- `documentation/` is updated. When the migration is live, remove "not applied to the live project yet" from `documentation/supabase/README.md`.
