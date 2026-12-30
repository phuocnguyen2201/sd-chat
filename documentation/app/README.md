# App Documentation

This folder documents the current Expo Router application under `app/`.

## Startup and navigation

- [`index.tsx`](../../app/index.tsx) renders [`Bootstrap.tsx`](../../app/Bootstrap.tsx) at the root route. It doesn't redirect: when Android reopened the app after Back, the redirect could fire before the router was ready and leave a blank screen.
- [`Bootstrap.tsx`](Bootstrap.md) waits for `SessionProvider` to restore the account, initializes push notifications for authenticated users, and selects the next route.
- [`login.tsx`](../../app/login.tsx) handles sign-in and registration. It returns to `Bootstrap` after sign-in. Registration requires a confirmed email. The link opens the browser page in [`confirm-page/`](../confirm-page/README.md), and the user logs in afterwards. There is no deep link back into the app. Sign-up checks the email format and the password policy, shows the same message whether or not the email already exists, and offers **Resend confirmation email** (60 s cooldown) after sign-up or after an `email_not_confirmed` login.
- [`ForgotPassword.tsx`](ForgotPassword.md) resets a password with an emailed code, then returns to `login.tsx`.
- [`CompleteProfile.tsx`](../../app/CompleteProfile.tsx) collects the required display name and optional avatar.
- [`tabs/_layout.tsx`](../../app/tabs/_layout.tsx) registers the chat, message, and key-management stack routes.

## Route map

| Route | Source | Purpose |
| --- | --- | --- |
| `/` | `index.tsx` | Renders the startup bootstrap |
| `/Bootstrap` | `Bootstrap.tsx` | Startup gate: routes the user once the session is restored |
| `/login` | `login.tsx` | Sign in or register |
| `/ForgotPassword` | `ForgotPassword.tsx` | Reset a password with an emailed code |
| `/CompleteProfile` | `CompleteProfile.tsx` | Complete display name and avatar |
| `/tabs/(tabs)/Chat` | `tabs/(tabs)/Chat.tsx` | Search users, open chats, and create groups |
| `/tabs/(tabs)/Settings` | `tabs/(tabs)/Settings.tsx` | Profile, account, theme, and security settings |
| `/tabs/ArchivedChats` | `tabs/ArchivedChats.tsx` | Chats with deleted accounts: read or delete |
| `/tabs/msg/[room_id]` | `tabs/msg/[room_id].tsx` | Encrypted conversation room |
| `/tabs/msg/ChatRoomEditing` | `tabs/msg/ChatRoomEditing.tsx` | Chat Info: shared images and files, group details |
| `/tabs/managekeys/SecurityBackup` | `tabs/managekeys/SecurityBackup.tsx` | Keys, biometrics and app PIN |
| `/tabs/managekeys/EnableBiometric` | `tabs/managekeys/EnableBiometric.tsx` | Enable or skip biometric setup |
| `/tabs/managekeys/BiometricAuthentication` | `tabs/managekeys/BiometricAuthentication.tsx` | Authenticate before key management |
| `/tabs/managekeys/ManageKeys` | `tabs/managekeys/ManageKeys.tsx` | Hub screen; generates the key-sync QR after the pairing code is verified |
| `/tabs/managekeys/PairingCode` | `tabs/managekeys/PairingCode.tsx` | Old device: show a 4-digit same-room pairing code |
| `/tabs/managekeys/EnterPairingCode` | `tabs/managekeys/EnterPairingCode.tsx` | New device: enter that code |
| `/tabs/managekeys/ScanningKeys` | `tabs/managekeys/ScanningKeys.tsx` | Scan and import a key QR payload |
| `/tabs/managekeys/BackupKey` | `tabs/managekeys/BackupKey.tsx` | Seal the identity key behind a passphrase and upload it to the vault |
| `/tabs/managekeys/RecoverKey` | `tabs/managekeys/RecoverKey.tsx` | Recover the identity key from the vault when no device is left to pair with |

## Authenticated startup flow

1. The root route renders `Bootstrap`.
2. `SessionProvider` opens with the account saved at the last launch, then checks the session with Supabase in the background. With no saved account, it waits for that check.
3. No authenticated user routes to `/login`.
4. An authenticated user without `profile.displayname` routes to `/CompleteProfile`.
5. If this device's identity key is missing or doesn't match the account, the user goes to key recovery.
6. A profile-complete user without a skip flag or enabled Touch ID/Face ID routes to `/tabs/managekeys/EnableBiometric`.
7. Otherwise the user routes to `/tabs/(tabs)/Chat`.

Push notification registration and notification response handling are centralized in `Bootstrap`; the chat screen refreshes its conversation list when a notification is received.

## Offline mode

The app is **read-only without internet**. Supabase stays the source of truth; the phone keeps a copy to show first.

| Part | Behaviour |
| --- | --- |
| Startup | Opens with the saved account. A network error never signs the user out; a login the server rejects does. |
| Chat list | Shows the saved list, then the server's. |
| Chats | Shows the newest 25 messages of every chat that was opened, plus the 10 most recent chats, then the server's copy. |
| Sending, editing, deleting | Needs internet. A message that can't be sent stays in the input box. |
| Photos and files | Not saved. They need internet. |
| Reconnecting | The list and the open chat reload without a restart. |

Messages are saved exactly as Supabase sends them, so they stay encrypted on the phone. Keys stay in SecureStore. Each account has its own database file. Code: `utility/localstorage/` (see [utility](../utility/README.md#localstoragesnapshotts)).

## Shared implementation boundaries

- Session, theme, current conversation, and conversation-key state live in `utility/session/SessionProvider`.
- Authentication, profile, conversation, message, and reaction calls are exposed by `utility/messages`.
- The copy of chats and messages kept on the phone is in `utility/localstorage`.
- Message encryption uses `utility/securedMessage/secured`; conversation keys are cached by `ConversationKeyManager`.
- Device-to-device key sync gates `ManageKeys`/`ScanningKeys` behind a same-room 4-digit code (`PairingCode`/`EnterPairingCode`, `utility/securedMessage/LocalPairingCode`). The new device sends a one-time public key with the code, and the old device shows a key QR **sealed to that key** (`KeySyncPayload` + `DevicePairing` + `LocalKeyTransfer`). A separate, not-yet-wired server-relayed transport (`RemoteDevicePairing`, `DeviceIdentity`) also exists. See `tabs/managekeys/ManageKeys.md`, `PairingCode.md`, `EnterPairingCode.md`, `ScanningKeys.md`, and `documentation/supabase/README.md`.
- A second, independent recovery path stores the identity key encrypted at rest on a self-hosted vault (`utility/securedMessage/VaultBackup.ts`, `tabs/managekeys/BackupKey.tsx`, `RecoverKey.tsx`). Unlike pairing it needs no second device, but it needs the user to remember a recovery passphrase. See `tabs/managekeys/BackupKey.md`, `RecoverKey.md`, and `sd-chat-vault/DEPLOY.md`.
- Avatars and message/group files use `utility/handleStorage`.
- Accessibility: `components/StatusText` for error and success lines, `utility/announce` for things not on screen, and dialogs that hide the screen behind them from screen readers (`utility/overlayAccessibility`). Rules for new screens are in the [accessibility audit](../accessibility/accessibility-audit.md#for-new-screens).
- Gluestack UI primitives are under `components/ui`; `components/QrScannerView` is a shared camera/permission component used by the key-management screens.

## Current caveats

- During development, Metro crashes when a Tailwind class that wasn't used before is added while it runs (`react-native-css-interop` calls Metro with an old event shape). Restart `npx expo start`; the class then works.
- If the app is reinstalled between sign-up and the first login (after confirming), the private key generated at sign-up is lost. No messages exist yet, so there is nothing to recover, but the account's `public_key` no longer matches any device. It's tracked in `in-progress.md`.
- The app currently has `Chat` and `Settings` bottom tabs; key-management and message screens are stack routes.
- The key-sync QR is sealed to the receiving device's one-time key (since 2026-09-28; it was plaintext from 2026-09-16). Old app versions can't pair with new ones: the server refuses a code without the key fields, and the scanner refuses plaintext QRs. The QR holds roughly 20 conversations; beyond that, use the vault backup. See `tabs/managekeys/ManageKeys.md`.
- A second, server-relayed pairing transport exists (`device-pairing` Supabase Edge Function + `RemoteDevicePairing.ts`, for syncing devices that aren't physically together) but has no screen wired to it yet — only the local QR flow is reachable from the UI today.
- There is still no true multi-device identity model: `generateKeyPair()` only runs once, at sign-up (`login.tsx`), and its private key never leaves that device automatically. Every additional device must obtain that same private key through one of the pairing flows above before it can decrypt anything — this is not an optional backup feature, it's required onboarding for any device beyond the first.
- **The key vault is built but has never run on a device** (2026-09-22). The client, the service and its Docker deployment are all in place and typecheck/build clean, and the service was smoke-tested locally in both JWT modes — but the `key_backups` migration is not applied, the Pi is not deployed, and no phone has exercised either screen. Until that happens, QR pairing remains the only recovery path that has actually worked. See `in-progress.md`.
- **The key-sync QR's rendering props are load-bearing** (fixed 2026-09-17): `quietZone`, a white background behind the code, and a large enough `size` are all required for it to be scannable at all — `react-native-qrcode-svg` defaults `quietZone` to `0`, which silently produces a code no scanner can decode while still looking correct on screen. It failed only in dark mode. See the "QR rendering requirements" section in `tabs/managekeys/ManageKeys.md` before changing anything about that QR.
