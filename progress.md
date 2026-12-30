# Progress Log

## 2026-12-30: four failures in CI run 52745699021
- One crash. In `forward-cancel-then-send` the app died while typing (`addViewAt: failed to insert view`, index 1 of 0) in the button group of the message box. `delete-message`, `interactive-users` and `search-bar` don't launch the app, so they ran on the home screen and failed too.
- Likely cause: the fade-out (Reanimated `exiting`) on those buttons, which keeps a removed view mounted. Removed it; the new buttons still fade in. Reanimated 4.3.3 fixes a related crash; we are on 4.3.1, the version Expo SDK 56 pins.
- Not reproduced locally: 536 quick swaps on an emulator (dev build) without a crash. Not committed.

## 2026-12-30: archived chats
- 1-1 chats whose other person deleted their account leave Chats and are listed in Settings > Archived chats (`app/tabs/ArchivedChats.tsx`): read-only, or deleted for good.
- The mark is `conversations.peer_deleted_at` (migration `20261230000000`), because the deleted person's participant row is gone. `delete-account` sets it before it removes the rows; clients can't change it.
- Existing chats are marked only where the creator's account is gone. In chats the remaining person started, the server can't tell a deleted account from a deleted chat; those show as "Left the chat" in Chats.
- Tests: Jest 320/320, pgTAP 196/196. Locally, the backfill marked only the right chats, and the real `delete-account` marked 1-1 chats started by either side and no others.
- `documentation/` updated; new page `documentation/app/tabs/ArchivedChats.md`.
- Not applied to the live project, not committed.

## 2026-12-30: two failures in CI run 52628890389
- `delete-chat`: the group was renamed to "QA Group Chatimulator". The tap put the cursor in the middle of the old name and `eraseText` only deletes to its left. `rename-group-chat.yaml` now taps the right edge of the field.
- `login-errors`: the app crashed at launch (GWP-ASan walking the Hermes stack, SIGSEGV). It can also happen on real Android 14+ phones. New config plugin `plugins/withGwpAsanOff.js` sets `android:gwpAsanMode="never"`; checked in the generated manifest only.
- Not committed.

## 2026-12-30: six more flows in CI
- Added to `run-maestro.sh`: `delete-chat` (it also runs `create-group-chat` and `rename-group-chat`), `sign-out`, `remembered-account`, and `login-errors` after the account is deleted, because it wipes the app.
- `teardown-account.yaml` restarts the app first and signs in if needed. Before, it ran inside the last chat and tapped the keyboard's Settings button, so the CI account was never deleted.
- `sign-out` and `remembered-account` wait up to 50 s for the first screen, like the other CI flows.

## 2026-12-29: second test inbox for CI
- `run-maestro.sh` and `maestro/scripts/create-inbox.js` try mail.tm first and use testmail.app when it is down or has no domains. `confirm-email.js` and `reset-code.js` read both.
- The workflow removes the testmail.app key from the results before upload, because the repo is public.
- New test `maestro/scripts/__tests__/inbox.test.js` (6 tests).
- First CI run with it (52613972771): testmail.app was picked and its key was removed from the results. Account setup then failed because Android's "Pixel Launcher isn't responding" popup covered the login screen. `run-maestro.sh` now hides those popups (not committed).

## 2026-12-29: Settings rows, theme options, forgot password
- Settings and Security & Backup: each card is now one button (`components/SettingsRow.tsx`); Open / Edit / Change / Manage buttons are gone. Screen readers get name, value and a hint. Delete Account, Switch Account and Sign Out are unchanged.
- Settings: the photo card is split 1/3 photo, 2/3 display name (tap to edit); the separate Display Name row is gone.
- Dark Mode: the switch is replaced by a sheet with Default (follows the phone), Light and Dark. Nothing saved now means Default; it used to mean Light. `SessionProvider` has `themeMode` / `setThemeMode`; `isDarkMode` is still what the screens read.
- Forgot password (`app/ForgotPassword.tsx`, `utility/auth/passwordReset.ts`): email, then a typed code and a new password. No link, and its own Supabase client, so the code alone signs nobody in. Reached from the login form and from a saved account's password box. All sessions are signed out afterwards; keys on the device are not touched.
- Change password already existed. Typed passwords are now cleared when its dialog closes.
- Tests: new `settings`, `forgotPassword`, `passwordReset`, `ThemeMode` suites (24 tests). Maestro: new `forgot-password.yaml` and `forgot-password-form.yaml`; `toggle-darkmode` rewritten; `change-password` changes to another password and back, because Supabase refuses the current one. Removed `send-emojies.yaml` from the EAS list (the file doesn't exist).
- `passwordReset.ts` was also run against a real local auth server (GoTrue 2.197.0) with our email template: all checks passed.
- Mobile security research added to `security-scan.md`.
- `documentation/` and `README.md` updated; new page `documentation/app/ForgotPassword.md`.
- Regression: 3 rounds. Jest 307/307 each time. Device (Android 17 emulator, dev build): toggle-darkmode, security-backup, change-password-mismatch, forgot-password-form, sign-out and the password half of remembered-account passed 3/3. search-bar failed 3/3 on its last step only because the test account is itself called "Testing", which that step looks for; CI uses another account.
- Key recovery screen (`ScanningKeys.tsx`, signed in but no key on the device): new "Sign in to a different account" button that opens the login screen, so it is no longer a dead end. Buttons on that screen are now all full width and the same height, text is larger, and dividers separate the options. New `scanningKeys` test suite.
- Not committed.

## 2026-12-28: chat reading order and grouped media buttons
- Screen readers now read a chat from the top message on screen down to the newest, then photo, emojis, file, message box. Before, they went from the newest up (L7). While a screen reader is on, `[room_id].tsx` uses a normal list instead of the inverted one, stays at the newest message itself, and hides messages that are not on screen. Without one, the list is unchanged.
- Input bar: photo, emojis and file are one group on the left. With text in the box they fold into a `<` button ("Access media") that brings them back; typing folds them again. Send is always shown: grey until there is text.
- The media buttons slide and fade when they fold (200 ms, Reanimated; instant with the phone's reduced motion setting). `package.json`: Jest now compiles react-native-reanimated and react-native-worklets. Render counts unchanged (4 / 4 / 14).
- Header: the arrow button is gone. Tapping the chat's name opens Chat Info (was "Edit Chat Room"), which lists its images and files. It keeps the test id `edit-chat-room-button`, so the Maestro flows still match; the two that check the page title are updated (not run).
- `documentation/`: chat room, Chat Info, accessibility audit (L7 fixed), testing, performance and utility pages updated.
- New: `useScreenReaderOn` in `utility/overlayAccessibility.ts`, test `components/__tests__/chatRoomReading.test.tsx`.
- Checked on the Android emulator with TalkBack on, swiping through a chat longer than the screen. Not checked on iOS. Not committed.

## 2026-12-28: the rest of the accessibility audit
- Every open finding (H2-H10, M1-M8, L1-L8) is fixed in code, except L7 (needs a phone) and the 30 s QR time in M3 (security decision). Details: `documentation/accessibility/accessibility-audit.md`.
- New: `utility/announce.ts`, `components/StatusText.tsx`, `components/RecipientOption.tsx`, `utility/overlayAccessibility.ts` (hides the screen behind dialogs), `utility/securedMessage/chatPreview.ts` (decrypted chat list previews and the last message's time).
- Also fixed on the way: login and Complete Profile could not scroll with the largest text; opening one reaction opened all of them on that message; chat search matched ciphertext.
- `getConversations` also selects `nonce`, `wrapped_key`, `key_nonce` and `signature`.
- Checked: Jest 279/279, no new type errors, both platforms live by navigation only (nothing sent, saved or deleted). Not checked with a real screen reader. Edited Maestro flows not run. Committed in b356b89.
- `documentation/`: screens, utility, testing and performance pages updated to match. Also corrected older drift in the Settings and Enter Pairing Code pages.

## 2026-12-28: accessibility audit (VoiceOver + TalkBack) and critical fixes
- Report: `documentation/accessibility/accessibility-audit.md` (3 critical, 10 high, 8 medium, 8 low, with fixes and a device test).
- Fixed: Chats and each message were one element on iOS (`Chat.tsx`, `[room_id].tsx`: the outer `Pressable` is no longer accessible); messages got names and a "Message options" action (`EncryptedAttachment.tsx`, `MessageAction.tsx` too); every field was called "Input Field" and swallowed by its wrapper, and show/hide password was hidden (`components/ui/input/index.tsx`).
- Maestro flows that matched "Input Field" updated. New `components/__tests__/inputAccessibility.test.tsx`.
- Checked: accessibility tree on the iOS simulator and Android emulator, `search-bar.yaml` on iOS, Jest 272/272, no new type errors. Not checked with a real screen reader. Committed in b356b89.

## 2026-12-28: Send button stays visible while the input is active
- `[room_id].tsx`: tapping the message box (or opening the emojis) now shows a grey, disabled Send button; it turns blue once there is text. Before, nothing was there until you typed. Not checked on a device. Not committed.

## 2026-12-28: emoji search and a test for the reaction panel
- Input bar: while writing, the emoji and file buttons move to a row below the message box, so they stay reachable once there is text.
- `components/EmojiPicker.tsx`: search box above the emojis; one line of results while its keyboard is open, a grid otherwise. `utility/emojiSearch.ts` searches 1,805 emojis in `constants/emojis.json` (97 KB, generated; no new package).
- Maestro `close-reaction-panel.yaml`, added to `run-maestro.sh`. It fails without the fix. Unit test `emojiSearch.test.ts`.
- Jest 266/266, room render counts unchanged (4 / 14). Checked on device B in light and dark mode; not on iOS. Not committed.

## 2026-12-28: reaction panel closes on any tap outside it
- `[room_id].tsx`: empty space in the list and the input bar now close it too; before, only message rows did. Scrolling a long chat keeps it open. Checked on device B; not on iOS. Not committed.

## 2026-12-28: instant chats and read-only offline mode
- `utility/localstorage/snapshot.ts`: new `cache` table with `readCache` / `writeCache`, one database per account. Messages are saved as Supabase sends them (still encrypted). The old `snapshots` table is now only the list of chat ids.
- Chat screen: starts with the last 25 saved messages, then swaps in the server copy; edits, deletes and reactions are saved too. A sent message shows as soon as the server accepts it.
- Chat list: shows the saved list first, reloads on focus, foreground and reconnect, and keeps the list when offline. `saveRecentChats.ts` saves the 10 most recent chats in the background.
- `SessionProvider.tsx`: opens with the saved account and only signs out when the server rejects the login. Before, an offline start went to Complete Profile or Login.
- Time from opening a chat to its messages (dev build, device B): 0.41-0.67 s before, about 0.1 s after.
- Tests: `snapshot.test.ts`, `saveRecentChats.test.ts`, `OfflineStart.test.tsx`, and Maestro `offline-mode.yaml` (also added to `run-maestro.sh`).
- `documentation/`: updated for offline mode, the new input bar, startup, list refresh, the new tests and the measurements. Also removed outdated parts (old input bar, `ScrollView`, the root redirect, `useUser()`).
- Not committed.

## 2026-12-28: emoji button and unused packages
- `[room_id].tsx`: emoji button beside the file button in the input bar (32 common emojis). Checked on device B in light mode; not in dark mode or on iOS.
- Removed 12 unused packages from `package.json` (184 installed packages; no other version changed): @react-navigation/native, @rneui/themed, @stablelib/random, @supabase/auth-js, @gorhom/bottom-sheet, expo-network, tailwind-variants, @types/jest, @types/qrcode, react-test-renderer, webdriverio, baseline-browser-mapping. Deleted the unused `components/ui/bottomsheet`.
- Keep even though our code never imports them: react-aria, react-stately, @react-aria/utils, dom-helpers (gluestack core loads them without declaring them), expo-system-ui (automatic dark mode on Android).
- Jest 249/249, Android and iOS bundles build. No native rebuild done. Not committed.

## 2026-12-27: chat screen redesign and performance pass
- `[room_id].tsx`: soft light background (#F4F6FB, light mode only), white incoming bubbles, short chats start at the top, Instagram-style input bar (photo button, growing text box, emoji and file buttons that become Send while typing; the emoji button opens a panel of 32 common emojis). `KeyboardSpace` removes the gap Android left after the keyboard closed. `MessageAction.tsx`: new reaction panel. Maestro: three flows no longer expect Send on an empty box.
- `EncryptedAttachment.tsx`: a chat reload no longer downloads and decrypts every attachment again (caused by the SUBSCRIBED reload added earlier today). Not checked on a chat with photos.
- Checked on the emulator in both themes; send, edit and delete flows pass. Not checked on iOS.
- Performance: Reassure render counts unchanged by the redesign (room 4 / 14 renders); room first paint 20 ms, chat list 92 ms (50 chats). Bundle 9,497,748 bytes (was 9,492,531). Not committed.

## 2026-12-27: Edit and Delete hidden on other people's messages
- `[room_id].tsx` passes `onEdit` and `onDelete` only for your own messages; `MessageAction` hides the buttons without them. Checked on an emulator. Not committed.

## 2026-12-27: Maestro flows checked and fixed; app freeze after a token refresh fixed
- **App freeze (`SessionProvider.tsx`)**: the `onAuthStateChange` listener awaited `fetchProfile`. On a token refresh (about hourly) Supabase holds its auth lock until the listener returns, and the query needs that lock, so every later request hung until restart. The listener no longer awaits. New `utility/session/__tests__/TokenRefreshDeadlock.test.tsx` uses the real client (stuck before the fix). Found because Save hung in `rename-group-chat`.
- **Edit Chat Room**: with the keyboard open, the first tap on Save only closed it. Added `keyboardShouldPersistTaps="handled"`.
- **Flows**: new `subflows/send-message.yaml` waits for the input to clear before looking for the message (the old check matched the input itself), used by send, edit, delete, forward and forward-cancel. `forward-message` scrolls the users bar to find "Testing". `create-group-chat` starts at (1); `rename-group-chat` checks the screen closed first; `search-bar` no longer matches its own text; `sign-out`, `change-password`, `login` updated to the current screens.
- **CI script**: random password per run (sign-up refuses the `MAESTRO_PASSWORD` secret as breached), clear error when mail.tm has no domains, one retry of setup-account. Not run in CI.
- Passed on the emulators (dev build): send-messages, send-reaction, edit-message, forward-message, forward-cancel-then-send, delete-message, interactive-users, search-bar, toggle-darkmode, security-backup, change-password-mismatch, delete-chat (includes create and rename group). Jest 249/249. Not committed.

## 2026-12-27: serious smoke-test bugs fixed
- `[room_id].tsx`: reloads on every realtime (re)subscribe and when the app becomes active; DELETE listener has no filter (deleted rows only carry the id); subscribes to `reactions`. Needs `messages` and `reactions` in the realtime publication: enabled by hand in the live dashboard, no migration yet.
- `app/index.tsx` renders Bootstrap instead of redirecting to it: the redirect could fire before the router was ready and leave a blank screen.
- Checked on two emulators: live reaction and delete, a message missed in the background, a message and a delete missed offline (~17 s to catch up), Back + reopen 5 times on each device (was stuck 2 of 3 on Android 17). Jest 248/248. Not committed.

## 2026-12-27: two-device smoke test
- Accounts "iPhone 18 Duo" and "Testing " through adb. Working: live messages both ways, live edit, forward, group create and live rename, image and file delivery, offline send error keeps the draft, live updates resume after reconnect, EnableBiometric Skip fix (Back leaves the app). Bugs are in in-progress.md. Smoke group and messages removed afterwards.

## 2026-12-27: users bar limited to 15
- Chats loads at most 15 people for the users bar (`USERS_BAR_LIMIT`); a search now queries the server by display name (also max 15), so people outside the first 15 can still be found. `getAllProfiles({ search, limit })`; Forward and Create Group still load everyone. Search checked on the Android emulator; the 15 cap was not seen in action (about 11 users visible there). Jest 248/248. Not committed.

## 2026-12-27: Back from chat no longer returns to key recovery
- `replace` left ScanningKeys (the 3 options) under the chats. New `finishKeyRecovery()` in `IdentityKeyGuard.ts` clears the stack first; used by RecoverKey and by every exit of ScanningKeys' "Scan completed" dialog. `FinishKeyRecovery.test.tsx` runs the real router (fails with the old `replace`); Jest now transforms `standard-navigation` for it. `EnableBiometric` Skip had the same bug: `push` is now `replace`. Not checked on a device. Not committed.

## 2026-12-27: login error dialog not shown twice
- `app/login.tsx`: the dialog opened from an effect on `message`, so the same error twice in a row showed nothing and Login looked dead. `setMessage` now opens the dialog itself. Reproduced and confirmed on the Android emulator (3 identical failures, 3 dialogs). Jest 246/246. `maestro/login-errors.yaml` has a repeat-failure step (not run). Not committed.

## 2026-12-24: architecture diagram
- Added `documentation/architecture/architecture.png` (and the editable `architecture.svg`): app, Supabase and the Raspberry Pi vault, with essential and non-essential data in each. Not committed.

## 2026-12-24: humanizer skill
- Installed `blader/humanizer` 5.0.2 (MIT) as a project skill in `.claude/skills/humanizer/` with `npx skills add blader/humanizer -s humanizer -a claude-code -p --copy`; recorded in `skills-lock.json` (the CLI also upgraded that file from lock version 1 to 2 and rehashed the other entries). Not committed.

## 2026-12-18: status review, #163, Strix emails, OWASP skill and review
- State: PQC hybrid (#184) and perf #150-#153 (#185-#188) are merged to `main`, as are the older security branches (SEC-22/23/31, attachment encryption, key pinning, HKDF). 29 GitHub issues open.
- #163: done (source and Gradle-merged manifest both have `allowBackup="false"`); GitHub issue still open.
- Strix emails come from the `strix-security` GitHub App, not the repo; the user has to uninstall it at github.com/settings/installations.
- New project skill `.claude/skills/owasp-top-10-review/` (SKILL.md, references/categories.md, references/probes.md, scripts/local-accounts.sh): OWASP Top 10:2025 review by Claude without Strix, local Supabase only.
- Ran it: all `20261205*` migrations applied locally (`supabase migration up --local`), buckets created locally, functions served locally. Results in security-scan.md (2026-12-18): #33 Medium (any account can list/download all storage objects), #34-#36 Low, #37-#38 Info; #25 confirmed. pgTAP 186/186, Jest 246/246. Nothing fixed or committed. security-scan.md is tracked and the repo is public.
- #33 fixed in code on branch `security/33-storage-read-members` (not committed): migration `20261218000000_storage_read_members.sql` (storage reads: uploader, profile pictures, or conversation members) and 11 read checks in `storage_rls.test.sql` (6 fail on the old policy). Applied locally; pgTAP 195/195; Storage API replay confirms the exploit is closed and app paths still work.

## 2026-12-04: #153 chat list search (branch `perf/153-chat-search-renders`, not pushed)
- `Chat.tsx`: `SearchBar` component owns the input text and passes it up after 150 ms (Cancel clears at once); filtered users/rooms are `useMemo`s instead of effect + state (also dropped the now-redundant `setFilteredChatRooms` in delete). Row memo skipped: the debounce already keeps rows from rendering per key.
- ChatListScreen perf test waits for the filter to apply, so the deferred render is measured. Reassure vs main (same scenario): typing 1332.5 ms/16 renders -> 207.9 ms/9.3. Jest 246/246. Not checked on a device; the Flashlight `search-typing` flow will see results 150 ms later.

## 2026-12-04: #152 virtualized message list (branch `perf/152-virtualized-message-list`, not pushed)
- `[room_id].tsx`: inverted `FlatList` instead of `ScrollView` + `map` (auto-scroll effect removed; inverted starts at the newest), per-message plaintext cache (id + nonce, cleared on key change), composer moved into a `Composer` component that owns the draft (edit loads text via `editing` state; `handleSend(text)` returns success).
- Reassure vs main: 30 msgs 31.9 -> 15.4 ms; 200 msgs 161 -> 14.8 ms; typing 10 chars 275.5 ms/24 renders -> 33.8 ms/14. Jest 246/246. Not checked on a device (scroll position on new messages, keyboard, long-press menu inside the list).

## 2026-12-04: #151 emoji-mart-native out of the bundle (branch `perf/151-emoji-picker-out-of-bundle`, not pushed)
- Removed the composer's emoji picker and 😀 button (keyboard emoji instead), the package, its type file, its perf-test mock, the `emojiPickerButton` locator and the `send-emojies` Maestro flow (Maestro can't type emoji on Android; emoji are plain text now, covered by `send-messages`). Bundle 10,040,288 -> 9,492,531 bytes. Jest 246/246. Needs a new APK for Maestro.

## 2026-12-04: #150 lucide per-icon imports (branch `perf/150-lucide-icon-imports`, not pushed)
- 5 files import icons from `lucide-react-native/dist/esm/icons/<name>`; `types/lucide-icons.d.ts` types those paths. Android Hermes bundle 11,985,334 -> 10,040,288 bytes (-16%), recorded in performance.md. Jest 246/246. Not checked on a device.

## 2026-12-04 (later): perf test fix
- `perf/render/RoomScreen.perf-test.tsx` crashed on `realtimeAPI.subscribeToConversationRow` (the `@/utility/messages` mock lacked `realtimeAPI`). Added it, and mocked `resolveSenderKeys` so the signature check stops warning about missing identity keys. The 30-message scenario passes; the other two were not re-run.

## 2026-12-04: Post-quantum hybrid (#32), following documentation/pqc-remediation.md (code + tests, nothing applied, deployed or shipped)
- Branch `security/pqc-hybrid`, 4 commits plus docs. `@noble/post-quantum` 0.7.1 added (ML-KEM-1024, ML-DSA-87); `react-native-get-random-values` imported first in `app/_layout.tsx`; Jest transforms `@noble`. Removed unused `aes-js`, `crypto-js`, `expo-random`.
- A: `PqKeys.ts` derives both PQ pairs from the identity secret (HKDF); cached per user in `secured.ts`.
- B: `profiles.kem_public_key` / `pq_signing_public_key`, published by `publishOwnPublicKeys` from the tabs layout. Peer PQ keys pinned by SHA-256 (SecureStore 2 KB limit).
- C: `wrapConversationKeyV2` / `unwrapConversationKeyV2`; `conversation_participants.kem_ciphertext` / `wrap_version`; `wrapConversationKeyFor` writes v2 when the recipient has a KEM key and refuses to fall back once one is pinned; resolver reads by version. Chat.tsx group/DM creation wraps everything before storing. Messages needed no change (their `wrapped_key` is symmetric).
- D: hybrid local QR (KEM key with the code, KEM ciphertext via new `local-code-kem` on the code row) and remote pairing (KEM key in the commitment and 6-digit check). App refuses X25519-only pairing. `device-pairing` updated, not deployed or type-checked (no Deno).
- E: `messages.pq_signature`; both signatures must verify for a sender with a pinned PQ key (messages after the pin). Push previews stay Ed25519-only.
- Not done: conversation-key rotation (no key epochs exist), see in-progress.md.
- Tests: Jest 246/246 (39 new). pgTAP 186/186 across 10 files on the local stack (new `pq_columns.test.sql`, 29; it caught a CHECK that let `(2, null)` through, now fixed). Local DB: applied the 11 pending migrations with `supabase migration up --local`.
- Bench (Node): ML-KEM adds ~1.5-3 ms per wrap/seal; ML-DSA verify ~4 ms, sign ~10 ms. Hermes not measured.
- Docs: utility/supabase/testing READMEs, performance.md, security-scan.md (#32), pqc-remediation.md (implementation notes).

## 2026-11-27: Dark mode on every screen and panel
- The Create Group Chat panel stayed white in dark mode. Scanned every screen and component in `app/`, `components/` and `utility/` for light-only colours and added `dark:` classes (the convention the newer screens use; NativeWind follows the mode set by `GluestackUIProvider`).
- Fixed: CreateGroupChat and ForwardMessage panels (card, preview, selected and unselected rows, hint text), LoadingModal, Chat (logged-out screen, header and user-list borders, search input, row borders, online-dot ring), chat room (key-error, loading and logged-out screens, image/file buttons, message input and its text), ChatRoomEditing (avatar box, placeholder), and the card borders in CryptoBench, EnterPairingCode, PairingCode and ManageKeys.
- Left as is: grey hint text (`text-gray-400/500`, readable in both modes), blue buttons, theme-token classes, MessageAction (already has dark styles), and the white box behind the key QR in ManageKeys (a QR code needs a light background to scan).
- Jest 207/207. Not checked on a device yet.

## 2026-11-27: Security status check
- Live (read-only): all migrations through `20261126000200` are applied; `device-pairing` v11, `push` v38 and `delete-account` v5 are deployed after their last code changes. Updated the "Current status" table in security-scan.md: no server-side deploy is pending. Device checks, two dashboard settings (#14, #21) and #28 remain.

## 2026-11-26 (later): SEC-23 / #180 remote pairing check value (code + tests, not applied or deployed)
- Branch `security/sec-23-remote-pairing-check` (uncommitted). Re-reviewed the remote flow: the server could swap the new device's key and confirm with its own code. Fixed with a commit-then-reveal 6-digit check value the user types on the old device.
- New `RemotePairingCheck.ts`; `RemoteDevicePairing.ts` gets `challenge`, `reveal`, `deny`, and `approve(…, typedCheck, …)` (no more `confirm`). `device-pairing`: new `challenge`/`reveal`/`deny`, `approve` bound to request + challenging device, `confirm` removed.
- Migration `20261126000200_remote_pairing_check.sql` (new columns/states, revoke client grants on both pairing tables).
- Tests: Jest 207/207 (9 new), pgTAP 157/157 (10 new), end-to-end against the locally served function 27/27.

## 2026-11-26 (later): Remote pairing items reopened
- Reopened on GitHub: #84, #85 (Todo), story #82 and epic #71 (In Progress), since no remote pairing screen exists. Pulled into backlog.json (S4.3.2, S4.3.3 → todo). #86 stays closed; #180 covers SEC-23. #163 kept done locally.

## 2026-11-26 (later): SEC-31 / #181 fixed in code (not applied)
- Branch `security/sec-31-conversation-columns`. Migration `20261126000100_conversations_update_columns.sql`: `authenticated` keeps SELECT and gets UPDATE on `name` and `avatar_url` only; `anon` loses all access.
- New pgTAP `supabase/tests/conversations_update.test.sql` (16 checks). Local: 147/147 pass across 8 files; with the old grants, 10 of the 16 fail.
- security-scan.md: #31 entry and a "Current status" table at the top with the latest state of all 31 findings.

## 2026-11-26 (later): Backlog tasks for SEC-31 and SEC-23
- #181 (S7.1.11, under story #106): members can only update a conversation's `name` and `avatar_url` (column-level UPDATE grant + pgTAP).
- #180 (S4.3.5, under story #82): confirmation step in remote pairing, parked until the remote pairing screens exist.
- Found: nothing in `app/` or `components/` uses `RemoteDevicePairing`, but #84, #85 (the two remote pairing screens) and #86 (SEC-23 review) are Done on GitHub, and story #82 and epic #71 are closed.
- #163 still differs (done locally, Todo on GitHub).

## 2026-11-26 (later): Backlog pulled from GitHub
- #162 (remembered accounts device test) and #176 (group name live update) → done.
- #163 kept `done` locally: it is still Todo on GitHub, so a pull would undo the local edit.

## 2026-11-26: #121 removed unused `biometricSecurity.ts`
- Deleted `utility/biometricsSecurity/biometricSecurity.ts` (and the now-empty folder). Nothing imported it or `checkBiometricAvailability`; `utility/auth/biometricCheck` replaced it.
- `tsc`: none of the existing errors mention biometrics, so the deletion adds none.

## 2026-11-26: #176 group renames show live (code done, migration not applied)
- New migration `20261126000000_conversations_realtime.sql`: adds `public.conversations` to `supabase_realtime` if it isn't there yet. Only members get events, because the existing members-only SELECT policy applies.
- `utility/messages.ts`: `subscribeToConversations` takes an optional `onConversationUpdated` (UPDATE on `conversations`). New `subscribeToConversationRow(id)` for the open room.
- Chat list (`Chat.tsx`) updates the row's name/avatar. Room header (`[room_id].tsx`) keeps the title in state and replaces it on a group rename (a DM keeps the peer's name).
- tsc clean for changed files, Jest 198/198. Not applied live, not tested on two devices.

## 2026-11-26: #177 centre "Select Avatar" in chat settings
- `ChatRoomEditing.tsx`: placeholder circle is now 100x100 (same as the picked image, no layout jump), `px-2`, text `text-center text-gray-700` (readable on the grey circle in dark mode too). Backlog task S2.5 marked done. Not checked on a device yet.

## 2026-11-26 (later): Two bug tasks added (group name live update, avatar text)
- #176 (S2.1.5, under story #27): group name changes need a refresh. Cause: nothing subscribes to `conversations`; the room listens to `messages` only and the chat list to `conversation_participants` only, and no migration adds `conversations` to `supabase_realtime`.
- #177 (S2.5.6, under story #47): "Select Avatar" in `ChatRoomEditing.tsx` (~line 209) wraps to two left-aligned lines; needs `text-center`.
- New `--only KEY,KEY` in the sync script: pushes just those tasks and leaves parents and other issues alone.
- Not changed: #163 is done locally but Todo on GitHub. Stories #27 and #47 are closed on GitHub while they now have an open task.

## 2026-11-26: Security open-items review (read-only)
- Checked `security-scan.md`, `backlog.json`, `in-progress.md` and the code against each other. Still open in code: #24 (no scrypt bounds in `VaultBackup.ts:290` on `main`; the fix sits unmerged on `backup/sec-24-18-14`), #25 native half (`android/.../AndroidManifest.xml` still `allowBackup="true"`, needs prebuild), #28 (vault container hardening, build-tool `npm audit`), #23 (re-check when remote pairing UI exists).
- Written but not live: #12, #13 (`fcm_token`), #8c, #22 migrations/deploys; #21 dashboard "Secure password change". Device/Maestro checks outstanding for #5, #7, #8a/b, #21, #25, #26.
- Later: SEC-24 merged (PR #175, `backup/sec-24-18-14`). Android project regenerated, manifest now `allowBackup="false"` (#25 native half). Docs and backlog updated.

## 2026-11-26: Backlog pulled from GitHub again
- `--pull`: 19 tasks todo → done (#40, #46, #50, #60, #61, #65, #76, #77, #81, #84, #85, #86, #91, #92, #104, #114, #165, #172, #173). No task went backwards. A second pull finds 0 changes.
- Backlog now 102 done, 25 todo out of 127 tasks. Open work: live Supabase steps for S1.3/S1.4, device and Maestro runs for S1.5/S7.2/S7.3, CI first runs (S8.2/S8.3), chat unit tests, and all of S9.2 performance fixes.
- Stories and epics whose tasks are now all done are still open on GitHub until the next push.

## 2026-11-25: Backlog pulled back from GitHub
- New `--pull` mode in `documentation/backlog/sync_github_project.py`: reads each task issue's open/closed state, board Status, title and description into `backlog.json`, records issues the state file missed, and lists backlog-labelled issues that aren't in the JSON. `--pull --dry-run` previews without writing.
- Pulled: #37 (forward-cancel device check), #69 (SEC-22) and #70 (SEC-8c) → done. #173 was missing from the committed `.github-sync.json` and is now recorded. A second pull finds 0 changes, so JSON and GitHub match.
- Push now fills in a missing board item id (left by `--pull`) instead of failing.

## 2026-11-24: Settings screen, Security & Backup group
- `app/tabs/(tabs)/Settings.tsx`: Key Management, Biometric Authentication and App PIN replaced by one "Security & Backup" row whose Open button pushes the new screen `app/tabs/managekeys/SecurityBackup.tsx` (registered in `app/tabs/_layout.tsx`, title "Security & Backup"). That screen holds the three options with their old buttons and testIDs; the app PIN state moved there. (A first version used an expandable card; replaced at the user's request.)
- New locator `settingsScreen.securityBackupButton` (`security-backup-button`).
- Maestro: `subflows/open-manage-keys.yaml` taps `security-backup-button` first; `toggle-darkmode.yaml` asserts "Security & Backup" in place of "Key Management".
- Maestro review of all flows: only `subflows/open-manage-keys.yaml` (used by backup-key and the three pairing-code flows) and `toggle-darkmode.yaml` touched the moved items; both updated. Their "back on Settings" checks still hold, because PairingCode, EnterPairingCode and BackupKey `router.replace` to Settings. Cancelling ManageKeys' identity check now goes back to Security & Backup (no flow does that).
- New flow `maestro/security-backup.yaml` (three options visible, Manage Biometrics → Enable Biometric → back → back to Settings; Android `back`), added to CI after `toggle-darkmode` in `.github/scripts/run-maestro.sh` and to `documentation/testing/README.md`. `maestro check-syntax` OK. Not run: Maestro could list the iOS simulator (app showed the new Settings) but every run failed with "Device became unreachable during deviceInfo". tsc: only TS2820 on the new route until `.expo/types` regenerates (`npx expo start`).

## 2026-11-24: Bug fix, group chat sender names vanish on live updates
- Symptom: in a group, the sender name showed on loaded messages but not on new ones (or vanished later); refreshing fixed it.
- Cause (`app/tabs/msg/[room_id].tsx`, realtime handlers): INSERT used `refreshMessage`, which nests the name at `profiles.displayname`, while the UI reads `m.displayname` (flat, only from `get_messages_with_reactions`). UPDATE replaced the message with the bare `payload.new` row, dropping `displayname`, `files` and `reactions`, and it fires on every `read_by` change.
- Fix: INSERT maps `profiles.displayname` to `displayname` and skips a message already in the list; UPDATE merges `{ ...msg, ...updatedMsg }`. tsc shows no errors in the file.

## 2026-11-24: Bug fix, chat list empty after SEC-22
- Symptom: the Chat tab list showed no conversations, though opening a user directly still showed the messages.
- Cause: migration `20261124000100_participants_wrapped_by.sql` added `conversation_participants.wrapped_by -> profiles(id)`, a second FK to `profiles`. PostgREST then rejects the embed `conversation_participants(profiles(...))` with PGRST201 (ambiguous relationship). `fetchChatRooms` ignores the error, so the list was empty. Reproduced against the live REST API.
- Fix (`utility/messages.ts`): the three embeds now name the FK, `profiles!conversation_participants_user_id_fkey(...)`: `getConversations` (chat list), `getCurrentConversation` (room / key resolver's DM peer lookup), and the realtime new-conversation fetch. The response key is still `profiles`.
- Rule for later: any new column that references `profiles` needs every `profiles(...)` embed from that table to name its FK.

## 2026-11-24: Question on how the app PIN is built
- Answered only, no code changed. The app PIN is the app's own code (`utility/auth/AppPin.ts` + `ConfirmIdentityProvider.tsx`), not the OS passcode. It is built on device and library parts: SecureStore (Keychain/Keystore), expo-crypto random salt, @noble/hashes PBKDF2.
- SEC-8c (GitHub #70) implemented, code + unit tests:
  - New `MessageSigning.ts`: Ed25519 key derived by HKDF from the identity key; signs id, conversation, sender, type and the encrypted fields; `SIGNATURES_REQUIRED_AFTER` cutoff, null for now (decision c).
  - New `SenderSigningKeys.ts`: publishes `profiles.signing_public_key` at the tabs gate; reads and pins peer keys on first use (new signing pins in `PeerKeyPins`).
  - Signed on send, edit, forward (as the forwarder) and image/file upload. The chat shows "⚠ Couldn't verify who sent this" on a bad signature; a changed key gets the SEC-7 dialog.
  - Notifications check signatures (decision: yes) with no network call; the `push` function now sends `signature`, `created_at` and `signing_public_key`.
  - Migration `20261124000000_message_signatures.sql` (columns idempotent, format checks, RPC returns `signature`).
  - 160/160 Jest. Crypto bench has sign/verify rows (Jest: about 36 ms to sign, 72 ms to check).
- `supabase db push` failed: "Remote migration versions not found in local migrations directory". The remote has `20261123000000_mask_usernames` (only on branch `backup/sec-24-18-14`, same SQL as live) and `20261123000100_pin_search_path` (on `origin/main` via PR #167; local `main` is 2 commits behind). Gave the user the commands to restore both before pushing.
- The signatures migration now keeps `search_path = ''` on the recreated `get_messages_with_reactions`; otherwise it would have undone #14 for that function. Checked live, read-only: both columns are nullable text, and the 2 existing `signing_public_key` values pass the new format check.
- Docs updated: `documentation/testing/README.md`, `testing/performance.md`, `app/tabs/msg/room_id.md`, `utility/README.md`, `supabase/README.md`. New tests no longer mock the whole `react-native` module (README rule). `backlog.json` is not on `main` (only on `backup/sec-24-18-14`), so SEC-8c's status there isn't updated.
- Branch `security/sec-8c` was pushed by mistake (one commit with everything, made from the old local `main` without #14). Deleted locally and on GitHub; PR #168 closed. The code is back as uncommitted changes on `main`, now at `origin/main` (with #14). 174/174 Jest. `supabase migration list` now matches except `20261124000000`, which is local only, as expected.
- SEC-22 (GitHub #69) implemented:
  - Migration `20261124000100_participants_wrapped_by.sql`: `wrapped_by` column; a trigger sets it to `auth.uid()` when the wrapped key is written, and clients have no grant on it; existing rows filled from `other_party_pub_key` (29/34 live).
  - Resolver checks the row's recorded key against `wrapped_by`, and the caller's hint key against the caller's peer; falls back to the old `created_by` logic.
  - 5 Jest tests + pgTAP `wrapped_by.test.sql`. 179/179 Jest; 6/6 pgTAP on the local database (local migrations applied with `migration up --local --include-all`).

## 2026-11-23 (later): Backlog updated for remembered accounts, SEC-25, SEC-26
- New story S1.5 "Switch between accounts saved on this phone" under the Accounts & Authentication epic: #154, tasks #155–#162 (6 done, 2 to do: Maestro run, device test).
- S7.3 (#122): SEC-25 (#123) and SEC-26 (#124) closed as Done. New open tasks: #163 regenerate the Android project (`android/app/src/main/AndroidManifest.xml` still has `allowBackup="true"`, only `app.json` was changed), #164 device test.

## 2026-11-23: #25, #26 and remembered accounts on the login screen
- `SecureSessionStorage` (sealed session, key in SecureStore) is the Supabase client's storage. The old plaintext session moves over automatically. `allowBackup: false`.
- The token refresh now follows the app's foreground/background state, and a rejected refresh token is a clean sign-out (the fix for the error at the bottom of the screen).
- Per-account message cache (#26).
- Login screen: remembered-account cards (4 per page, swipe), each with a ⋯ menu to remove it. A tap goes through biometric → PIN → password, then signs in without a password. An expired card gets a password box with the email filled in. The form shows only after "Sign in to another account" / "Create account".
- Sign Out is local only and keeps the card. Settings has Switch Account. Push tokens follow the active account.
- 130/130 Jest. New Maestro `remembered-account.yaml` and `show-login-form.yaml`, not run.

## 2026-11-23: GitHub Project backlog (epics, user stories, tasks)
- New `documentation/backlog/backlog.json`: 9 epics, 27 user stories, 113 tasks, each task marked done/in_progress/todo against the current code and docs (68 done, 45 todo). Story and epic status come from their tasks. Security refs are written `SEC-N` (= `#N` in security-scan.md) so GitHub doesn't link them to the wrong issues.
- New `documentation/backlog/sync_github_project.py`: creates labels (`epic`, `user-story`, `task`, `area:*`), the "SD Chat Roadmap" user project linked to the repo, and issues nested as sub-issues (epic > story > task). Done items are closed and set to Done. Safe to re-run: `.github-sync.json` records what was created, and a re-run updates bodies, state and Status.
- The three `security/*` branches were confirmed merged into `main`.
- **Synced** to https://github.com/users/phuocnguyen2201/projects/1: issues #5–#153 (9 epics, 27 stories, 113 tasks), no duplicates. Board: 72 Done, 30 In Progress, 47 Todo. Sub-issue links checked.
- The first run stopped at #17: the project auto-added the issue, so `item-add` failed with "already exists". The script now reuses an existing issue with the same title and an existing project item, and the re-run finished.

## 2026-11-23: Security #21, confirm it's you before sensitive actions
- New `utility/auth/` (AppPin, biometricCheck, verifyAccountPassword, ConfirmIdentityProvider, mounted in `app/_layout.tsx`). The fallback is a 4 or 6 digit app PIN.
- Gated: opening Manage Keys, the pairing code, the vault backup, account deletion (Settings + ScanningKeys). Change Password now asks for the current password, and its false "updated" message on failure is fixed. Settings has a new App PIN row.
- `secure_password_change = true` in config.toml. 28 new Jest tests, 106/106 pass. Maestro flows updated, not run.
- Manage Keys: the PIN wall is now inside `ManageKeys.tsx` and shows on every open (`fresh`, no grace window). Settings goes there directly. `BiometricAuthentication.tsx` and its route are removed, and Maestro `open-manage-keys` is updated.
- Biometrics are tried only if the user turned on Touch ID / Face ID. Any failure (including cancel) shows the PIN wall with a note. The device passcode is no longer the fallback. 31 auth tests pass.
- All alert dialogs now use the PIN dialog's spacing: set once in `components/ui/alert-dialog` (rounded-2xl, p-6, 12px between title, body and buttons, 8px between buttons). Per-screen `mt-3 mb-4` / `mt-4` overrides removed, and the footer buttons are all `sm`. Not checked on a device yet.

## 2026-11-23: Security status check
- Checked live migrations and functions (read-only). #9, #11 and #30 are live. #12/#13 migrations are not applied, and `delete-account` v3 predates the 10-26 change. Recorded in security-scan.md.

## 2026-11-02 (later): Perf checks wired into the E2E pipeline
- `maestro-e2e.yml` now runs `build` → `unit-test` + new `perf` → `e2e`. `perf` runs the crypto bench (new `BENCH_MARKDOWN` output), Reassure against the previous commit (baseline step allowed to fail), and APK/JS bundle size from the built APK. Everything goes to the job summary and the `perf-results` artifact.
- `e2e` installs Flashlight. `run-maestro.sh` runs `cold-start` and `search-typing` (3 iterations each) after account setup and before the flows, writing to `maestro-results/flashlight/`. A failure is a warning, and the step is skipped when flashlight isn't on PATH. `run.sh` takes `REPORTS_DIR`. `search-typing.yaml` now clears the search box at the end.
- Report only, as the user chose: only a crash blocks e2e.
- Checks: `bash -n` on both scripts, `maestro check-syntax`, YAML parse (job graph confirmed), bundle-size parsing tested on a fake APK, bench markdown output tested. **Not run on GitHub.** The installer's bin path `~/.flashlight/bin` was confirmed from the install script. Not verified: Flashlight on the swiftshader emulator.

## 2026-11-02: App performance testing toolset
- Picked one tool per layer, app only. Backend load testing and DB profiling were dropped because the project is on the Supabase free tier. Everything is documented in `documentation/testing/performance.md`, which `documentation/testing/README.md` links to.
- **Crypto timing:** `utility/securedMessage/bench/cryptoBench.ts` holds the cases and a timing runner (warm-up, then mean/p95/ops). `npm run bench:crypto` runs them in Node. The dev-only `app/tabs/managekeys/CryptoBench.tsx` screen runs them on a phone; it is shown in dev builds or with `EXPO_PUBLIC_PERF_BENCH=1`, and Manage Keys has a button for it. The bench uses a throwaway key and cleans it up. tinybench was dropped because it is ESM-only. Node baseline: X25519 about 20 ms per wrap/unwrap/seal, 10 MB attachment about 200 ms each way, vault scrypt about 150 ms.
- **Render regressions:** added `reassure` 1.6.1, `@testing-library/react-native` 14.1.0 and `test-renderer`. `perf/render/RoomScreen.perf-test.tsx` (3 scenarios) and `ChatListScreen.perf-test.tsx` (2 scenarios) pass; run them with `npm run perf:render[:baseline]`. Added gluestack, @legendapp and lucide to Jest's `transformIgnorePatterns`. Findings: chat list search takes about 250 ms of render per keystroke with 2 renders per key; the room re-renders twice per keystroke and decrypts every message in render; the message list has no virtualization. `.github/workflows/perf-render.yml` reports on PRs but never blocks them (same-commit noise reaches ~15%). Not run on GitHub yet.
- **Runtime:** `perf/flashlight/run.sh` + 4 Maestro flows (`cold-start`, `scroll-chat`, `search-typing`, `send-image`). Syntax checked with `maestro check-syntax`. **Not run:** the Flashlight CLI isn't installed (its installer is `curl | bash`, left for the user).
- **Bundle:** added `expo-atlas` ~0.4.3 (SDK 56's CLI asks for ^0.4.0; 0.5 breaks `expo export`). Android Hermes bundle is 11.7 MB. The biggest causes: lucide barrel import (all 1,598 icons, 3.1 MB of source), emoji-mart-native (0.9 MB, a devDependency yet still bundled), and css-tree/mdn-data via react-native-svg.
- Checks: `npx jest` 73/73 still pass. tsc shows one new error, the typed route `/tabs/managekeys/CryptoBench`, which clears once `expo start` regenerates `.expo/types`. CryptoBench has not been run on a device.

## 2026-10-27: Legacy identity key migration check
- Question: is the old single slot `user_encryption_key` migrated to `user_encryption_key_<userId>`? **Yes.** `verifyIdentityKey` adopts it, and it runs from `Bootstrap.tsx` on every sign-in.
- Hardening in `verifyIdentityKey` (`secured.ts`):
  - The legacy key is no longer adopted when `profiles.public_key` is empty. Before, it copied whichever account last wrote the slot.
  - After a successful adoption the legacy slot is deleted, so the secret is not kept in two places.
- New `__tests__/LegacyIdentityKeyMigration.test.ts` (5 cases). `npx jest utility/securedMessage`: 7/7 suites pass. tsc: 55 errors, all already there before this change; none in touched files. Not run on a device (old build → upgrade).

## 2026-10-26: Security #11 and #30 (RPC caller identity)
- Listed the remaining security items. The user had already applied every migration up to `20261023000000` by hand, so #10 storage is live.
- Wrote `20261026000000_rpc_caller_identity.sql`. `create_conversation_with_participants` uses `auth.uid()` instead of `p_user_id`. `mark_messages_as_read` is now SECURITY DEFINER, members only, and records the caller. `create_dm_conversation` refuses a null caller. All three get `search_path = ''` and lose anon/PUBLIC EXECUTE. Signatures are unchanged, so there are no app changes.
- Wrote `supabase/tests/rpc_auth.test.sql` (15 checks). `supabase test db`: 91/91 pass, including `storage_rls` (first run). Without the migration, 11 of the 15 fail, as expected.
- Not applied live.
- **#20:** `updateTokenStatus` now deactivates this user's other tokens (`.eq`), redone by hand instead of popping `stash@{0}`.
- **#13 `fcm_token`:** unused (push uses `push_notification_tokens`). Deleted the never-imported `components/Push.tsx`, the `fcm_token` type field and constant. `20261026000100_drop_profiles_fcm_token.sql` drops the column. Added a `hasnt_column` check to `rls_enabled.test.sql`.
- **#12 decision (user): keep the creator's id.** `20261026000200_conversations_created_by_no_fk.sql` drops the `created_by` FK. `delete-account` no longer returns 409 or clears `created_by`, and it still deletes conversations nobody is left in. Added 3 checks to `rpc_auth.test.sql`. All DB tests: 95/95 pass. Without the migration, the delete fails on the FK, as expected. Deno not installed, so the function isn't type-checked.
- **Bug fix:** `[room_id].tsx:440` called an unimported `resolveConversationKey` (attachment forward to an uncached chat would throw), now `resolveConversationKeyInteractive`. tsc: 55 errors, all already there before this change.
- **Pass 4 (#20–#28)** rebuilt into security-scan.md from the progress.md summary, with each item re-checked in the code.

## 2026-10-25: QR key-sharing review (question only, no code changed)
- Traced the local QR key-sync flow (PairingCode / EnterPairingCode / ManageKeys / ScanningKeys, `DevicePairing`, `LocalKeyTransfer`, `KeySyncPayload`, `device-pairing` local-code-* actions). Confirmed the QR holds only a `pair_data` payload: X25519 ECDH + HKDF-SHA512 + ChaCha20-Poly1305, sealed to the new device's one-time key; plaintext legacy QRs are refused.
- Noted: the 4-digit code hash + HMAC key proof can be brute-forced by whoever controls the server, so the "Pairing check" comparison is the only defense against a server-side key swap.

## 2026-10-23: Security #10 storage half
- Listed open security items from security-scan.md.
- Read the live storage policies and object paths (read-only). Wrote `20261023000000_storage_ownership_rls.sql`: SELECT open to signed-in users; INSERT only into your own avatar folder or a conversation you're in; UPDATE/DELETE only objects you own (`owner_id`).
- Wrote `supabase/tests/storage_rls.test.sql` (20 checks). Not run: Docker isn't running. Not applied live.
- **Key recovery landing:** a device with no key (or the wrong one) now lands on ScanningKeys in recovery mode (pairing code, recover from backup, delete account) instead of EnterPairingCode. Changed `routeToKeyRecovery()` and its alert text. EnterPairingCode's recovery exit is now "Back to other options". `recover-key-from-backup.yaml` updated. tsc clean, 72/72 key unit tests pass. Not run on a device or with Maestro yet.
- **Encrypted file name fix:** `EncryptedAttachment` showed the uuid storage name until decryption, and saved/shared the decrypted file as `att-<message id>` with no extension. It now shows "Loading…" until the real name is known, writes the file as `cache/att-<message id>/<real name>` (name sanitised), and passes the mime type to the share sheet. tsc clean; not tested on device.
- **Android save to device:** the Android share sheet has no "save locally" option. Tapping an encrypted file on Android now asks Save to device / Share. Save opens the system folder picker (`Directory.pickDirectoryAsync`, SAF, no storage permission) and writes the decrypted file there under its real name. iOS keeps the share sheet (it has Save to Files). tsc clean; not tested on device.
- **RecoverKey show/hide:** eye toggle on the recovery passphrase field, same `InputSlot` + `EyeIcon`/`EyeOffIcon` pattern as login.tsx. Hidden by default. tsc clean.
- **Existing-backup notice:** ManageKeys' "Back up my key" now checks `hasVaultBackup` first. If a backup exists it shows "You already have a backup" with OK (stay on ManageKeys) or "Replace backup" (opens BackupKey). `backup-key.yaml` taps Replace when the dialog appears. tsc clean; not tested on device.
- **EnterPairingCode back button:** ScanningKeys now opens EnterPairingCode with `router.push` (was `replace`), so the header shows a back arrow to the options, like RecoverKey. "Back to other options" now goes back (falls back to `replace` when there is no history). tsc clean; not tested on device.

## 2026-10-12: RLS integration tests (pgTAP + GitHub Actions), ownership migration
- **Brainstorm:** listed unit-test ideas for the chat code: crypto round trips, the key cache, the API layer with a mocked supabase, and logic to extract from the screens. Not implemented yet.
- **Baseline schema:** the tables were made in the dashboard, so no migration created them and nothing could build a local database (`relation "public.messages" does not exist`). Added `20260925000000_baseline_schema.sql` from a read-only `db dump --linked --schema public` (checked for secrets: none). It leaves out the `push_notification` trigger, which `20260927…` creates. In `20261009…participants_rls.sql`, added `drop policy if exists` for its 3 policies so it can be re-run. All 8 migrations now build a fresh local database.
- The CLI had to go from 2.54.11 to 2.120.0: the old storage image crashed on `db pull` (`Migration drop-bucketid-objname-index not found`).
- **Tests:** `supabase/tests/ownership_rls.test.sql` (55 checks, 8 tables, users A/B/outsider O) and `rls_enabled.test.sql`. Before the fix, **14 failed**: files* wide open, message impersonation, and reactions readable and addable by outsiders. **After `20261012000000_ownership_rls.sql`: 56/56 pass.** Mutation check: a temporary `using (true)` on `messages` makes the outsider check fail, as it should.
- **CI:** `.github/workflows/rls-tests.yml` runs `supabase db start` and `supabase test db` (CLI 2.120.0) on PRs and pushes that change `supabase/**`. It needs no secrets. Not run on GitHub yet.
- **Found:** `mark_messages_as_read` isn't SECURITY DEFINER, so read receipts are probably blocked (security-scan.md #30).
- **Not applied live.** The #20 push-token fix from this session is in `stash@{0}` (the user stashed before pulling), not in the working tree.

## 2026-10-03: Security audit pass 4 (review only, no code changed)
- Audited `main` @ `cb824e5` by hand. No strix skill was available, and nothing was run against live Supabase or the vault. Results are in `security-scan.md`, recreated because the old one, never committed, was gone from disk.
- Confirmed still open in code: **#12** (`delete-account` deletes whole conversations for every member, and it's live) and **#9** (the client writes other users' `conversation_participants` rows, so the RLS can't simply be tightened).
- New: **#20** `updateTokenStatus` uses `.neq('profile_id', user.id)` and deactivates *other users'* push tokens. **#21** No re-authentication for password change (`secure_password_change=false`), key export, vault overwrite or account deletion, and the biometric screen's Back button skips straight to ManageKeys. **#22** Group key pinning checks `created_by` instead of the member who wrapped the row. **#23–#28** are low/info: the remote pairing gate, unbounded vault KDF params, the session in AsyncStorage with `allowBackup=true`, an un-namespaced snapshot DB, a private-key byte log in `secured.ts:340`, npm audit (24 high, build tooling only), and vault container hardening.
- `npm audit`: vault-service is clean.

## 2026-09-29 — Security #5, #7, #8a, #8b: three branches, code + unit tests only

Fixed the three remaining findings from the 2026-09-26 manual white-box review, each on its own local branch off `main` (not pushed, not merged): `security/attachment-encryption`, `security/peer-key-pinning`, `security/key-import-and-hkdf`. Design was worked out with the user first (plan mode), including two explicit trade-off calls: attachment content gets fully encrypted rather than just hiding the filename (the storage bucket RLS was confirmed live to let any authenticated user read any object, so a filename-only fix wouldn't have closed the finding), and the HKDF fix ships as "write new, read both" in one commit rather than a two-phase rollout.

**`security/attachment-encryption` (#5):** images/files were uploaded to Supabase Storage as raw plaintext bytes, and the original filename went into `messages.content` unencrypted. New `MessageEncryption.encryptAttachment`/`decryptAttachment` in `secured.ts` seal the raw bytes with a random per-file key (ChaCha20-Poly1305, mirroring the existing message-envelope pattern); `handleStorage.ts` uploads only ciphertext under an opaque uuid path, and the filename/mime/size/per-file-key travel inside an encrypted descriptor stored in the message's existing `content`/`nonce`/`wrapped_key`/`key_nonce` columns (no schema change). New `components/EncryptedAttachment.tsx` decrypts the descriptor then the blob to a private local temp file for display (images) or share (files, via the new `expo-sharing` dependency - a native module, needs a dev-client rebuild before this branch can be tested). Legacy attachments (no `nonce`) fall back to the old direct-URL path. Forwarding decrypts the descriptor with the source room's key and re-seals it for the target room, reusing the same uploaded ciphertext. `ChatRoomEditing.tsx`'s Images & Files gallery updated too. 4 new tests in `AttachmentEncryption.test.ts`.

**`security/peer-key-pinning` (#7):** `profiles.public_key` / a participant row's `other_party_pub_key` was trusted unconditionally on every wrap/unwrap. New `PeerKeyPins.ts` does trust-on-first-use, namespaced per local user like the identity-key storage. `ConversationKeyResolver.resolveConversationKey` now checks a successful unwrap's key against the peer's pin before caching/persisting it, returning a new `peer_key_changed` status instead of silently trusting a changed key (a self-wrapped row is exempt); when the caller doesn't supply a peer id, it's looked up from the conversation itself (creator for a group, other participant for a DM) rather than failing closed outright. New `resolveConversationKeyInteractive` blocks with a confirmation dialog before trusting a changed key. `Chat.tsx` (DM/group creation, conversation open) and `[room_id].tsx` (key load, forward) switched to it, and the unauthenticated `public_key` notification route param is no longer fed in as a trust input. `backfillMissingWrappedKeys` applies the same check in the background (skip + log, no UI there). 9 new tests in `PeerKeyPins.test.ts`.

**`security/key-import-and-hkdf` (#8a, #8b; #8c deferred):**
- 8a: `ScanningKeys.tsx` wrote a scanned QR's private key straight to SecureStore with no check against the account's advertised public key - `MessageEncryption.verifyIdentityKey` already did exactly this check elsewhere but was never called here. New `ScannedKeyVerification.verifyScannedIdentityKey` (deliberately UI-free, so it's unit-testable without rendering the screen) runs the check before anything is written, mirroring `VaultBackup.recoverIdentityKey`'s existing mismatch handling. 5 new tests.
- 8b: `hkdfSha512` was hand-rolled (plain SHA-512 for "extract", a single plain hash for "expand" - no HMAC, no salt, no chaining). Replaced with `@noble/hashes`' RFC-5869 HKDF (already a dependency). "Write new, read both": `wrapConversationKey`/`ecdhSeal` always use the correct derivation now; `unwrapConversationKey`/`ecdhOpen` try it first and fall back to the old derivation (kept as `legacyKdfSha512`) on failure - safe because Poly1305 gives an unambiguous pass/fail, so every already-wrapped key in the database keeps opening with no migration. 8 new tests in `Hkdf.test.ts` (new-vs-legacy derivation, round trips on both paths, wrong key still throws).
- 8c (no per-sender authentication within a conversation - one shared symmetric key, so an AEAD tag proves "some group member sent this," not which one) is deferred: it needs a per-user signing keypair whose distribution/pinning depends on #7, new message columns, and re-signing on forward - a much bigger change than this Low-severity finding's other parts warranted alone. Documented as a known limitation in `ConversationKeyManagement.ts`'s docstring rather than silently dropped.

**Also fixed, on all three branches (test infra, not a security finding):** the project's Jest config couldn't run any crypto unit test at all, including the pre-existing `LocalKeyTransfer.test.ts` - `@stablelib/chacha20poly1305` and `expo-modules-core` ship ESM/TS sources outside jest-expo's default `transformIgnorePatterns`, and `jest-expo` now needs `@react-native/jest-preset` as an explicit peer dependency it wasn't declaring. Added both fixes to `package.json`/`package-lock.json` on each branch. `npx jest utility/securedMessage --watchAll=false` now runs cleanly (16/19/23 tests passing per branch, 62 total). `tsc --noEmit` shows no new errors on any of the three branches (pre-existing gluestack-ui/`components/` noise unchanged).

**Not done:** none of the three branches has been merged, pushed, or run against the live Supabase project or a device. `security-scan.md` and `need-action.md` updated with what shipped and the manual steps left (dev-client rebuild, live/on-device verification per branch). See in-progress.md.

## 2026-09-28 (session 2) — Sealed key-sharing QR (security #4)

- **Status update first:** the user did every manual step. Checked live and updated security-scan.md: #1, #3, #6, #15, #16, #17 resolved. **#12 is now live in production** (`delete-account` was deployed without the fix). #9, #10, #11, #13, #14 are still open.
- **#4 fixed in code** while keeping the single-QR steps the user sees (old: code → new: enter code → old: QR → new: scan):
  - New device (`EnterPairingCode`): creates a one-time X25519 key (`DevicePairing.startPairing`, memory only) and sends its public half + `keyProof` = HMAC-SHA256("sd-chat-pairing-proof-v1|userId|code", pub) with the code.
  - Server (`device-pairing`): `local-code-verify` requires both (400 "Update SD Chat" otherwise) and stores them on a match; `local-code-status` returns them once verified. New columns in migration `20260928000100_local_pairing_ephemeral_key.sql`. **Not applied or deployed.**
  - Old device: `PairingCode` keeps the code in memory (`LocalKeyTransfer.setIssuedCode`). `ManageKeys` checks the proof, seals with `DevicePairing.sealForPeer`, and shows the `pair_data` QR (ECL L, 2,900-character cap, so roughly 20 conversations, else it points to the vault backup) plus a 4-hex **pairing check**.
  - `ScanningKeys` accepts only sealed QRs, refuses legacy plaintext ("update the other device"), asks for the code first if there's no one-time key, shows the pairing check, and wipes the key on unmount.
  - Recovery guard (`IdentityKeyGuard`) now lands on `EnterPairingCode?recovery=1`; before this it skipped code entry, so the old device waited forever. Its "No other device?" button leads to the backup and delete exits.
  - `EnterPairingCode`: `keyboardShouldPersistTaps="handled"`, so the first Verify tap submits instead of only closing the number pad.
- New `utility/securedMessage/LocalKeyTransfer.ts` (proof, pairing check, issued code, legacy detector) and `DevicePairing.publicKey()`.
- **Tests:** 10 jest tests in `utility/securedMessage/__tests__/LocalKeyTransfer.test.ts`, all passing. The project's `jest-expo` preset is broken (missing `@react-native/jest-preset`), so run: `npx jest utility/securedMessage/__tests__ --watchAll=false --config '{"rootDir":".","testEnvironment":"node","transform":{"\\.[jt]sx?$":"babel-jest"},"transformIgnorePatterns":["node_modules/(?!(@noble|@stablelib)/)"],"moduleNameMapper":{"^@/(.*)$":"<rootDir>/$1"}}'`. `tsc`: no new errors.
- **iOS simulator (Maestro MCP, iPhone 16 Pro Max, Metro):**
  - Registered a fresh account through the email-confirmation subflow. That's the first end-to-end run of that path with the new template: register, confirm, profile made by the trigger, Chat.
  - Share Keys → code → Receive Keys → Verify → scanner showing "Pairing check: 99A6".
  - The old device's sealing needs the new server, so it isn't device-tested yet.
- **Maestro fixes found on iOS:**
  - The gluestack `Input` hides the TextInput's testID and placeholder, so auth-form flows now tap `"Input Field|Enter your …"` below the field label.
  - `hideKeyboard` fails on iOS, so there's a new `subflows/dismiss-keyboard.yaml` (Return on iOS).
  - `login-errors` relaunches between cases.
  - `pairing-code-verify` asserts the pairing check. `recover-key-from-backup` follows the new recovery path.
  - Still Android-only: `open-manage-keys` / `show-pairing-code` (the "Settings" tab text and `back`).
- Docs: ManageKeys/ScanningKeys/EnterPairingCode/PairingCode .md, app, utility and supabase READMEs, security-scan.md (#4 → fixed in code), need-action.md.
- Test account left in the DB: one `sdchat-e2e-*@uberip.com` user registered by the simulator run.

## 2026-09-28 — Email confirmation through a browser page (no deep link)

- Plan: `~/.claude/plans/i-enable-email-authentication-quiet-quokka.md`. The confirmation link opens a static page (`confirm-page/`) instead of deep-linking into the app. The user then logs in.
- **Found and fixed (code):** with "Confirm email" ON, sign-up was broken. `signUp` returns no session, so the app's `profiles` insert failed RLS. The new trigger `on_auth_user_created` (`supabase/migrations/20260928000000_profiles_on_signup.sql`) creates the profile from a validated `public_key` in the sign-up metadata. It handles the `UNIQUE(username)` collision (`john@a` / `john@b`), which would otherwise fail sign-up and leak that the name exists. Tested against the live schema in a rolled-back transaction. **Not applied.**
- `authAPI.signUp`: sends `options.data.public_key`, no client insert. Returns `isNewUser` (false for Supabase's obfuscated existing-email user) and `hasSession`. New `authAPI.resendConfirmation`.
- `app/login.tsx`:
  - Sign-up checks email format and the live password policy (8+, lower/upper/digit/symbol).
  - Same message whether or not the email exists, and no private key is stored for a fake user.
  - "Resend confirmation email" button (`resend-button`) with a 60 s cooldown.
  - An `email_not_confirmed` login gets a clear message plus resend.
- `confirm-page/`: `index.html`, `confirm.js`, `style.css`, `config.js` (URL + publishable key), vendored `supabase-2.89.0.js`, `_headers`.
  - Behaviour: token stripped on load, verify only on a tap, session revoked afterwards, strict CSP, `no-referrer`.
  - Tested: headless Chrome showed no CSP errors and no auto-verify; the verify endpoint rejects a bogus token.
- `supabase/config.toml`: confirmations on, 60 s resend, min 8 chars + character classes, `site_url` placeholder, confirmation template `supabase/templates/confirmation.html`.
- Maestro (per the `maestro-mobile-testing` skill):
  - New `scripts/create-inbox.js` and `scripts/confirm-email.js` (GraalJS): a mail.tm inbox, then the same verify-and-revoke steps as the page.
  - New subflows `register-and-confirm.yaml` and `new-inbox-register-and-confirm.yaml`, using testID selectors.
  - Rewired the `create-account-*`, `delete-account` and `ci/setup-account` flows.
  - New `signup-unconfirmed.yaml`. `login-errors.yaml` gained the sign-up validation cases.
  - CI: `run-maestro.sh` makes a mail.tm inbox for the run (example.com would bounce off your SMTP), and the workflow passes URL and key to the e2e job.
  - **Verified live** through the Maestro chromium device: two real probe sign-ups got confirmed, and the second left 0 sessions. No emulator was running, so the app flows themselves haven't been run yet.
- **Security (pass 3 in security-scan.md):** new **#15 Critical**. The local `.env` gives the app client an `sb_secret_` key, so local builds bypass RLS. Changing `.env` was blocked in-session; the user has to do it. #16–#19 also recorded.
- Manual steps: `need-action.md`. `tsc`: no new errors (the 8 pre-existing ones in `components/`).

## 2026-09-27 — Local pairing code enforced on the server (security #6)

- `device-pairing` `actionCreate` now requires a `verified`, unexpired `local_pairing_codes` row with `verified_by_device_id` = the requesting device, and deletes it in the same statement (one code opens one request; a concurrent create finds nothing). Otherwise 403 "Enter the pairing code from your other device first". No schema change (the status check has no "consumed" value, hence delete).
- `cleanupExpiredLocalCodes` now also sweeps expired `verified` rows.
- No app behaviour change today: nothing in the UI calls `create` yet (remote pairing isn't wired), and the local QR flow doesn't go through the server, so its gate stays client-side until #4.
- Added `need-action.md`: the manual steps (install, secrets, deploys, device tests) in order.
- Not deployed.

## 2026-09-27 — Push function locked down (security #3) and decrypted notification text on Android

- `supabase/functions/push/index.ts` rewritten: requires `x-webhook-secret` (constant-time compare, fails closed when `PUSH_WEBHOOK_SECRET` is unset); only `record.id` is taken from the body, and sender, conversation and content are re-read from `messages`; returns `{ ok: true }` only, generic errors. `config.toml`: `verify_jwt = false` for `push` (the secret is the gate; the anon JWT would pass `verify_jwt`).
- Migration `20260927000000_push_webhook_secret.sql`: new `private` schema, `private.notify_push()` (security definer, secret from Vault, `net.http_post` with just the message id), replaces the dashboard `push_notification` webhook.
- Notifications used to show the ciphertext. Now: tokens with the new `preview_capable` flag (migration `20260927000100_push_tokens_preview_capable.sql`) get a data-only push carrying the ciphertext; new `utility/push-notification/MessageNotification.ts` defines a background task (imported in `app/_layout.tsx`) that decrypts with the local conversation key and posts a local notification, falling back to "New message". Everyone else (iOS, older Android builds) gets a visible "<sender>: New message".
- `setNotificationHandler` (Bootstrap + push-Notification.ts) hides the data-only push itself. Token rows now store the real `platform` and `preview_capable`, also on the existing-token path.
- Added `expo-task-manager` to `package.json` by hand (no Node on PATH, so no `npm install` / lockfile update). `tsc` (via bun): no new errors except the missing `expo-task-manager` module; edge function shows the usual Deno-types noise.
- Nothing deployed or applied; no device test. Steps in in-progress.md.

## 2026-09-26 — Security re-scan (pass 2) with live Supabase checks, no code or DB changes

- Re-ran the Strix `find-security-vulnerabilities-in-code` method by hand. Strix itself couldn't run: Docker was down and no LLM key was set. With the Supabase MCP connected, inspected the live project `kblseanmnntpxqzgmsho` read-only: RLS, RPCs and grants, storage policies, FKs, Edge Functions, advisors.
- `security-scan.md`: added a **Status** column to every finding, and a pass 2 section with new findings #9–#14.
- Result: #2 **resolved** (the `messages_delete_own` policy is live). #1 partly fixed (key not rotated, `delete-account` not deployed, so account deletion is currently broken in the app). #3–#8 still open.
- New: **#9 Critical**: `conversation_participants` is fully open (`true` for all verbs), and `backfillMissingWrappedKeys` wraps the conversation key for anyone who inserts themselves, so any user can read any chat. #10 High: storage and `files*` are open to all users. #11 High: `create_conversation_with_participants` trusts `p_user_id` and anon can call it. #12 Medium: `delete-account` wipes whole conversations for every member. #13 metadata exposure (`fcm_token`, reactions). #14 advisor items.

## 2026-09-26 — `google-services.json` back in `.gitignore`; EAS variable confirmed

- `google-services.json` had been dropped from `.gitignore` (before this session), leaving it untracked and one `git add .` away from being committed. Put it back.
- Confirmed with `eas env:list --format long`: `GOOGLE_SERVICES_JSON` is a project-scoped, secret, **file**-type variable in development, preview and production, so EAS builds get it through `app.config.js` without the file being uploaded. CI writes it from `GOOGLE_SERVICES_JSON_BASE64`.
- If the file ever changes, the EAS variable (and the GitHub secret) have to be updated by hand: `eas env:update --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json --environment production --environment preview --environment development`.

## 2026-09-26 — Removed the service-role key from the app (security findings #1 and #2)

- New Edge Function `supabase/functions/delete-account/` (registered in `supabase/config.toml`, `verify_jwt = true`). It takes the user id from the caller's JWT, never from the body, and does the service-role part of account deletion that used to run in the app: conversations and their participant rows, `files_profiles`, the auth user, the profile.
- `authAPI.deleteAccount()` now calls that function, then signs out locally. `deleteAccountAndLocalData` is unchanged.
- `messageAPI.deleteMessage()` now uses the user's session with `.select('id')` and returns an error when nothing was deleted. Ownership is enforced by the new RLS policy in `supabase/migrations/20260926000000_messages_delete_own.sql` (not applied yet). `app/tabs/msg/[room_id].tsx` used to check `!result`, which was never true, and removed the message from the list even on failure; it now checks `result.error` and only removes it on success.
- Removed `supabaseAdmin` from `utility/connection.ts`, and `EXPO_PUBLIC_SUPABASE_SERVICE_KEY` from `.env`, both `eas.json` profiles and `.github/workflows/maestro-e2e.yml`. `eas.json` stays un-ignored: EAS needs it, and it now only holds values that are in the bundle anyway.
- Found that the key's only git commit (`ee561d1`) was never pushed; it is held by the local tag `stale-dark-mode-ee561d1`.
- Not done (needs the user): deploy the function, apply the migration, rotate the key, delete the GitHub/EAS secrets. Tracked in in-progress.md.
- `tsc`: no new errors. The 8 remaining app errors are pre-existing in `components/`; the Edge Functions show the usual Deno-types noise under the app's tsconfig. The new function wasn't type-checked with Deno (not installed); `supabase functions deploy` will check it.

## 2026-09-26 — Manual white-box security review (following `find-security-vulnerabilities-in-code`), no code changed

- Read the Strix skills in `.agents/skills/` (`application-security-testing`, `find-security-vulnerabilities-in-code`) and did the review by hand along the same method: map trust boundaries, trace data flow, rank by what is actually reachable. Nothing was exploited live, and no code or config was changed.
- Reviewed: `sd-chat-vault/` (vault service + `key_backups` migration), both edge functions, `supabase/config.toml`, `utility/connection.ts`, `utility/messages.ts`, `utility/handleStorage.ts`, `utility/securedMessage/*`, `ManageKeys` / `ScanningKeys`, `eas.json`, the CI workflow.
- Findings (ranked) are in `security-scan.md`; the open items are also tracked in in-progress.md under "Security review findings (2026-09-26)".
- Not covered: RLS policies and RPCs for `profiles`, `conversations`, `conversation_participants`, `messages`, `files*`, `reactions` and the storage buckets, because they aren't in the repo. Also not covered: the gluestack UI components and the dependency tree (no SCA run).

## 2026-09-26 — EAS build: missing `google-services.json`

- Cause: `google-services.json` is in `.gitignore`, so EAS doesn't upload it with the project and the Android build can't find `android.googleServicesFile`.
- Added `app.config.js` (extends `app.json`): `android.googleServicesFile` = `process.env.GOOGLE_SERVICES_JSON ?? './google-services.json'`. Locally it still uses the repo-root file; on EAS it uses the file env var. Checked with `npx expo config`.
- A project-scoped EAS env var `GOOGLE_SERVICES_JSON` already exists (`eas env:create` said it's already there). Still need to confirm it's a **file**-type var and that it's assigned to the environment the build profile uses (see in-progress.md).

## 2026-09-17 — Launch video (`/brag`), no app code touched

- Built a 23.8s vertical (1080x1920) launch video for SD Chat with the `brag` plugin + Hyperframes. Output lives in `brag-output/` (untracked; `composition/node_modules` is covered by the existing `node_modules/` ignore).
  - `brag-output/brag.mp4` — 4.4 MB, 30fps, h264 + aac, poster baked as frame 0
  - `brag-output/brag.jpg` — poster (the t=6.9s ciphertext beat)
  - `brag-output/brag-plan.md`, `composition-brief.md`, `share-copy.txt`, `composition/` (the Hyperframes project)
- Story: type + send a real message → cut to the ciphertext the Supabase row actually stores → the crypto stack (ChaCha20-Poly1305 / per-conversation keys / private key in Secure Store behind Face ID) → the device-pairing flow (`Share Keys` → 4-digit code + 30s TTL → `Receive Keys` → `Verify` → QR scan → paired) → logo. All on-screen copy is real app copy; colours are the real palette (`#2563EB` sent bubble — one step darker than the app's `bg-blue-500` so the render passes the WCAG AA gate — `#E5E7EB` received, lime `#CAF020` sampled from `assets/images/icon.png`), and the mono face is the project's own `SpaceMono-Regular.ttf`.
- `npx hyperframes check` passes clean: 0 lint / runtime / motion errors, 37/37 WCAG AA text checks.
- Toolchain note for re-rendering: Homebrew has **no bottles for this macOS/Intel combo** and started compiling ffmpeg's ~90 deps from source (hours). Switched to npm `ffmpeg-static` + `ffprobe-static`, symlinked at `brag-output/composition/.bin/`. Re-render with:
  `cd brag-output/composition && PATH="$PWD/.bin:$PATH" npx hyperframes render --quality looks --output ../brag.mp4`
- Installed as a side effect: the `brag` plugin (`/plugin`) and the Hyperframes AI skills into `~/.claude/skills/` (`npx hyperframes skills`). No app source, Supabase schema, or documentation was modified.

## 2026-09-11 — Secure device-to-device key sync (commit `c7ad612`)

- Replaced the old single-QR plaintext key transfer (`ManageKeys`/`ScanningKeys`) with a two-QR ephemeral ECDH handshake: X25519 + HKDF-SHA512 + ChaCha20-Poly1305 (`utility/securedMessage/secured.ts`: `generateEphemeralKeyPair`, `ecdhSeal`, `ecdhOpen`). A bystander who photographs either QR now gets either a bare ephemeral public key or AEAD ciphertext — never a usable private key.
- Added `utility/securedMessage/DevicePairing.ts` — in-memory ephemeral key state + seal/unwrap for the local (camera/QR) pairing transport.
- Added a server-relayed alternative transport for devices that aren't physically together: `supabase/functions/device-pairing/index.ts` (create/status/approve/confirm/fetch-key/cancel actions), backed by new `devices` and `device_pairing_requests` tables (SQL run manually against Supabase — not yet tracked under `supabase/migrations/`, see in-progress.md). Client side: `utility/securedMessage/RemoteDevicePairing.ts` + `utility/securedMessage/DeviceIdentity.ts`.
- Factored the shared "gather this device's private key + conversation keys" logic into `utility/securedMessage/KeySyncPayload.ts` (used by both transports).
- Removed the broken, unwired `identityCode` edge function stub.
- Updated `documentation/app/README.md`, `documentation/app/tabs/managekeys/*.md`, `documentation/supabase/README.md`, `documentation/utility/README.md` to match.
- Flagged but deliberately **not fixed**: `utility/connection.ts` exports a `supabaseAdmin` client built from `EXPO_PUBLIC_SUPABASE_SERVICE_KEY`, which Expo inlines into the shipped client bundle — the service-role key (bypasses RLS) is extractable from the compiled app, and is actively used for account/message deletion. User said to leave it for now, address later.

## 2026-09-15

- Briefed the user on the current device-pairing implementation (no code changes this session yet).
- Designed and implemented a new local (same-room) pairing gate in front of the existing QR handshake:
  - SQL: `local_pairing_codes` table + RLS (no client-facing policies, same rationale as `device_pairing_requests`) — applied by the user directly against Supabase.
  - Edge function: added `local-code-create` / `local-code-status` / `local-code-verify` / `local-code-cancel` actions to `supabase/functions/device-pairing/index.ts`. 4-digit code via unbiased rejection-sampled RNG (not `% 10`, which would be biased since 256 isn't a multiple of 10). Code TTL (3 min) is deliberately shorter than the 5-attempt lockout (5 min), so a lockout clearing never grants a second batch of guesses against the same code — a fresh code is always required, capping total guesses per code at 5.
  - Factored the shared Edge-Function caller out of `RemoteDevicePairing.ts` into `utility/securedMessage/DevicePairingFunctionClient.ts` (now used by both the remote and local-code flows).
  - New client module `utility/securedMessage/LocalPairingCode.ts`.
  - New screens: `app/tabs/managekeys/PairingCode.tsx` (old device: shows the code, polls for verification, Cancel button) and `app/tabs/managekeys/EnterPairingCode.tsx` (new device: code entry, attempts-remaining/lockout messaging).
  - Rewired `ManageKeys.tsx`: "Share Keys" now goes through `PairingCode` first (auto-resumes the existing QR flow via an `autoShare=1` param once verified); "Receive Keys" now goes through `EnterPairingCode` first, then the existing `ScanningKeys`. The underlying QR/ECDH handshake itself is unchanged.
  - Manually patched `.expo/types/router.d.ts` (gitignored, regenerated by the Expo dev server) to add the two new routes so `tsc` type-checks cleanly without a running dev server.

## 2026-09-16 — Removed two-QR handshake from key sharing; added Delete Chat (commit `4e02cce`)

- **Security regression (deliberate, by user):** `ManageKeys`/`ScanningKeys` no longer run the ephemeral-ECDH two-QR handshake (`utility/securedMessage/DevicePairing.ts`). `ManageKeys` now renders the `KeyObject` payload — including the plaintext private key — directly as a single QR (`shareKeys()`), same as the pre-`c7ad612` behavior, except it's still gated by the `PairingCode`/`EnterPairingCode` same-room 4-digit code screens from the 2026-09-15 session. `ScanningKeys` correspondingly dropped its own-ephemeral-key/second-scan step down to one `scan` phase that imports the QR's `KeyObject` directly (added a `validTime` expiry check that the old sealed-flow didn't need but the new plaintext one does). `DevicePairing.ts` is now dead code — nothing imports it.
- Added "Delete chat": long-press a conversation row in `Chat.tsx` to reveal an inline "Delete chat" action; confirms via `AlertDialog`, then calls a new `conversationAPI.leaveConversation()` (`utility/messages.ts`) that deletes only the current user's `conversation_participants` row (leave-for-me, not delete-for-everyone), clears the cached conversation key, and deletes the local snapshot. New automation locator `deleteChatButton`.
- Updated documentation to match: rewrote `documentation/app/tabs/managekeys/ManageKeys.md` / `ScanningKeys.md`, added `PairingCode.md` / `EnterPairingCode.md` (these two screens, added 2026-09-15, had never been documented until now), updated `documentation/app/README.md` (route map + caveats), `documentation/utility/README.md` (module list, marked `DevicePairing.ts` unused, documented `LocalPairingCode.ts`/`DevicePairingFunctionClient.ts`/`leaveConversation()`), and `documentation/supabase/README.md` (`local-code-*` actions, `local_pairing_codes` schema).

## 2026-09-17 — Fixed QR key-sync scanning (camera never detected the code)

**Symptom:** on the receiving device the camera preview opened and ran live, but no QR was ever detected — silently, with no error, no warning and nothing in `adb logcat`. Verified on real devices, both Android and iOS.

- **Root cause was the QR generator, not the scanner.** `react-native-qrcode-svg` defaults to **`quietZone = 0`**, so the code was rendered with no margin. The QR spec requires a quiet zone of ≥4 modules for decoders to locate the finder patterns. The wrapping `Box` in `ManageKeys.tsx` had a border and padding but **no background colour**, and that screen's `ScrollView` (unlike `ScanningKeys.tsx`) has no `bg-white dark:bg-black`, so in **dark mode** the library's 200×200 white square sat flush against a dark background. Result: a code that looks perfect to a human and is undecodable by any scanner. It would have worked in light mode, which is likely why it appeared to "work before".
- Fix in `ManageKeys.tsx`: `quietZone={16}`, `size` 200 → 260, and `bg-white` on the QR container so the margin is genuinely white in both themes. Size matters too — the 558-char payload at the default `ecl="M"` is a ~77×77-module code, which at 200dp is only ~2.6dp per module.
- `components/QrScannerView.tsx`: added `autofocus="on"`. `expo-camera` internally does `newProps.autoFocus = props?.autofocus ?? 'off'`, so without it the camera runs with focus **locked** — a real problem for a dense code at close range.
- `components/QrScannerView.tsx`: wrapped the preview in a themed border (`border-gray-300` / `dark:border-gray-600`, `rounded-2xl`, inset `p-1`, camera radius 12 nested inside the outer 16). `CameraView` is a native component and isn't wired into NativeWind here, so the wrapper `Box` is what makes `dark:` classes work.
- **Ruled out along the way** (recorded so it isn't re-investigated): the JS callback chain `QrScannerView` → `CameraView.onBarcodeScanned` → expo's `_onObjectDetected` wrapper → `onScanned` → `onScannedCode` is correct at every hop; MLKit *is* compiled into the build (`barcodeScannerEnabled: true` in the `expo-camera` config plugin, and the native "Barcode scanning has been disabled" warning never appeared); a fresh EAS development build did not help; and the scanning code has been structurally unchanged since it was first added in `0378fdc`, so there was no "last known good" commit to revert to. The decisive clue was that Google's standalone Code Scanner (`CameraView.launchScanner()`), a completely separate native implementation, failed on the same code — which pointed at the QR rather than the scanner.
- `eas.json`: split the simulator-only config into its own `development-simulator` profile. The `development` profile had `ios.simulator: true`, which produces a build that cannot install on a physical iPhone (and couldn't drive a real camera anyway). Also added an `env` block to `development` — `.env` is gitignored, so EAS **cloud** builds never received `EXPO_PUBLIC_*` vars; only `production` had them inline.
- Noted but not changed: `.env` spells the pairing URL `EXPO_PUBLIC_PAIRTING_KEY_URL` (typo) while `eas.json` spells it `EXPO_PUBLIC_PAIRING_KEY_URL`. No code references either yet, so it is not an active bug. **Fixed 2026-09-24:** `.env` now uses `EXPO_PUBLIC_PAIRING_KEY_URL`.
- Git housekeeping: cleared a stale, half-finished interactive rebase left in `.git/rebase-merge` (started months earlier, when `main` was at `ee561d1` "Update dark mode"). Used `git rebase --quit`, **not** `--abort`, since abort would have reset `main` back to `ee561d1` and dropped the scanner commit. `ee561d1` is on no branch; it is now tagged `stale-dark-mode-ee561d1`, and its contents (`isDarkMode`/`fetchThemeMode` in `SessionProvider.tsx`, `tailwind.config.js`) are already present in `main` by another route. Local `main` was then rebased onto `origin/main` to resolve a 1-ahead/1-behind divergence with `36ca6ab`.


## 2026-09-17 (session 2) — Maestro coverage audit + 6 new flows

- **Audited every feature against `maestro/`** (15 existing flows, no subdirs, no config file). Classified each feature by what automation it actually needs:
  - Most of the app is single-device testable; ~8 of the 15 existing flows silently depend on a hand-seeded peer account (`"Android Simulator"`) plus an existing `"Testing message"` in that DM.
  - **Only one feature family genuinely requires two devices: the key-sync QR handshake** (`PairingCode` → `ManageKeys` → `EnterPairingCode` → `ScanningKeys`). And even with two devices Maestro cannot drive it — device B's camera must physically see device A's screen. Two emulators don't help (the emulator's virtual-scene camera only shows a static wall image; the QR is generated per session).
  - Realtime delivery and push notifications need a *second actor*, not a second device — Maestro's `runScript` JS has an `http` object, so the peer can be driven against Supabase REST/Edge Functions from inside a flow.
  - `PairingCode` (generate/countdown/expire/regenerate/cancel) and **all** `EnterPairingCode` failure paths (wrong code → attempts remaining, 5 wrong → lockout, cancel) are **fully single-device testable** — `EnterPairingCode` self-registers via `DeviceIdentity.registerCurrentDevice()` at line 36, so no peer is needed.
  - `ManageKeys`' QR render / 30s TTL / expiry could be reached single-device via a deep link (`starterkitexpo://tabs/managekeys/ManageKeys?autoShare=1`) — the scheme is `starterkitexpo` (`app.json:8`), not the bundle id.
- **Found: `BiometricAuthentication.tsx:62` — the button labelled "Back" calls `router.push('/tabs/managekeys/ManageKeys')`, i.e. it navigates *forward*, straight past the biometric gate.** Useful as an automation bypass, but it means the gate isn't a gate. Not changed — flagged for a decision.
- **Added 6 Maestro flows** covering the gaps (all YAML-validated):
  - `create-group-chat.yaml` — "+" → CreateGroupChat modal → select recipient → `Create Group (1)`. Note `createGroupChat()` pushes straight into the new room, so the flow ends inside the conversation.
  - `rename-group-chat.yaml` — creates a group first (the rename UI only renders when `isGroup`; a DM shows a read-only `<Heading>`), then Edit Chat Room → rename to `"QA Group Chat"` → Save.
  - `edit-message.yaml` — sends its own message, long-press → Edit → composer pre-fill → re-send → asserts the realtime UPDATE swap.
  - `delete-message.yaml` — sends its own message, exercises Cancel *and* Okay on the confirm dialog.
  - `delete-chat.yaml` — deliberately creates and deletes a throwaway group rather than the seeded DM, which would drop the `"Testing message"` history that `send-reaction`/`forward-message` assert on.
  - `delete-account.yaml` — registers a throwaway account inline (never touches the shared `${EMAIL}` fixture), skips biometrics, then Settings → Delete Account → Cancel → confirm → back to login.
- Conventions followed from the existing suite: text selectors are **full-match regex** (hence `.*Android Simulator.*`), `"Input Field"` is gluestack's accessibility label and matches even when the field holds a value (proven by `change-display-name.yaml`'s backspace loop), and `point:` selectors are reused where the existing flows already use them.

## 2026-09-17 (session 3) — Fixed cross-device "Key unwrapping failed" (conversation-key divergence)

**Symptom:** Android sends → Android reads fine, iOS shows `Key unwrapping failed` and the chat screen will not open. Send the other way and the roles swap. That flip-flop is the signature of the two devices holding **different conversation keys for the same conversation**, not a crypto bug — the error is thrown in `decryptMessage` (`secured.ts`) when the per-message key is unwrapped with the wrong conversation key.

**Root cause:** `handleUserPress` in `app/tabs/(tabs)/Chat.tsx` treated the `else` branch (the one that calls `conversationAPI.getOrCreateDM`) as "this is a new conversation" and unconditionally minted a fresh conversation key — overwriting the peer's `wrapped_key` row and this device's own stored key. But `create_dm_conversation` is **get-or-create** (`Returns: string`, see `utility/types/supabse.ts`): it hands back the existing conversation when there is one. The only guard was `verifyDMConversation`, which is fragile (reads the user from `AsyncStorage` rather than the session, and `get_conversation_between_users` is hand-applied SQL that is not in the generated types, so the assumed `data[0].conversation_id` shape is unverified). Every time that guard came back empty for an existing DM, the conversation was silently re-keyed.

The "Delete chat" feature added the day before (commit `4e02cce`) made this much easier to hit: `leaveConversation` hard-deletes the user's `conversation_participants` row — which is where their `wrapped_key` lives — so the conversation vanishes from the chat list, the only way back is the user-avatar list (`handleUserPress`), and with the participant row gone the guard cannot match.

**Changes:**
- `app/tabs/(tabs)/Chat.tsx`
  - `handleUserPress` now resolves the conversation id first, then resolves the key separately. A key is minted **only** when no key can be found anywhere.
  - Split the old `getConversationKeyForOtherParticipants` into `lookupConversationKey`, which returns `found` / `absent` / `failed`. The distinction is the point: `absent` (no wrapped row) may mint, `failed` (a wrapped key exists but will not open) must never mint, because minting over it locks the peer out of every message sent so far. `getConversationKeyForOtherParticipants` is kept as a thin `Uint8Array | null` wrapper for `handleConversationPress`.
  - New `createAndDistributeConversationKey` also wraps a copy of the key **for the minting user's own participant row**. Previously only the recipient got a row, so the creator's key existed solely in local Secure Store — a reinstall or a Delete chat made it unrecoverable.
  - Invariant now made explicit: `wrapConversationKey()` always wraps with the *local* device's private key, so every row's `other_party_pub_key` must be the **wrapper's own** public key. Group creation was storing each participant's *own* public key in their row instead of the creator's, which would make those rows unopenable.
  - Restored the group / 1-1 branching in `handleConversationPress` that commit `2b15f14` ("update the condition chain") flattened: dropping the `else` made the 1-1 logic run for group chats too and overwrite the creator's public key. That commit also changed `.filter(...)?.[0]?.profiles` to `.find(...)?.[0]?.profiles` — `find` returns the element, so `[0]` was always `undefined` and the group path resolved to `null` regardless. Both fixed.
  - Reordered the `!otherPublicKey` check so a locally stored key can still open a room when the public key is missing (the old code alerted after already having fetched the key).
- `utility/messages.ts` — `getWrappedKeyCurrent` now selects `other_party_pub_key` alongside `wrapped_key` / `key_nonce`. The column was already being written by `storeConversationKey` but never read, so callers were *guessing* the wrapping public key from the participants list. Now the row says which key opens it, and the guess is only a fallback for older rows.
- `app/tabs/msg/[room_id].tsx`
  - Unwrap now prefers `other_party_pub_key` from the row over the `public_key` route param (which is only set when the screen is reached from a notification).
  - Added `safeDecrypt`. `MessageEncryption.decryptMessage` was being called **directly inside render**, so one unreadable message threw during render and took the entire chat screen down — that is the "can't open the chat" half of the report. Failures now render `Message cannot be decrypted on this device` for that bubble only.

**Verification:** `npx tsc --noEmit` — app/utility errors went 6 → 5 (the removed one was a real `Uint8Array | null` argument error at the old render-time decrypt site). The remaining 5 are pre-existing and unrelated (gluestack `ColorValue`/icon prop typing, `MessageActionProps`, a `Message | undefined`). Not yet run on devices.

**Not fixed — existing broken conversations do not self-heal.** Any DM that was already re-keyed still has each device holding its own key in Secure Store, and the local cache wins over the database row by design (the minting device legitimately has no row of its own). Recovering a test conversation means clearing app storage on one device or starting a fresh conversation. An automatic reconciliation path would need a real key-rotation/re-share flow.

### Addendum — confirmed: the failing chat is a **group**, and `2b15f14` is the cause

Audited every SonarQube cleanup commit (`457af91` 2026-08-28 → `5b24186` 2026-09-10) by diffing the pre-spree tree (`6943923`) against `4e02cce` function by function. The spree touched the key path in exactly three places:
- `2b15f14` — `handleConversationPress`: dropped the `else` around the 1-1 branch and changed `.filter(...)?.[0]?.profiles` to `.find(...)?.[0]?.profiles`. **This is the regression.** Before it, groups resolved the creator's public key correctly; after it, `.find()` returns the element so `[0]` is `undefined`, and then the unconditional 1-1 branch overwrites the result with whichever of the first two participants isn't the current user. For a DM the behaviour is identical either way (`isGroup` is false, both versions take the same branch), which is why only group chats broke.
- `a1257f5` — `private static cache` → `private static readonly cache` in `ConversationKeyManager`. No behaviour change; readonly binds the reference, `.set()` still works.
- `f9b68e3` — `getPrivateKey()` rewritten to `?? ''` plus `return privateKey ?? privateKey`. Redundant but equivalent.

`handleUserPress`, `getConversationKeyForOtherParticipants`, `wrapConversationKey`, `unwrapConversationKey`, `hkdfSha512`, `encryptMessage`, `decryptMessage` and the room screen's `loadKey` were **not** semantically changed by the spree.

**Follow-up fixes made after confirming it was a group:**
- `lookupConversationKey` now tries **both** candidate public keys (the row's `other_party_pub_key`, then the caller's computed key) instead of trusting the row alone. This matters because `createGroupChat` used to record each participant's *own* public key in their row even though the creator's private key wrapped it — so preferring the row, as the first version of this fix did, would have stranded every group created before today. On success with the fallback the row is rewritten, so legacy rows repair themselves as members open the chat.
- `handleConversationPress` falls back to fetching the creator's public key from `profiles` when the creator is no longer in `conversation_participants` (they left the group), since their key is still what opens the row.

Still true: a group whose rows were written by the old code needs a member to open it once for the row to be corrected; nothing repairs a row for a member who never opens the chat.

### Addendum 2 — same fix applied to DMs; key resolution extracted to one module

The group bug and the DM gaps are the same mistake seen from two angles: **ECDH unwrapping must pair this device's private key with the *wrapper's* public key, never with this user's own.** Confirmed with the user that the design intent was "receiver decrypts with the receiver's public key", which cannot work - `DH(recv_priv, recv_pub)` is a secret the sender never computed. The wrap side was always correct (`sender_priv` + `receiver_pub`); only what the *receiving* side was handed had drifted.

- **New `utility/securedMessage/ConversationKeyResolver.ts`** - `resolveConversationKey(conversationId, userId, fallbackPublicKeys)`, the single implementation of cache → secure storage → wrapped participant row, with candidate retry (row's `other_party_pub_key` first, then whatever the caller believes the wrapper's key to be) and row self-repair when a fallback wins. Returns `found` / `absent` / `failed`.
- **`app/tabs/(tabs)/Chat.tsx`** now delegates to it; the in-component copy is gone.
- **`app/tabs/msg/[room_id].tsx`** now uses it too. Previously this screen had *none* of the above: it read the row once and unwrapped with `other_party_pub_key || public_key` (the notification route param) with no retry and no repair, so a DM opened from a push notification without that param, or with a stale row, simply failed. It also now distinguishes `absent` from `failed` in the message shown to the user.
- **DM public-key resolution hardened in `handleConversationPress`**: the participant-id array is filtered before querying `profiles` (it used to pass `undefined` when the other person had left, which `Delete chat` causes), and both branches now select the participant by "not me" rather than by a fixed index - previously, a DM where the other participant had left resolved to the *current user's own* public key, which can never unwrap.

Note for later: the diagnostic instrumentation (the `debugger` statements, the `[unwrapConversationKey]` log in `secured.ts`, and the `[handleConversationPress] could not resolve conversation key` log) is still in the tree and must come out before release.

### Addendum 3 — verified on device: fresh accounts work; legacy conversations do not

Tested on device 2026-09-17 with a **newly created pair of accounts**: sending and receiving works normally in both directions. That confirms the fixed key-resolution path is correct end to end.

A **pre-existing** group still fails with `no candidate public key could unwrap this row` — both ECDH candidates rejected. This is old data the client can no longer open, not a defect in the current logic. Recorded as an open edge case in in-progress.md with the ruled-out causes, the leading hypotheses (most likely: a keypair that changed after the conversation was created, which nothing in the app currently detects), what to capture when it reproduces, and three candidate remedies. Deferred by agreement rather than chased further.

The three diagnostic logs were switched to `JSON.stringify(..., null, 2)` because React Native's Metro console prints nested objects as `[Object]`, which was hiding every value that mattered.

## 2026-09-18 — Per-user key storage + identity-key guard at startup

Root cause of the "two different public keys on one device" class of failures: `profiles.public_key` is written **once** at sign-up (`INSERT` in `authAPI.signUp`, no `UPDATE` path exists anywhere), while the private key lived in a single unnamespaced Secure Store slot, `user_encryption_key`. One device could therefore only ever hold one identity key. Signing a second account in overwrote the first account's key — and `SessionProvider.logout()` never cleared Secure Store, so the key survived the account switch. Log back in as the first account and its profile still advertises the old public key while the device holds a different private one: a silent, permanent mismatch.

It stayed invisible because **the sender never unwraps its own conversation key** — it reads the plaintext from storage. Only the peer performs the ECDH, so a broken device looks healthy to its owner while everything it sends is unreadable to everyone else. Exactly the original "Android can read the chat, iOS can't" report.

### Changes
- **`utility/securedMessage/secured.ts`**
  - Identity key is now stored per user at `user_encryption_key_<userId>`; the old slot is kept as `LEGACY_USER_KEY_STORAGE` for adoption and is never written again.
  - `generateKeyPair()` **no longer persists**. At sign-up the account does not exist yet, so there is no id to file the key under; `login.tsx` now stores it with `setPrivateKey(userId, ...)` once sign-up returns the new user. A failed sign-up leaves nothing behind, so the two `deletePrivateKey()` cleanup calls were removed.
  - `getPrivateKey`, `setPrivateKey`, `deletePrivateKey`, `wrapConversationKey`, `unwrapConversationKey` all take a `userId`. Threaded through 10 call sites in 6 files; the compiler found every one.
  - New `derivePublicKey(userId)` and `verifyIdentityKey(userId, profilePublicKey) -> 'ok' | 'missing' | 'mismatch'`. `verifyIdentityKey` also performs the legacy migration, but **only adopts the old key when its derived public key matches the profile** — copying it blindly would cement another account's identity under this user, which is the very bug being fixed.
  - `deletePrivateKey` also clears the legacy slot, so a deleted account leaves nothing behind.
- **`utility/securedMessage/ConversationKeyManagement.ts`** — conversation keys move from `ck_<hash>` to `ck_<userId>_<hash>`, and the in-memory caches are keyed `userId:conversationId`. Legacy entries are adopted lazily on first read: Secure Store has **no enumeration API** (only get/set/delete by exact key), so they cannot be swept. No validation is needed there — a conversation key is shared by every participant by design, so a legacy entry for a conversation this user is in is the correct key.
- **`app/Bootstrap.tsx`** — after the profile and biometric gates, calls `verifyIdentityKey`. On `missing` or `mismatch` it explains which case it is and routes to `ScanningKeys` instead of letting the user into any conversation.
- **`utility/session/SessionProvider.tsx`** — `setCurrentConversation` and `getConversationKey` now close over `user`, so `user` was added to both `useCallback` dependency arrays. Without it they would have captured a stale (or empty) user id and read the wrong storage slot.

### Migration behaviour for existing installs
- Legacy key belongs to the logged-in account → adopted silently on first Bootstrap pass, user notices nothing.
- Legacy key belongs to a different account → treated as `missing`, user routed to key sync. This is the intended outcome, not a regression: that key was never usable for this account.
- The legacy slot is **not deleted** on adoption, so rolling back to a previous build still works.
- Legacy `ck_*` conversation keys carry forward on first read of each conversation.

`npx tsc --noEmit` unchanged at the 3 pre-existing app/utility errors (gluestack `ColorValue`/icon typing, `MessageActionProps`). **Nothing has been run on a device.**

## 2026-09-18 — Delete account: removed the N+1 delete loop, added a progress overlay

The freeze had two separate causes, one real and one perceptual.

**Real:** `authAPI.deleteAccount()` looped over the user's conversations and issued **three sequential round trips per conversation** (messages, participants, conversation). Twenty conversations meant sixty serialised requests. Replaced with three `.in(...)` statements total — the steps still run in order because of the foreign keys between the tables, but every conversation is handled in one statement. Guarded with a length check so an account with no conversations skips them entirely.

**Perceptual:** `handleDeleteAccount` showed no feedback at all. The confirmation dialog simply sat there until everything finished. Now the dialog closes first, a `Modal`-based progress overlay comes up (a `Modal` rather than an absolutely positioned `Box`, because the screen root is a `ScrollView` and an overlay inside it would not cover the viewport), and the overlay stays up through `router.replace('/')` so the transition does not flash back to Settings.

Two correctness problems fixed while in there:
- **Local keys were destroyed before the server call.** `MessageEncryption.deletePrivateKey()` ran first, so if `deleteAccount()` then failed the user still had an account but a device that could no longer read any conversation. The key is now discarded only after the account is confirmed gone.
- **It navigated away on failure.** `router.replace('/')` was in a `finally`, so a failed deletion still threw the user out to the root right after an alert they had no time to read. Failure now clears the overlay, reports the error, and leaves the user on Settings with their account intact.

The confirm button is also disabled and relabelled while a deletion is in flight, so it cannot be fired twice.

**Observed, not changed:** `deleteAccount()` deletes every conversation the user participates in, including group conversations, for *all* members — messages, participant rows and the conversation itself. Leaving a group would be the less destructive behaviour (`conversationAPI.leaveConversation` already does exactly that for the Delete chat feature). Flagged for a decision rather than changed, since it is long-standing behaviour and not what this task was about.

`npx tsc --noEmit` unchanged at the 3 pre-existing app/utility errors. Not yet run on a device.

### Addendum — `deleteAccount` switched to leave-not-destroy semantics

Reworked `authAPI.deleteAccount()` so it removes everything belonging to the account without taking other people's conversations with it. Conversations are now **left**, exactly as `conversationAPI.leaveConversation` does for the Delete chat feature, rather than deleted outright.

**Removed (belongs to the account):** its own messages; its own reactions; reactions and `files` rows attached to its messages (they cannot outlive the message, and would block the delete if the schema has no cascade); its `conversation_participants` rows across every conversation; `push_notification_tokens`; `files_profiles`; `devices`; the avatar in storage (already handled by `deleteAvatarFromSupabase` in the caller); the `profiles` row; and the auth user.

**Left alone (belongs to others):** other participants' messages, their reactions, and the conversations themselves. A group the account was in carries on for everyone else, minus that person's messages.

**Cleaned up:** **1-1** conversations left with zero participants are deleted along with their remaining messages, reactions, attachments and `files_group` rows. **Group conversations are never deleted**, however empty they look - a group is a shared thing with a name and a history that others may still reference or rejoin, and it is not a departing account's to remove. The cleanup filters on `conversations.is_group`.

**Local device state**, previously left behind entirely: `MessageEncryption.deletePrivateKey` was the only local cleanup. Now the identity key, every `ck_*` conversation key, and the SQLite snapshots all go. New `ConversationKeyManager.deleteAllKeys(userId, conversationIds)` handles the keys — Secure Store cannot enumerate itself, so the ids come from the local snapshots, which are the device's own record of the conversations it has held keys for. The three cleanups run concurrently since none depends on the others.

**To verify against the live schema** (hand-applied SQL, not tracked in `supabase/migrations/`):
- Does `conversations.created_by` have a foreign key to `profiles.id`? If it does and it is not `ON DELETE SET NULL`, deleting the profile will fail whenever a group this account created is still in use by others. Group key resolution itself is safe either way — `resolveConversationKey` reads the wrapping key from each row's `other_party_pub_key` before falling back to the creator's profile — but the delete would error out.
- Whether `reactions` and `files` cascade from `messages`. The explicit deletes are harmless no-ops if they do, and necessary if they do not.
- The `.in(...)` calls pass full id lists; fine at test-data scale, worth chunking if a user can accumulate thousands of messages.

`npx tsc --noEmit` unchanged at the 3 pre-existing errors. Not run on a device.

### Addendum — escape hatch on the key-recovery screen

The identity-key guard routes to `ScanningKeys`, which sits **outside the tab group** and so has no way back to Settings. Someone signed in on a device with no usable key — and no second device to scan from — was stuck there with no way to abandon the account.

- **New `utility/account/deleteAccount.ts`** — `deleteAccountAndLocalData(userId, hasAvatar)`, extracted from `Settings.tsx` so both screens share one implementation. Settings now calls it instead of inlining the sequence.
- **`app/Bootstrap.tsx`** passes `recovery: '1'` when the guard sends the user to `ScanningKeys`, so the screen can tell a forced arrival from a normal visit via Settings → Manage Keys. The destructive option only appears on the forced one.
- **`app/tabs/managekeys/ScanningKeys.tsx`** shows, under the scanner and only when `recovery=1`, a short explanation plus a **Delete this account** button, with the same confirmation dialog and progress overlay as Settings.

Two failure modes fixed while extracting the helper:
- **An empty user id would half-delete.** `MessageEncryption.deletePrivateKey('')` now throws by design (the storage slot needs an id), but `authAPI.deleteAccount()` reads the user from AsyncStorage independently and would already have succeeded — so the account was gone while the caller was told it failed. The helper now rejects an empty id up front, before anything is deleted.
- **Local cleanup failures were reported as deletion failures.** Once the account is gone it is gone; failing to tidy Secure Store or SQLite must not send the user back to a screen for an account that no longer exists. The local purge now has its own `try`/`catch`, logs, and still returns success.

`npx tsc --noEmit` unchanged at 3 pre-existing errors. Not run on a device.

## 2026-09-22 — Doomsday key-backup vault: reviewed the handoff, then built it

The `sd-chat-vault/` handoff was a design sketch written without the repo in
front of it. Reviewed it against the real code, corrected what did not match,
and wired the whole path end to end. Nothing has run on a device yet.

### What the sketch got wrong about this app
- **The identity key is not Ed25519.** It is a tweetnacl `nacl.box` X25519
  secret key, 32 bytes, base64, at `user_encryption_key_${userId}`
  (`secured.ts:152/165/171`). The sketch sealed an "Ed25519 seed" and restored
  it to `ed25519_private_key_seed` — a slot nothing reads. Recovery would have
  reported success and left the device keyless.
- **`Buffer` was used throughout and does not exist here** — no polyfill, no
  `buffer` dependency. Replaced with `MessageEncryption.bytesToBase64` /
  `base64ToBytes`.
- **`react-native-argon2` is not a dependency** and is a native module. Swapped
  for scrypt via `@noble/hashes` (added to `package.json`, already present
  transitively at 1.8.0): pure JS, no native module, no dev-client rebuild.
- **The device row was updated by `device_id`.** The repo's convention is
  `DeviceIdentity.registerCurrentDevice()` → row `id` → `markKeySynced(rowId)`,
  which also clears `is_new`.

### Client — `utility/securedMessage/VaultBackup.ts`
`backupIdentityKey` / `recoverIdentityKey` / `deleteVaultBackup` /
`hasVaultBackup`. scrypt N=2^15, r=8, p=1 → ChaCha20-Poly1305, with the account
id bound in as associated data so a blob cannot be opened under another account.
Parameters are stored per backup in `key_backups`, so the cost can be lowered
later without stranding existing backups.

The recovered key is derived to a public key and checked against
`profiles.public_key` **before** anything is written. A blob belonging to a
different identity is refused rather than cementing the exact silent mismatch
that `verifyIdentityKey` exists to catch.

Only the identity key is backed up, not conversation keys — those come back
through `ConversationKeyResolver` from each `conversation_participants.wrapped_key`
row. Conversations where this user has no wrapped key of their own (the ones a
device minted and never wrapped for itself) stay unreadable. Accepted, documented.

### Client — UI
- `app/tabs/managekeys/BackupKey.tsx`: passphrase + confirmation, a warning that
  a forgotten passphrase is unrecoverable, and a second warning when a backup
  already exists (saving replaces it, and the old passphrase stops working).
- `app/tabs/managekeys/RecoverKey.tsx`: passphrase, then recovery, with a
  distinct message per failure — wrong passphrase, no backup, vault unreachable,
  identity mismatch — because each calls for a different response.
- Entry points: "Back up my key" on `ManageKeys` (behind the existing biometric
  gate), "Recover from backup" on `ScanningKeys`, which is where Bootstrap
  already sends a device that holds no key. Both registered in `app/tabs/_layout.tsx`.
- `deleteAccountAndLocalData` now removes the vault backup **before**
  `authAPI.deleteAccount()` signs out, since the vault authenticates with that
  session. Best-effort: an unreachable Pi must not block deleting an account.

### Vault service
- `PUT`/`GET`/`DELETE /backup/:userId`, base64-in-JSON rather than raw binary
  bodies (RN's fetch is an XHR polyfill with uneven binary support). Writes are
  write-then-rename, so a pulled plug leaves the previous backup intact.
- **Dual-mode JWT verification**, chosen per token by its `alg`: HS256 against
  the shared secret, ES256 against the cached JWKS. The project signs HS256 with
  ES256 in standby, so promoting the standby key later needs no code change —
  just delete the secret from the Pi's `.env`.
- Docker, not systemd: `vault-service/Dockerfile`, `docker-compose.yml`
  (vault + cloudflared + a JWKS refresher on a 12h loop), `.env.example`,
  `DEPLOY.md`. No `ports:` mapping anywhere — the only route in is the tunnel.
  The `systemd/` units are left in place but unused.
- `supabase/migrations/20260922000000_key_backups.sql` reworked for scrypt
  parameters. Not applied yet.

### Verified
- **Service, end to end** (local, both auth modes): unauthenticated → 401;
  another account's token → 401; GET before PUT → 404; PUT → 204; GET returns
  the blob; non-base64 → 400; oversize → 413; path traversal → 401; DELETE →
  204, then 404; no file left behind. ES256-only, HS256-only and dual-mode
  configurations all behave as intended, and dropping the secret cleanly
  rejects HS tokens — which is the promotion path.
- **Crypto round trip** against the project's own modules: seal/open passes,
  the recovered secret derives the original public key, a wrong passphrase is
  rejected, and a wrong account id as associated data is rejected. Sealed blob
  is 48 bytes, 64 base64 chars. scrypt N=2^15 takes ~140ms on Node — Hermes
  will be several times slower and needs measuring on a real phone.
- `npx tsc --noEmit` unchanged at 27 pre-existing errors, all in
  `components/ui/` and `supabase/functions/`; none in `app/` or `utility/`.

### Not done
Nothing has run on a device. The migration is not applied, the Pi is not
deployed, and ES256 is not promoted — while it is not, the Pi would hold a
symmetric secret that can mint `service_role` tokens.

### Documentation updated (same session)
- **New**: `documentation/app/tabs/managekeys/BackupKey.md`, `RecoverKey.md` — flow, why the confirmation field and the "already have a backup" warning exist, the four typed errors and why each gets its own message, and a table comparing vault recovery against QR pairing.
- **Updated**: `app/README.md` (route map, implementation boundaries, a caveat that the vault has never run on a device), `utility/README.md` (new `VaultBackup.ts` and `ConversationKeyResolver.ts` sections, `@noble/hashes` dependency, a security note on how backups are sealed), `supabase/README.md` (the `key_backups` table and a section on the vault service), `ManageKeys.md` and `ScanningKeys.md` (the new entry points on each).
- **Corrected a misconception in `utility/README.md`**: it described `tweetnacl` as "Ed25519 key pairs and ECDH". The identity key is X25519 (`nacl.box`). That is exactly the assumption that made the first draft of the vault restore a key to a Secure Store slot nothing reads, so the line now says so explicitly.
- **Fixed relative links** in `documentation/app/tabs/managekeys/*.md` and `msg/*.md`: eight files used `../../../app/...` where their depth needs `../../../../`, so every "Source:" link in them pointed at nothing. All relative links in `documentation/` now resolve.

### Aligned to the Pi's actual compose file (2026-09-23)
The Pi is already running a compose stack with different names and paths than
the repo assumed. Repo now matches it rather than the other way round:
- Service name is `vault-service` (not `vault`), so the Cloudflare ingress must
  target `http://vault-service:8443`.
- The volume mounts at `/opt/sd-chat-vault`, not `/data`. Dockerfile `VOLUME`,
  `VAULT_DIR` / `JWKS_CACHE_PATH` defaults and `.env.example` all moved.
- **Dockerfile fix that matters**: the image now creates
  `/opt/sd-chat-vault/backups` owned by `node` *before* the volume mounts over
  it. Docker copies the image directory's ownership onto a named volume when it
  first creates it; with no such directory the volume is created root-owned and
  the unprivileged process cannot write a single backup. Reasoned, not tested —
  no Docker daemon available here — so DEPLOY.md step 6 opens with a one-line
  writability probe and the `chown` recovery command.
- Added a `jwks-refresh` service to their layout, sharing the volume.
- One `.env` at the vault root (their `env_file:`); removed the stale per-service
  `.env.example`, which still advertised `AUTH_MODE` and `HOST=127.0.0.1` — the
  latter would make the service unreachable from cloudflared and 502 everything.
- `DEPLOY.md` rewritten as a step-by-step runbook for this exact setup, with the
  verification ordered so each check isolates one layer.

### `install-vault.sh` (2026-09-23)
Getting the source onto the Pi by hand kept losing files — first the
`Dockerfile`, then `src/`. Added `sd-chat-vault/install-vault.sh`, generated
from the repo files so it cannot drift: it writes `docker-compose.yml`,
`.env.example` and the whole `vault-service/` tree, overwrites only those, and
leaves an existing `.env` alone. Verified by running it into a scratch
directory and diffing all eight files against the originals — byte-for-byte
identical. Can be run without copying anything:
`ssh pi@host 'mkdir -p ~/clouflared && cd ~/clouflared && sh -s' < install-vault.sh`

## 2026-09-23 — Vault deployed to the Pi and reachable through the tunnel

The service is live. `curl https://sd-chat-tunnel.bid/backup/<uuid>` from
outside returns **401**: the tunnel reached the service and the service refused
an unauthenticated caller, so both halves work. No phone has touched it yet.

### What the deployment actually needed, beyond DEPLOY.md
- **The compose file on the Pi had been merged rather than replaced**, leaving
  two top-level `services:` and two `volumes:` keys —
  `mapping key "services" already defined`. `docker compose config -q` now
  appears in DEPLOY.md as a pre-flight check.
- **Pinned the compose project name** to `sd-chat-vault`. Compose derives it
  from the directory otherwise, so the volume would have been
  `clouflared_vault-data` and would have silently become a different, empty
  volume if the folder were ever renamed. Consequence documented: the old
  project's containers use fixed `container_name`s and must be removed first, or
  the new project collides with *container name is already in use*.
- **Getting the source onto the Pi kept losing files** — first the `Dockerfile`
  (`failed to read dockerfile`), then `src/` (`COPY src ./src`). Fixed properly
  with `sd-chat-vault/install-vault.sh`, generated from the repo so it cannot
  drift: it writes `docker-compose.yml`, `.env.example` and the whole
  `vault-service/` tree, overwrites only those, and leaves an existing `.env`
  alone. Verified by running it into a scratch directory and diffing all eight
  outputs against the originals — byte-for-byte identical. Usable with no file
  copying at all:
  `ssh pi@host 'mkdir -p ~/clouflared && cd ~/clouflared && sh -s' < install-vault.sh`
- **A `listening on 127.0.0.1` log line with `HOST=0.0.0.0` set** turned out to
  be a stale line replayed by `docker compose logs`, not a live misconfiguration
  — an explicit `HOST` always beat the default, even in the original source, so
  a container started with that env could not have logged it. The check that
  settles it regardless of logs is
  `docker compose exec jwks-refresh wget -qO- http://vault-service:8443/healthz`.

### Paths and names, now fixed
The stack lives in `/home/<user>/clouflared/` on the Pi; the volume mounts at
`/opt/sd-chat-vault` **inside the container**. `Dockerfile`, the `VAULT_DIR` /
`JWKS_CACHE_PATH` defaults and `.env.example` were all realigned to that, and
the Dockerfile now creates `/opt/sd-chat-vault/backups` owned by `node` before
the volume mounts over it — without that the named volume comes up root-owned
and the unprivileged process cannot write a single backup. Reasoned, not tested
(no Docker daemon on the Mac), so DEPLOY.md step 6 opens with a writability
probe and the `chown` recovery command.

### `eas.json` — would have shipped a broken build
`EXPO_PUBLIC_VAULT_URL` was in `.env`, which is gitignored, and **EAS excludes
gitignored files from the upload** — which is exactly why every other
`EXPO_PUBLIC_*` var is duplicated into `eas.json`'s `env` blocks. The vault URL
was not, so a build would have shipped it `undefined` and both screens would
have failed with "there is no vault to talk to". Added to the `development` and
`production` profiles. Noted in passing: `preview` has no `env` block at all, so
it gets no Supabase configuration either.

### Not done
The migration has not been confirmed applied (the 401 does not prove it — the
vault never calls Supabase for an unauthenticated request), the app has not been
rebuilt, no device has exercised either screen, scrypt has never run on Hermes,
and ES256 is still in standby with the symmetric secret sitting on the Pi.
See in-progress.md for the ordered pick-up list.

## 2026-09-23 (later) — First real backup stored; the 401 was two compounding faults

`Back up my key` from the APK now succeeds end to end: phone → Cloudflare Tunnel
→ vault → blob on the Pi.

### Why it returned 401 at first
1. **The project signs ES256, not HS256.** Its JWKS publishes exactly one key
   (`alg=ES256`, `kty=EC`), so every token takes the JWKS path and the HS256
   secret on the Pi was never consulted. The earlier plan — "dual-mode now,
   promote ES256 later" — turned out to be describing a promotion that had
   already happened.
2. **The JWKS cache was never written, because the refresher's compose command
   was wrong.** `command: >` kept the surrounding single quotes, and with an
   exec-form `entrypoint: ["/bin/sh","-c"]` the whole loop arrived as one
   argument, so sh treated it as a *command name*:
   `while true; do node dist/jwks-refresh.js ...; done: command not found`.
   The container had been crash-looping since first start.

Together: ES256 token → JWKS path → no cache file → `AuthError` → 401 on every
request. Fixed by unquoting the command in `docker-compose.yml`. The immediate
unblock needed no redeploy at all, since the vault re-reads the cache from disk
on every request: `docker compose exec vault-service node dist/jwks-refresh.js`.

### Diagnostics added, because this was harder to see than it should have been
- **Client** (`VaultBackup.ts`): `describeRefusal()` now reads the response body
  at all three call sites, so the app reports `401 - <the vault's reason>`
  instead of a bare status. It also names the case where the responder was not
  the vault at all (an HTML body), which is what a Cloudflare Access policy in
  front of the tunnel would look like.
- **Service** (`index.ts`): auth refusals are logged with their reason. A 401
  here is never the user's fault, and the person who can fix it is reading the
  Pi's logs, not the phone's screen.
- `install-vault.sh` regenerated so it carries both.

### Consequence for the security item
Since the project is already asymmetric, `SUPABASE_JWT_SECRET` on the Pi is
doing nothing and can simply be deleted from `~/clouflared/.env`. The concern
about the Pi being able to mint `service_role` tokens goes away with it — no
dashboard rotation needed, it was already done.

## 2026-09-23 (session 3) — Planning: replicate Supabase data to the Pi
Planning only, no code changed. Audited what a Supabase → Raspberry Pi
replica would need; the gap list and open decisions are in in-progress.md
under "Supabase → Pi replication".

## 2026-09-23 (session 4) — Diagnosed: a keyless new device can create chats that nobody else can open
Investigation only, no code changed. The user reported: signing in on a new
device with no private key went straight to the chat list, a chat could be
created, the app crashed to the home screen a few seconds later, and the
recovery screen appeared on relaunch. After a vault recovery a second chat
worked on both devices, but the **first** chat would not open on the original
device.

Root cause is two separate defects stacking up; the full write-up and the fix
plan are in in-progress.md under "OPEN — keyless new device creates orphan chats".
1. **The identity-key guard can be skipped.** `app/Bootstrap.tsx` checks the
   biometric flags *before* `verifyIdentityKey`. They are stored per user in
   AsyncStorage, so a new device never has them. Bootstrap therefore routes to
   `EnableBiometric` and returns, and `EnableBiometric` sends the user straight
   to `/tabs/(tabs)/Chat`. The key check never runs on first login on a device.
2. **Minting a conversation key does not fail when there is no private key.**
   `wrapConversationKey` returns `null` when the key is missing, and both
   `createAndDistributeConversationKey` and `createGroupChat` in
   `app/tabs/(tabs)/Chat.tsx` skip writing the row on `null` but still return
   the key, save it on the device and open the room. The result is a
   conversation with a key on that one device and **no wrapped key rows in the
   database**, so no other device or participant can open it.

## 2026-09-24 — Fix: keyless devices can no longer reach the chats or create orphan chats
Implements fixes 1–4 from yesterday's diagnosis (in-progress.md, "Keyless new
device creates orphan chats"). Typechecks: same 22 pre-existing errors as
before (`components/ui`, Deno edge functions), none in files touched here.
**Not run on a device.**

- **Gate order** (`app/Bootstrap.tsx`): `verifyIdentityKey` now runs *before*
  the biometric branch. The Alert + redirect moved into the new
  `utility/securedMessage/IdentityKeyGuard.ts` (`routeToKeyRecovery`), shared
  with the tabs guard.
- **Tabs guard** (`app/tabs/(tabs)/_layout.tsx`): renders nothing until the
  identity key is verified, and sends the user to recovery otherwise. This
  covers the routes that skip Bootstrap: `EnableBiometric`, notification taps,
  direct `router` calls. `EnableBiometric` itself was left unchanged, since the
  guard makes changing it unnecessary.
- **Fail closed** (`secured.ts`): `wrapConversationKey` now throws when there
  is no private key, instead of returning `null`.
- **`Chat.tsx`**
  - New `ensureIdentityKey()`, called before `getOrCreateDM` /
    `createGroupConversation`, so a failure leaves no empty conversation behind.
  - DM: the self row is written first and is required. If it fails, the key is
    thrown away instead of kept locally. A failed recipient row is logged and
    repaired later by the backfill.
  - Group: the creator is now wrapped for too. The member picker never
    included them, so **the creator's own row was always empty**, and a group
    opened only from the creating device's local key. This probably explains
    some of the "legacy group" failures from 2026-09-17. A failed creator row
    now aborts the creation.
  - `handleUserPress`: when this user has no row (`absent`) but the
    conversation already **has messages**, it refuses to create a new key and
    shows an alert. Creating one there was how a conversation got split into
    two keys.
- **Self-heal backfill** (`ConversationKeyResolver.backfillMissingWrappedKeys`):
  runs in the background whenever a key is found while opening a chat. It
  wraps the key for every participant whose row has **no** `wrapped_key`, and
  only when this device's derived public key matches the profile. New
  `conversationAPI.fillMissingConversationKey` adds `.is('wrapped_key', null)`,
  so the database refuses to overwrite a row that is already filled. Also new:
  `getParticipantKeyRows`, `hasMessages`.

## 2026-09-24 (session 2) — Traefik + load-balanced vault replicas (built, not deployed)
Request path is now `cloudflared → traefik:8000 → vault-1 / vault-2 :8443`.
All changes are in `sd-chat-vault/`.

- **`traefik/traefik.yml`** (static): entrypoints `web :8000` (tunnel) and
  `admin :8080` (dashboard + ping); file provider, **no Docker socket**; JSON
  access log that drops every header except `CF-Connecting-IP` / `CF-Ray`, so
  bearer tokens are never logged. No TLS: Cloudflare terminates HTTPS.
- **`traefik/dynamic.yml`**: router ``PathPrefix(`/backup/`)`` → service
  `vault`, which load-balances across `vault-1`/`vault-2` with a `/healthz`
  check every 10s. Middlewares:
  - rate limit, 10/min with burst 5, **keyed on `CF-Connecting-IP`** (behind
    cloudflared every request otherwise shares one source address)
  - 16 KB body cap
  - retry ×2 on connection errors only
  - security headers

  `/healthz` is not routed.
- **`docker-compose.yml`**:
  - The replicas share an `x-vault` anchor. Only `vault-1` builds; the others
    use `image: sd-chat-vault:local` with `pull_policy: never`.
  - Two networks: `edge` (cloudflared, traefik) and `backend` (traefik,
    replicas, jwks-refresh). cloudflared can no longer reach the vault
    directly.
  - Traefik runs as `65534`, `read_only`, `cap_drop: ALL`,
    `no-new-privileges`. Its only port mapping is the dashboard on
    `127.0.0.1:8080`.
- **`vault-service/src/index.ts`**: the write-then-rename temp file is now
  `<id>.b64.<uuid>.tmp` and is removed on failure. With one fixed `.tmp` name,
  two replicas writing the same user at once could make one rename fail with
  ENOENT → 500.
- **`.env.example`**: the `HOST` comment now names Traefik as the caller. No
  new variables.
- **`install-vault.sh`** regenerated with the `traefik/` files. Round-trip
  checked: running it in an empty directory reproduces all 10 files byte for
  byte.
- **`DEPLOY.md`**: the ingress now points at `http://traefik:8000`, and the
  verify steps name the replicas and add in-network `curlimages/curl` checks.
  New sections: "Moving to Traefik…" (migration, `429` check, rollback) and
  "Operating the load balancer" (rolling restart, adding a replica,
  dashboard over SSH). The "no rate limit" note was replaced with the new
  limits, and the single-host limitation is recorded.

Validated with `docker compose config -q` and `tsc` only. There is no Docker
daemon on the Mac, so nothing has actually run.

## 2026-09-24 (session 3) — Traefik deployed on the Pi; two issues found at cutover
- **502 after migrating**: cloudflared logged `lookup vault-service … no such
  host`, because the tunnel ingress still pointed at the removed container.
  Fixed by changing the dashboard Public Hostname service to
  `http://traefik:8000`, as DEPLOY.md's migration step 5 says. Routing through
  Traefik then worked (the next error came from the vault itself).
- **401 `token is HS-signed but no shared secret is configured`**. The app
  sends the real session token (`VaultBackup.ts` → `getSession()`), so **the
  project still signs sessions with the legacy HS256 secret**.
  **Correction to the 2026-09-23 (later) entry:** its claim that "the project
  signs ES256" and that `SUPABASE_JWT_SECRET` "is doing nothing and can simply
  be deleted" was wrong. The JWKS endpoint also lists a key that is only on
  **standby**, and the HS256 secret is symmetric so it never appears there.
  One ES256 key in the JWKS does not show which key is current. The deleted
  secret only started to matter when the migration recreated the containers
  from `.env`.
- **Resolved: confirmed working by the user.** After the 401 fix, backups
  work end to end on the new stack:
  `app → Cloudflare → cloudflared → traefik:8000 → vault-1/vault-2`.
  Not recorded: whether the fix was **restoring `SUPABASE_JWT_SECRET`** or
  **promoting ES256**. See in-progress.md.

## 2026-09-24 (session 4) — Maestro suite wired into GitHub Actions (not yet run)
- New `.github/workflows/maestro-e2e.yml`: `npm ci` → writes `google-services.json` from a secret → `expo prebuild --platform android` → `assembleRelease` (x86_64 only; release bundles JS, so no Metro) → Android API 34 `google_apis` emulator via `reactivecircus/android-emulator-runner` → `.github/scripts/run-maestro.sh`. Triggers: manual (`workflow_dispatch`) and pushes to `main`; not on PRs, because it runs against the real Supabase project. JUnit + screenshots uploaded as the `maestro-results` artifact.
- `run-maestro.sh` runs flows one at a time in a fixed order (they share state), keeps going past failures, and writes a pass/fail summary to the job page.
- New CI-only flows in `maestro/ci/`: `setup-account.yaml` (registers `sdchat-ci-<run_id>-<attempt>@example.com`, skips biometric, lands on Chat) and `teardown-account.yaml` (deletes that account; always runs).
- Left out of CI: `login*.yaml` (dev-client "Downloading…" banner + needs keys already on the device), `send-images`/`send-files`/`create-account-with-picture` (specific gallery files), and the biometric account-creation flow (needs an enrolled fingerprint).

## 2026-09-24 (session 5) — `google-services.json` kept out of git; Maestro suite added to EAS Workflows
- `google-services.json` is now in `.gitignore`. GitHub Actions rebuilds it from the `GOOGLE_SERVICES_JSON_BASE64` secret (base64 of the **whole file**, not just the API key). The Firebase Android key ships inside the APK anyway; it's protected by API-key restrictions in Google Cloud, not by being secret.
- New `app.config.js`: `android.googleServicesFile` = `process.env.GOOGLE_SERVICES_JSON` (EAS file variable), falling back to `./google-services.json`.
- `eas.json` is no longer gitignored (EAS Workflows check the repo out from GitHub, so they need it). The `e2e-test` profile now sets `"environment": "preview"`.
- `.eas/workflows/e2e-test-android.yml` rewritten to run the same flows, in the same order, as `run-maestro.sh`: setup-account → suite → teardown-account. `MAESTRO_EMAIL` = `sdchat-eas-${{ workflow.id }}@example.com`; `MAESTRO_PASSWORD` comes from the preview EAS environment.
- The flows' `${EMAIL}`/`${PASSWORD}` were renamed to `${MAESTRO_EMAIL}`/`${MAESTRO_PASSWORD}`, because Maestro only reads shell variables that start with `MAESTRO_`. `run-maestro.sh` now passes `-e MAESTRO_EMAIL=… -e MAESTRO_PASSWORD=…`. For local runs, use `-e MAESTRO_EMAIL=… -e MAESTRO_PASSWORD=…`.
- Tried to re-run the GitHub workflow from here; failed because `gh` isn't authenticated (401).

## 2026-09-25 (session 6) — GitHub workflow split into `build` and `e2e` jobs
- `maestro-e2e.yml` now has a `build` job (prebuild + `assembleRelease`, uploads the APK as the `app-release-apk` artifact, kept 7 days) and an `e2e` job (`needs: build`; downloads the APK, boots the emulator, runs `run-maestro.sh`). Use "Re-run failed jobs": a test failure reruns only `e2e` against the existing APK; a build failure reruns from the build. Each attempt still gets a fresh CI account (`run_attempt` is in the email).
- Flaky first step fixed: flows did `launchApp` then `assertVisible: "Chat.*"`, which only waits a few seconds, while a cold start on the software-rendered CI emulator (session restore + key check + Supabase fetch) can take longer. That `assertVisible` is now `extendedWaitUntil` (50s) in every flow that opens on Chat. `teardown-account.yaml` now waits for Authentication *or* Chat before its "log in if needed" check, which previously raced the cold start and could skip the login.
- `setup-account.yaml` also failed at its first wait (Authentication screen not seen in 50s); cause unknown because `gh` can't read the run (invalid token). `run-maestro.sh` now saves `adb logcat` to `maestro-results/logcat.txt` so the next failure shows whether the app crashed, hung, or was covered by a system dialog.
- Stale testIDs: commit ccdef5e renamed the locators (`constants/automationLocatorsDataState.ts`), so `users-scroll` and `search` no longer existed in the app. Removed every `assertVisible: { id: "users-scroll" }`; `interactive-users.yaml` (which swipes the list) now uses `user-list`. `login.yaml` now uses `search-input`. The other unmatched IDs in the flows (`ImageView_image`, `icon_check`, `toolbar`, `bottombar_intent_review`) belong to Android's pickers, not the app.
- Chat room controls now have testIDs (from `automationLocatorsDataState.chatScreen`): `message-input`, `send-button`, `emoji-picker-button`, `picture-picker-button`, `files-picker-button`, plus new `edit-chat-room-button` on the room header. The emoji `Picker` now has `native` (emojis rendered as text, so Maestro can find them; added `native` to `types/emoji-mart-native.d.ts`). Chat-room flows switched from "Input Field"/"➤"/emoji text/`88%,7%`/`0%,92%` to these IDs; `send-emojies.yaml` rewritten to search "grimacing" in the picker, tap 😬, send, and wait for the sent 😬. Needs a new APK build (app change).
- CI teardown failed ("Could not delete CI account sdchat-ci-36115308585-1@example.com"): the flow expected the app to still be on Settings, but `launchApp` restarts it onto Chat, so `delete-account-button` was never on screen. Rewritten: wait for Authentication|Chat, log in if signed out, tap Settings, `scrollUntilVisible` the delete button, confirm. That account must be removed by hand in Supabase.
- Open: `run-maestro.sh` passes `MAESTRO_USER="$USER"` for forward-message's target, but nothing sets it, so on the runner it's the OS user `runner`.
- Dark mode switch needed two taps: `Settings.tsx` used `defaultValue={isDarkMode == 'light'}` (inverted, and uncontrolled so it never followed the async-loaded theme). Now `value={isDarkMode === 'dark'}`. `toggle-darkmode.yaml` (one tap per change) was correct; needs a new APK.
- Display name couldn't be changed: the Settings effect re-ran `getProfile()` on every `displayName` change whenever `!avatar || !displayName` (always true without an avatar), putting the old name back on each keystroke. Now the profile loads on `[user?.id, profile]`, the dialog edits a separate `draftDisplayName`, and `updateProfile` checks the returned `error` (it never rejected, so failures showed "success"), then calls `refreshProfile()`. Needs a new APK.

## 2026-09-26 — Fixed: cancelling Forward made the next Send edit the forwarded message
**Repro (user):** send a message → long-press → Forward → tap a recipient once (nothing happens, the input bar looks pushed up) → Cancel → type and send a new message → the forwarded message is edited instead.

**Root cause:** `activeMessage` in `app/tabs/msg/[room_id].tsx` was used for two things: "message whose action menu is open" and "message being edited". `handleSend` treated any non-empty `activeMessage` as edit mode. Long-press sets it, and the Forward dialog's `onClose` (and the Delete dialog's Cancel) never cleared it, so the next send ran the UPDATE path. The first-tap problem came from the open keyboard: the recipient `ScrollView` in `components/ForwardMessage.tsx` used the default `keyboardShouldPersistTaps="never"`, so the first tap only closed the keyboard. `KeyboardAvoidingView` (`behavior="padding"`) then kept stale bottom padding.

**Changes:**
- `[room_id].tsx`: new `editingMessageId` state. It is set only by Edit, used by `handleSend`, and cleared only after a successful edit or through the new "Editing message · Cancel" row above the input (`cancel-edit-message-button`). New `closeMessageActions()` clears the menu selection on every close path: Forward close, Delete Cancel and backdrop close, after send.
- Forward action now calls `Keyboard.dismiss()` and hides the action menu before it opens the dialog.
- `handleForwardMessage` now awaits every recipient (`Promise.all`), so errors reach its `catch`. The `onForward` prop returns the promise, so the dialog shows "Forwarding..." until forwarding finishes.
- `ForwardMessage.tsx`: `keyboardShouldPersistTaps="handled"` on the recipient list.
- New Maestro flow `maestro/forward-cancel-then-send.yaml` (Forward → pick → Cancel → send, and Delete → Cancel → send; checks both messages exist). Added after `forward-message.yaml` in `run-maestro.sh` and `.eas/workflows/e2e-test-android.yml`.

`npx tsc --noEmit`: no errors in the touched files. Not run on a device; needs a new APK.

## 2026-09-26 — Traced which chat each Maestro flow uses (no code changed)
- Went through `run-maestro.sh` up to `interactive-users.yaml`. `send-messages`, `send-emojies`, `send-reaction` and `edit-message` use the DM with the seeded user **"Android Simulator"**. `forward-message` switches to a DM with a second seeded user, **"Testing"** (tapped in the Chat screen's user strip), and forwards to "Android Simulator" from there. The forward does not change screens, so `forward-cancel-then-send`, `delete-message` and `interactive-users` all run in the "Testing" DM.
- Suspected problem: `interactive-users.yaml` checks `"Android Simulator"` on Edit Chat Room. That screen's heading is the room's `displayName`, which would be "Testing" at that point. Not verified on a device.
- `interactive-users.yaml`: fixed `waitforAnimation` → `waitForAnimationToEnd`. The failure at the Edit Chat Room "Android Simulator" check means the flow could open the wrong room without failing earlier: the check after the tap also matched the Chat screen, and the regex tap could hit a neighbouring user-strip item after the swipes. The flow now taps exact text inside `user-list` (`childOf`), waits for `message-input` (20 s), then for "Edit Chat Room" (15 s), and ends by waiting for "Search Messenger". The user removed both "Android Simulator" checks. Not run on a device.

## 2026-09-26 — Fixed: forwarded text messages arrived as ciphertext
- **Root cause:** `forwardTextMessage` in `app/tabs/msg/[room_id].tsx` re-encrypted `messageToForward.content`, which is the source room's ciphertext (the screen only decrypts at render). The recipient decrypted once and saw the old ciphertext.
- **Fix:** decrypt with the current room's key first (`MessageEncryption.decryptMessage`, throwing on failure so an error text is never forwarded). Then get the target key through `getConversationKey`, falling back to `resolveConversationKey` when this device never opened the target chat (this used to crash on `forwardPartyKey!`). The fix never mints a key. Errors go to `handleForwardMessage`'s existing alert.
- Messages forwarded before this fix stay unreadable; they are stored double-encrypted.
- `maestro/forward-message.yaml` now opens the Android Simulator DM after forwarding, checks that "Testing forward message" is readable, then returns to the "Testing" DM for `forward-cancel-then-send.yaml`.
- `npx tsc --noEmit`: no errors in `[room_id].tsx`. Not run on a device; needs a new APK.

## 2026-10-08 — Fixed: every Jest suite failed locally
- `npx jest --ci` failed all 7 suites before any test ran. Two causes:
  - `react-native-css-interop` (pulled in by NativeWind) ships JSX in `dist/`, and it wasn't in the `transformIgnorePatterns` allowlist. Added `nativewind|react-native-css-interop` to the allowlist in `package.json`.
  - `PeerKeyPins.test.ts` mocked `react-native` as only `{ Alert }`. jest-expo's lazy `fetch` polyfill loads `expo-modules-core`, which needs the real `Platform`/`Appearance`. Removed the mock; the test now uses `jest.spyOn(Alert, 'alert')`.
- Result: 7/7 suites, 73/73 tests pass locally.
- Reviewed the workflow: the `unit-test` job in `maestro-e2e.yml` only tests source and doesn't use the APK, but `needs: build` makes it wait for the ~60-min build. Suggested reordering it (not changed yet).
- Added `documentation/testing/README.md`: what each Jest suite checks (mapped to its security item), how to run them, the Jest config gotchas, the Maestro flow order (CI vs. hand-run only), and the CI job layout.

## 2026-10-12
- Fixed `.github/scripts/run-maestro.sh` seed-user check: `SEED_USERS=(Testing Android Simulator)` split into 3 names; now quoted as 2 (`"Testing" "Android Simulator"`), and the space is URL-encoded (`%20`) in the Supabase `in.(...)` filter.
