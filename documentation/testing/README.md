# Testing

## Overview
The project has two layers of tests:

| Layer | Tool | What it covers | Where |
|---|---|---|---|
| Unit | Jest (`jest-expo` preset) | Encryption, key handling, uploads, the session, the copy of chats kept on the phone and what screen readers are given, with Supabase and native modules mocked | `utility/**/__tests__/`, `components/__tests__/` |
| End-to-end | Maestro | The real release APK on an Android emulator, against the real Supabase project | `maestro/*.yaml` |

Performance (crypto timing, render regressions, runtime FPS/CPU/RAM, bundle size) has its own page: [performance.md](performance.md).

Almost every unit suite guards one item from the security hardening work. The header comment in each file names its item (`security #N`).

## Running the tests

```bash
npx jest --watchAll=false        # all unit suites, once
npx jest PeerKeyPins             # one suite, matched by file name
npm test                         # watch mode
```

Jest config is the `"jest"` block in `package.json`. Packages that ship untranspiled code must be listed in `transformIgnorePatterns`. Otherwise the suites fail to load with `SyntaxError: Unexpected token`. That list already includes `react-native-css-interop`, `nativewind`, `react-native-reanimated` and `react-native-worklets`.

**Screens that use Reanimated** (the chat room) also need `jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'))`.

**Mocking `react-native`:** don't replace the whole module with `jest.mock('react-native', () => ({ Alert }))`. jest-expo's setup needs the real `Platform` and `Appearance`. Spy on the single API you need instead, for example `jest.spyOn(Alert, 'alert')`.

## Unit test suites

### `utility/__tests__/handleStorage.test.ts`: attachment upload (security #5)
Checks that `storageAPIs.uploadImageToSupabase` never sends the real filename or file bytes to Supabase. The upload must contain only:
- the encrypted file, stored under a random UUID name with a generic MIME type;
- a descriptor (name, MIME type, per-file key) encrypted with the conversation key.

It also checks that the message row is signed by the sender (security #8c). The SecureStore mock holds an identity key for the test user, because rows can't be signed without one.

### `securedMessage/__tests__/AttachmentEncryption.test.ts`: attachment encryption (security #5)
**File content encryption**
- A large binary file and an empty file both decrypt back to the original.
- Decryption is rejected when the ciphertext or nonce has been tampered with, or when the key is wrong, the wrong size, or paired with a wrong-size nonce.

**Attachment descriptor**
- Opens only with the conversation key it was encrypted with.
- When a message is forwarded, the descriptor is re-encrypted for the target conversation and the plaintext is never exposed along the way.

### `securedMessage/__tests__/Hkdf.test.ts`: HKDF hardening (security #8b)
The old key derivation (plain SHA-512, no HMAC, no salt) was replaced with RFC 5869 HKDF from `@noble/hashes`. Keys already in the database used the old derivation, so the code writes only with the new one but can still read both.
- `hkdfSha512` gives the same output as `@noble/hashes` HKDF, and a different output from the old derivation.
- `unwrapConversationKey` and `ecdhOpen`:
  - open data made with the new derivation **and** data made with the old one;
  - still throw for a wrong key;
  - only ever write using the new derivation;
  - throw their documented error when a payload opens under neither derivation.

### `securedMessage/__tests__/PostQuantum.test.ts`: hybrid post-quantum primitives (#32)
- The size constants match `@noble/post-quantum`.
- ML-KEM and ML-DSA keys derived from the identity secret are deterministic, use the documented HKDF info strings, differ per identity and per info string, and follow a replaced identity key.
- `wrapConversationKeyV2` / `unwrapConversationKeyV2` round-trip. They fail for the wrong recipient, a tampered KEM ciphertext, wrapped key or nonce, a KEM half sealed to someone else, and on the v1 path.
- `hybridSeal` / `hybridOpen` round-trip, fail with another KEM key, a tampered ciphertext or another info string, and don't open with `ecdhOpen`.

Hybrid cases also live in `MessageSigning.test.ts` (both signatures, missing or bad PQ signature, pin time, PQ pins by hash), `PeerKeyPins.test.ts` (v2 rows written, read and refused, no downgrade once a KEM key is pinned, v1 rows still read), `LocalKeyTransfer.test.ts` (proof and check cover the KEM key, v1 QR refused, swapped KEM ciphertext fails) and `RemoteDevicePairing.test.ts` (KEM key in the commitment and check, a swapped KEM key caught, v1 request and missing KEM ciphertext refused). pgTAP: `supabase/tests/pq_columns.test.sql`.

### `securedMessage/__tests__/ScanningKeysImport.test.ts`: scanned-key verification (security #8a)
Before a scanned identity key replaces the one already on the device, `verifyScannedIdentityKey` must check it:
- A key of the wrong length is rejected without any lookup.
- It is accepted if it matches the account's advertised public key, or if the account has no advertised key yet.
- It is rejected if it belongs to a different identity.
- A failed lookup is reported as an error, not silently accepted.
- `MessageEncryption.publicKeyFromSecret` derives the same public key as `nacl.box.keyPair.fromSecretKey`.

### `securedMessage/__tests__/ImportScannedIdentityKey.test.ts`: key import check (security #8a)
Tests `verifyAndImportIdentityKey`, the function `ScanningKeys.tsx` calls before saving a scanned key. The previous suite tests the check itself. This one tests that the caller obeys it: the key is saved only when the check returns `ok`. On a mismatch or a failed lookup, nothing is saved.

### `securedMessage/__tests__/LocalKeyTransfer.test.ts`: encrypted key-transfer QR (security #4)
When a user moves their keys to a new device, the old device shows a QR code. Only the device that entered the pairing code may be able to use it.

**Encrypted QR code**
- It opens only on the device that created the one-time key. It doesn't open on another device (for example, from a photo of the screen) or when no pairing is in progress.
- It is rejected if tampered with, if expired, or if `expiresAt` is missing or `NaN`. It is also rejected if it decrypts correctly but doesn't contain valid JSON.
- Starting a new pairing discards the previous one-time key.

**Other checks**
- `isPairInitPayload` accepts only a well-formed `pair_init` message.
- The key proof (an HMAC over the pairing code) verifies only with the same user, code and key.
- The pairing check is 4 hex characters and stays the same for a given key.
- The issued pairing code can be read only once, and `clearIssuedCode` discards it.
- The old unencrypted QR format is still recognised, so `ScanningKeys` can refuse it.

### `securedMessage/__tests__/PeerKeyPins.test.ts`: trust on first use for contacts' keys (security #7)
The first public key the device sees for a contact is saved ("pinned"). If the contact's key in the database changes later, the device doesn't accept the new key automatically.

- **`PeerKeyPins.checkPeerKey`:** pins the first key, confirms it matches on later checks, flags a change, and keeps pins separate for each local user. It throws if a user ID or contact ID is empty.
- **`resolveConversationKey`:**
  - Pins a first-seen key. If the key differs from the pin, returns `peer_key_changed` and neither caches nor saves the conversation key.
  - Skips the check for keys this device wrapped for itself.
  - Once the user has trusted a changed key, resolves normally.
  - Finds the contact from the conversation when no wrapper is given, and refuses when a changed key can't be traced to any contact.
  - In group chats, treats the creator as a contact only when someone else created the group.
  - If the recorded public key fails to unwrap, tries the wrapper hint and fixes the stored row.
- **`confirmPeerKeyChange`:** shows an alert that can't be dismissed without a choice. Returns `true` when the user trusts the new key and `false` when they cancel.
- **`resolveConversationKeyInteractive`:** if the key hasn't changed, returns the result as is. If it has, asks the user: on confirm it trusts the key and retries, on decline it returns `untrusted`.
- **`backfillMissingWrappedKeys`:** skips contacts whose key changed, and wraps keys normally for pinned or new contacts. Does nothing when no contact is missing a key, or when this device doesn't hold the key the profile advertises.

### `securedMessage/__tests__/MessageSigning.test.ts`: per-sender message signatures (security #8c)
Every member holds the same conversation key, so only the sender's own Ed25519 signature proves who wrote a message.
- **Signing key:** the same identity key always gives the same signing key, and a different identity key gives a different one. A replaced identity key is picked up straight away.
- **Verification:** a message verifies against its sender's key. A message signed by another member (Bob posing as Alice) is `invalid`. Changing any signed field (`id`, `conversation_id`, `sender_id`, `message_type`, `content`, `nonce`, `wrapped_key`, `key_nonce`) makes it `invalid`.
- **Edge cases:**
  - A signed message with no key to check against is `invalid`.
  - Garbage signatures or keys give `invalid` instead of throwing.
  - A missing `message_type` counts as `text`.
  - Signing without an identity key throws.
- **Unsigned (older) messages:** shown normally while no cutoff is set or when created before it. `invalid` when created at or after the cutoff, or with no date.
- **Edit and forward:** an edit is signed again under the same id, and the old signature no longer matches. A forward is signed by the person forwarding. A pre-encryption attachment forwarded as is still verifies with its empty fields left null.
- **Signing pins** (`PeerKeyPins`): first use pins the key, then later checks report `match` or `changed`. A changed key isn't adopted until it's trusted. Signing pins are kept apart from identity-key pins and from other local accounts.

### `push-notification/__tests__/MessageNotification.test.ts`: signatures in notification previews (security #8c)
Tests `senderVerifies`, which runs before a notification shows any text:
- a sender never seen before is pinned from the key the push carries;
- after that, the pin wins over a different key in the push (a server-side swap doesn't verify);
- a signed message with no key is refused;
- your own messages are checked against this device's key;
- unsigned messages pass while no cutoff is set;
- a tampered message is refused.

### `securedMessage/__tests__/chatPreview.test.ts`: chat list previews
- Shows the text, with "You: " before your own.
- Never shows text without the conversation key, for a changed message, or for a sender with no pinned key.
- Names photos, files and empty chats, and copes with rows saved by older app versions.

### `components/__tests__/inputAccessibility.test.tsx`: names of form fields
A field takes its name from `aria-label`, then `accessibilityLabel`, then the placeholder. The wrapper isn't an element itself, and a show/hide button inside it can be reached.

### `components/__tests__/screenReader.test.tsx`: shared accessibility pieces
- `StatusText` is announced once, not on every tick of a countdown.
- A recipient is a checkbox with its checked state.
- "More options" is outside the account card.
- An open dialog hides the screen behind it, and closing it brings the screen back.

### `components/__tests__/chatRoomReading.test.tsx`: the chat room
- With a screen reader on, only the messages on screen are read, from the top down. Without one, the list stays inverted.
- The name in the header opens Chat Info.
- Photo, emoji and file fold into "Access media" while typing and come back when it is pressed. Picking an emoji doesn't fold them. Send is always there.
- An archived chat has no message box and no message menu.

### `components/__tests__/archivedChats.test.tsx`: chats with deleted accounts
- A marked chat is missing from Chats but still saved on the phone. A chat the other person only left shows "Left the chat".
- The archive lists only marked chats, opens one read-only, and deletes one only after confirming.

### `components/__tests__/settings.test.tsx`: Settings and Security & Backup
- Each row is one button with its name, value and hint, and the old Open / Edit / Change buttons and the switch are gone.
- Dark Mode opens three options with the current one checked.
- The password changes only after the current one is checked, and typed passwords are cleared when the dialog closes.

### `components/__tests__/forgotPassword.test.tsx`: the Forgot Password screen
Goes from the email to the login screen, checks what was typed before the code is used, and stays on the step that failed.

### `auth/__tests__/passwordReset.test.ts`: resetting a password
- The client saves no session. A wrong code never touches the password, and a refused password can be retried without a second code.
- An email limit, which only accounts that exist can hit, isn't shown. Being offline is.
- Every session is signed out at the end.

### `session/__tests__/ThemeMode.test.tsx`: theme
Default follows the phone, Light and Dark don't, and the choice is kept for the next launch.

### `utility/__tests__/emojiSearch.test.ts`: emoji search
Name matches come before keyword matches, words match from their start in any order, and the number of results is limited.

### `session/__tests__/OfflineStart.test.tsx`: opening the app without internet
- The app opens with the saved account straight away, without waiting for the session check.
- Offline it stays open, with a valid or an expired login, and the account is still saved for the next launch.
- It signs out when the server rejects the login, when there is no stored session, and when the server ends the session later.
- A saved profile that belongs to another account isn't used.

### `session/__tests__/TokenRefreshDeadlock.test.tsx`: requests after a token refresh
Uses the real Supabase client. Requests must still work after the login token is refreshed. They used to hang because the auth listener awaited a query.

### `localstorage/__tests__/snapshot.test.ts`: chats saved on the phone
Runs against a real SQLite database (`node:sqlite`), so it needs Node 22.13 or newer.
- Reading returns what was saved last, and damaged data counts as nothing saved.
- Accounts never mix, even when a response arrives after a switch.
- Deleting a chat forgets that chat's messages only.

### `localstorage/__tests__/saveRecentChats.test.ts`: saving recent chats
- Saves the 10 most recent chats and skips empty ones.
- Doesn't fetch a chat that is up to date, or one whose key changed.
- Stops at the first failure and works again next time.

### `maestro/scripts/__tests__/inbox.test.js`: test inboxes
- mail.tm is used when it has a domain, testmail.app when it doesn't, and the error says why when neither works.
- The confirmation link and the reset code are read from both kinds of inbox.

## End-to-end tests (Maestro)
Flows live in `maestro/`. `.github/scripts/run-maestro.sh` runs them in a fixed order against the release APK. The flows share state (the signed-in account and the open chat), so the order matters.

Each run:
1. Picks an inbox so the sign-up confirmation email can be read: mail.tm if it has a domain, otherwise testmail.app (free plan: 100 emails a month). testmail.app needs the GitHub secrets `TESTMAIL_NAMESPACE` and `TESTMAIL_API_KEY`; local flows take them as `-e MAESTRO_TESTMAIL_NAMESPACE=… -e MAESTRO_TESTMAIL_API_KEY=…`. CI removes the key from the results before uploading them.
2. Signs up with `maestro/ci/setup-account.yaml`.
3. Runs the flows below. Every flow runs even if an earlier one fails.
4. Always deletes the account with `maestro/ci/teardown-account.yaml`, signing in first if a failed flow left the app signed out.
5. Runs `login-errors`, which wipes the app's data and so has to come after the account is deleted.

The chat flows need two seeded users in the database, **"Android Simulator"** and **"Testing"**. `search-bar` finds the first and checks that the second disappears.

**Run in CI, in this order:** `send-messages`, `send-reaction`, `close-reaction-panel`, `edit-message`, `forward-message`, `forward-cancel-then-send`, `delete-message`, `interactive-users`, `search-bar`, `delete-chat` (also runs `create-group-chat` and `rename-group-chat`), `toggle-darkmode`, `security-backup`, `change-display-name`, `change-password-mismatch`, `change-password`, `forgot-password-form`, `offline-mode`, `sign-out`, `remembered-account`, `login-errors`.

**`change-password`** changes to another password and back, because Supabase refuses the current one. If it stops halfway, the account's password is `MAESTRO_PASSWORD` followed by `-2`.

**`offline-mode`** turns on airplane mode, restarts the app, and checks that the chat list and a saved message show, and that a message that can't be sent stays in the input. Back online, it sends that same text. It always turns airplane mode off, even when it fails. Android only: Maestro can't set airplane mode on iOS. It passes on an emulator with a dev build but hasn't run in CI yet.

**`search-bar`** can't pass when signed in as "Testing": your own account isn't in your chat list.

**`sign-out`** recovers the key from the backup with `MAESTRO_PHRASE` if the device has none.

**Dev builds:** `launchApp` opens the Expo launcher, not the app. Flows need a release APK, or open `starterkitexpo://expo-development-client/?url=…` first.

**Text to match:** on iOS an accessibility label replaces the visible text, and a message includes its sender ("You: Testing message"). Prefer a `testID`. While a dialog is open, the screen behind it is hidden from iOS flows. On Android, Maestro still lists it; `uiautomator dump --compressed` shows what TalkBack can reach.

**Run by hand only:**

| Flow | Why it isn't in CI |
|---|---|
| `login`, `login-ios` | Need a dev-client build and an account whose keys are already on the device |
| `send-images`, `send-files`, `create-account-with-picture` | Pick specific files from the device gallery |
| `create-account-without-picutre-enable-biometric-authentication` | Needs an enrolled fingerprint |
| `forgot-password` | Sends one more email and changes the password. Needs the new email template and `MAESTRO_NEW_PASSWORD` |
| `signup-unconfirmed`, `delete-account` | Create extra temporary accounts |
| `backup-key`, `recover-key-from-backup`, `pairing-code-verify`, `pairing-code-cancel`, `pairing-code-lockout` | Not added to `run-maestro.sh` yet |

Results (JUnit XML, screenshots, `logcat.txt`) are written to `maestro-results/`. CI uploads that folder as the `maestro-results` artifact.

## CI
`.github/workflows/maestro-e2e.yml` runs on pushes to `main` (except doc-only changes) and can also be started by hand. It has four jobs:

| Job | What it does |
|---|---|
| `build` | Runs `expo prebuild` and builds the x86_64 release APK, then uploads it as an artifact |
| `unit-test` | Runs `npx jest --ci` on the source code. Doesn't use the APK |
| `perf` | Runs alongside `unit-test`: crypto bench, Reassure render comparison and bundle size, written to the job summary. Report only (see [performance.md](performance.md#ci)) |
| `e2e` | Waits for the three jobs above, then installs the APK on an emulator and runs `run-maestro.sh`. That script runs a Flashlight perf pass after account setup and before the flows |

A failing unit test, or a crash in `perf`, stops `e2e` from running. A slower perf number doesn't.
