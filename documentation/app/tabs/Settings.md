# Settings Tab

**Source:** [`app/tabs/(tabs)/Settings.tsx`](../../../app/tabs/(tabs)/Settings.tsx)

## Overview
The Settings tab allows users to manage their profile, account settings, and authentication preferences. It provides functionality to update display name, change password, update avatar, and manage account deletion.

## Features

### Profile Management
One card, split 1/3 photo and 2/3 display name. Each half is its own button (`avatar-image`, `edit-display-name-button`).
- **Display Name**: Shown beside the photo. Tap it to edit
- **Avatar Management**: 
  - View current avatar
  - Upload new avatar from photo library
  - Take new photo with camera
  - Automatic image resizing and optimization

### Rows
Each setting is a `SettingsRow` ([`components/SettingsRow.tsx`](../../../components/SettingsRow.tsx)): the whole card is one button with an arrow. Screen readers hear the name, the current value and a hint that says what it does.

| Row | testID | Value | Opens |
|---|---|---|---|
| Security & Backup | `security-backup-button` | | [`SecurityBackup`](managekeys/SecurityBackup.md) |
| Archived chats | `archived-chats-button` | | [`ArchivedChats`](ArchivedChats.md) |
| Dark Mode | `dark-mode-button` | Default, Light or Dark | Theme sheet |
| Password | `change-password-button` | Dots, read as "Hidden" | Dialog |

Delete Account, Switch Account and Sign Out stay separate buttons.

### Dark Mode
A sheet with three options (`theme-option-system`, `-light`, `-dark`), read as radio buttons:
- **Default** follows the phone, also while the app is open. Used when nothing was ever chosen.
- **Light** and **Dark** ignore the phone.

The choice is kept on the phone (`setThemeMode()` in `SessionProvider`).

### Account Security
- **Password Change**: checks the current password first, then sets the new one. A forgotten password is reset from the [login screen](../ForgotPassword.md)
- **Account Deletion**: Permanently delete user account and all associated data

### Authentication
- **Sign Out**: Logs out through Supabase, removes cached `user` and `profile` entries, and redirects to `/`.

## Key Components

### State Management
- `avatar`: Current avatar URL
- `displayName`: Current display name
- `draftDisplayName`: Name being typed in the dialog
- `currentPassword`, `newPassword`, `confirmPassword`: Password dialog inputs
- `activeDialog`: Which dialog is open: `'displayName'`, `'password'`, `'deleteAccount'` or `null`
- `showActionsheet`, `showThemeSheet`: Which sheet is open
- `loading`: Loading state for async operations
- `successMessage`: Success line, shown for 3 s and announced to screen readers (`StatusText`)

### Key Functions

#### `updateProfile()`
Updates the display name through `profileAPI.updateProfile()` and shows a temporary success message.

#### `updatePassword(currentPassword, newPassword, confirmPassword)`
Updates user password.
- Validates password match
- Checks the current password by signing in with it (`verifyAccountPassword`)
- Checks the new one: sign-up rules, then known breaches (`newPasswordProblem`)
- Calls `authAPI.updatePassword()`. Supabase refuses the password the account already has, and signs out the other devices
- Shows success/error alerts
- Handles errors gracefully

#### `handleDeleteAccount()`
Deletes the avatar when present, removes the local encryption private key, calls `authAPI.deleteAccount()`, then redirects to `/`. Backend cleanup is owned by the API/database layer.

#### `pickImage()`
Opens image picker to select photo from gallery.
- Requests media library permissions
- Resizes image for optimization
- Uploads to Supabase storage
- Updates avatar URL in profile

#### `takePicture()`
Opens camera to take new photo.
- Requests camera permissions
- Resizes image for optimization
- Uploads to Supabase storage
- Updates avatar URL in profile

## Image Handling

### Image Processing
- **Resizing**: Images are automatically resized to 128px width
- **Compression**: Images are compressed to 70% quality
- **Format**: Converted to JPEG format
- **Storage**: Uploaded to Supabase `avatars` bucket

### Avatar Storage
- **Path Structure**: `avatars/{userId}/{timestamp}-{filename}`
- **URL Expiration**: Determined by the storage helper
- **Cleanup**: Existing profile-file records are updated when possible

## Dialogs & Modals

### Display Name Dialog
- Input field for new display name
- Save and Cancel buttons
- Loading state during save

### Password Dialog
- Three input fields (current password, new password and confirmation)
- Secure text entry
- Validation for password match
- Closing it clears what was typed
- Update and Cancel buttons

### Delete Account Dialog
- Titled "Delete account?", with a warning about permanent deletion
- **Cancel** and a red **Delete** button. Delete then asks the user to confirm it's them

### Avatar Actionsheet
- "Take Photo" option (opens camera)
- "Select from album" option (opens gallery)
- Bottom sheet UI component

## Security Features

### Encryption Key Management
- **Private Key Deletion**: When account is deleted, the user's encryption private key is removed from secure storage
- **Data Cleanup**: This account's keys and saved chats are removed from the phone

### Account Deletion Process
`deleteAccountAndLocalData()` in `utility/account/deleteAccount.ts`:
1. Deletes the avatar and the key backup, while the session still works.
2. Calls the `delete-account` Edge Function, which deletes the profile, the auth user and this account's conversation records.
3. Removes this account's keys, saved chats, PIN and login card from the phone.

This account's messages are deleted with its profile. The other people keep their chats and their own messages; a 1-1 chat moves to their [Archived chats](ArchivedChats.md). Attachment files stay on the server, encrypted, and this account's keys are gone.

## Error Handling
- **Alert Dialogs**: Shows error alerts for failed operations
- **Loading States**: Displays loading indicators during async operations
- **Success Messages**: Shows success notifications for completed operations
- **Try-Catch Blocks**: Comprehensive error handling for all async operations

## Dependencies
- `expo-router`: Navigation
- `expo-image-picker`: Image selection and camera access
- `@/utility/messages`: API functions (authAPI, profileAPI)
- `@/utility/handleStorage`: Storage operations
- `@/utility/session/SessionProvider`: Session and theme context
- `@/utility/securedMessage/secured`: Encryption utilities
- `@supabase/supabase-js`: Supabase client
- `@react-native-async-storage/async-storage`: Local storage

## UI Components Used
- `ScrollView`: Scrollable container
- `Box`, `VStack`, `HStack`: Layout components
- `Heading`, `Text`: Text components
- `Button`, `ButtonText`: Buttons
- `Input`, `InputField`: Input fields
- `Avatar`, `AvatarFallbackText`, `AvatarImage`: Avatar display
- `StatusText`: Success message
- `AlertDialog`: Modal dialogs
- `Actionsheet`: Bottom sheets for the avatar and the theme
- `SettingsRow`: A setting as one button
- `Spinner`: Loading indicator
- `Pressable`: Touchable components
