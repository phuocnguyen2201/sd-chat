# Security & Backup Screen

**Source:** [`app/tabs/managekeys/SecurityBackup.tsx`](../../../../app/tabs/managekeys/SecurityBackup.tsx)
**Route:** `/tabs/managekeys/SecurityBackup` (stack title "Security & Backup", registered in `app/tabs/_layout.tsx`)

## Overview
Opened from Settings (the "Security & Backup" row, testID `security-backup-button`). It groups the three security options that used to sit directly on the Settings screen.

## Options
Each option is a `SettingsRow`: the whole card is one button, with a hint for screen readers.

| Option | testID | Action |
|---|---|---|
| Key Management | `manage-keys-button` | Pushes `/tabs/managekeys/ManageKeys` (share, receive, back up keys). |
| Biometric Authentication | `manage-biometrics-button` | Pushes `/tabs/managekeys/EnableBiometric` with `previousScreen: 'setting'`, so it does not redirect to Chat afterwards. |
| App PIN | `manage-app-pin-button` | Runs `managePin()` from `useConfirmIdentity`; shows "App PIN saved" for 3 s when changed. |

## State
- `hasAppPin`: from `AppPin.hasPin(user.id)` on mount and after `managePin()`; shown as Set / Not set.
- `successMessage`: the green banner after a PIN change, announced to screen readers (`StatusText`).

## Tests
Maestro `subflows/open-manage-keys.yaml` goes Settings → `security-backup-button` → `manage-keys-button`. `security-backup.yaml` checks all three rows. Jest: `components/__tests__/settings.test.tsx`.
