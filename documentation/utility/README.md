# Utility Folder

## Overview
The `utility` folder contains core business logic, API integrations, helper functions, and shared utilities used throughout the application. It's organized into subdirectories by functionality.

## Structure

```
utility/
├── connection.ts                    # Supabase client configuration
├── handleStorage.ts                 # File and image storage operations
├── messages.ts                      # API functions for all database operations
├── announce.ts                      # Says a message through VoiceOver / TalkBack
├── overlayAccessibility.ts          # Hides the screen behind dialogs from screen readers, moves focus, tells if one is on
├── leaveChat.ts                     # Leaves a chat and removes its key and messages from the phone
├── shortTime.ts                     # Time of a message from today, or the date of an older one
├── emojiSearch.ts                   # Emoji search over constants/emojis.json (generated from emojibase-data 18, MIT)
├── auth/
│   ├── passwordReset.ts             # Forgot password: emailed code, then a new password
│   ├── passwordPolicy.ts            # Rules for a new password, then the breach check
│   └── verifyAccountPassword.ts     # Checks the signed-in account's password
├── push-notification/
│   ├── push-Notification.ts         # Push notification registration and management
│   └── MessageNotification.ts       # Android data-only pushes: decrypt, check the sender signature, show
├── securedMessage/
│   ├── secured.ts                   # Message encryption/decryption, ephemeral ECDH sealing
│   ├── ConversationKeyManagement.ts # Conversation key caching and storage
│   ├── KeySyncPayload.ts            # Shared "gather this device's keys" payload builder
│   ├── DevicePairing.ts             # Sealed local key QR: one-time key pair, seal / open
│   ├── LocalKeyTransfer.ts          # Key proof (HMAC over the pairing code), pairing check, issued-code holder
│   ├── DevicePairingFunctionClient.ts # Shared caller for the device-pairing Edge Function
│   ├── LocalPairingCode.ts          # Client for the same-room 4-digit pairing-code gate
│   ├── RemoteDevicePairing.ts       # Server-relayed device-pairing client (device-pairing Edge Function)
│   ├── DeviceIdentity.ts            # Stable per-install device id + `devices` row registration
│   ├── ConversationKeyResolver.ts   # Finds or unwraps a conversation's key, with fallback candidates
│   ├── PeerKeyPins.ts               # Trust-on-first-use pins for peers' identity, signing and PQ keys
│   ├── PqKeys.ts                    # ML-KEM-1024 / ML-DSA-87 derivation, sizes, hybrid combiner
│   ├── MessageSigning.ts            # Per-sender Ed25519 message signatures (security #8c)
│   ├── chatPreview.ts               # Decrypted last message for the chat list
│   ├── SenderSigningKeys.ts         # Publishes this user's signing key, looks up and pins senders' keys
│   └── VaultBackup.ts               # Passphrase-sealed identity-key backup and recovery (the vault)
├── localstorage/
│   ├── snapshot.ts                  # Per-account SQLite copy of the chat list and messages
│   └── saveRecentChats.ts           # Saves the 10 most recent chats in the background
├── session/
│   └── SessionProvider.tsx          # Session, profile, theme, and conversation-key context
└── types/
    ├── supabse.ts                   # Supabase database types
    └── user.ts                      # User, profile, and device-pairing payload types
```

## Core Modules

### `connection.ts`
**Purpose**: Initializes and exports the Supabase client instance.

**Features**:
- Creates Supabase client with environment variables
- Configures authentication with AsyncStorage
- Enables auto-refresh tokens
- Persists sessions
- Uses process lock for concurrent request handling

**Exports**:
- `supabase`: Configured Supabase client instance

**Dependencies**:
- `@supabase/supabase-js`
- `@react-native-async-storage/async-storage`
- `react-native-url-polyfill`

### `messages.ts`
**Purpose**: Centralized API layer for all database operations.

**Modules**:

#### `authAPI`
Authentication and user management:
- `signUp()`: Register new user with email, password, and public key
- `signIn()`: Authenticate user with email and password
- `signOut()`: Sign out current user
- `getCurrentUser()`: Get current authenticated user
- `getProfileUser()`: Get user profile by ID
- `updatePassword()`: Update user password
- `deleteAccount()`: Permanently delete user account and all data

#### `profileAPI`
User profile operations:
- `getProfile()`: Get profile by user ID
- `createProfile()`: Create new user profile
- `updateProfile()`: Update profile fields (displayname, avatar_url)
- `getAllProfiles({ search, limit })`: Get user profiles (excluding current user), optionally filtered by name and limited in number

#### `conversationAPI`
Conversation management:
- `getOrCreateDM()`: Get or create direct message conversation
- `verifyDMConversation()`: Check if DM exists between two users
- `getConversations()`: Get all conversations with participants and the last message, including what is needed to decrypt it and check its Ed25519 signature (not `pq_signature`, about 6 KB)
- `createGroupConversation()`: Create group conversation with multiple participants
- `storeConversationKey()`: Store encrypted conversation key
- `getWrappedKeyRecipient()`: Get wrapped key for recipient
- `getWrappedKeyCurrent()`: Get wrapped key for current user
- `leaveConversation(conversationId, userId)`: Deletes the current user's own `conversation_participants` row only — removes the chat from their list without touching the other participant's copy or message history (not a delete-for-everyone). Screens call it through [`leaveChat()`](#leavechatts).

#### `messageAPI`
Message operations:
- `sendMessage()`: Send message to conversation
- `getMessages()`: Get messages with pagination
- `markMessagesAsRead()`: Mark messages as read

#### `realtimeAPI`
Real-time subscriptions:
- `subscribeToMessages()`: Subscribe to new messages in conversation
- `subscribeToConversations()`: Subscribe to new conversations, renames, avatar changes and chats that get archived (`peer_deleted_at`). `onConnectionChange(connected)` reports when realtime connects or drops, so the caller can load what it missed
- `subscribeToConversationRow()`: Subscribe to one conversation's name and avatar

#### `channelsAndUsersAPI`
Combined data fetching:
- `getChannelsAndUsers()`: Get both conversations and users in one call

**Helper Functions**:
- `getUserDisplayName()`: Get display name from profile with fallback

### `handleStorage.ts`
**Purpose**: Handles file uploads, image processing, and storage operations.

**Storage Buckets**:
- `storage-msg`: Message images
- `chat-files`: File attachments
- `avatars`: User avatars

**`storageAPIs`**:
- `uploadImageToSupabase()`: Upload image to messages bucket, create signed URL, insert a signed message row
- `uploadFileToSupabase()`: Upload file to files bucket, create signed URL, insert a signed message row
- `uploadAvatarToSupabase()`: Upload avatar, delete old avatar, update profile
- `resizedImage()`: Resize and compress image (128px width, 70% quality, JPEG)
- `deleteAvatarFromSupabase()`: Delete user's avatar from storage

**`handleDeviceFilePath`**:
- `pickImageFromAlbumOrGallery()`: Request permissions and open image picker
- `takePicture()`: Request camera permissions and open camera

**Features**:
- Automatic image resizing and compression
- Signed URL generation with expiration
- Old file cleanup before upload
- Permission handling for camera and gallery

### `push-notification/push-Notification.ts`
**Purpose**: Manages push notification registration and token storage.

**Functions**:
- `registerForPushNotificationsAsync()`: 
  - Requests notification permissions
  - Creates notification channel (Android)
  - Gets Expo push token
  - Returns token string
- `savePushTokenToDatabase()`: 
  - Saves FCM token to user profile
  - Skips if token already exists
- `verifyPushTokenInDatabase()`: 
  - Checks if user has FCM token in profile
  - Returns boolean

**Features**:
- Platform-specific channel setup (Android)
- Permission handling
- Token persistence in database
- Duplicate token prevention

### `securedMessage/secured.ts`
**Purpose**: End-to-end message encryption using ChaCha20-Poly1305.

**Class**: `MessageEncryption`

**Key Features**:
- **Algorithm**: ChaCha20-Poly1305 (AEAD encryption)
- **Key Size**: 32 bytes (256 bits)
- **Nonce Size**: 12 bytes

**Methods**:

#### Encryption
- `encryptMessage()`: Encrypts text message with conversation key
  - Generates unique message key
  - Encrypts message with message key
  - Wraps message key with conversation key
  - Returns ciphertext, nonces, and wrapped key

#### Decryption
- `decryptMessage()`: Decrypts encrypted message
  - Unwraps message key
  - Decrypts message
  - Returns plaintext

#### Key Management
- `generateKeyPair()`: Generates the account's identity key pair (X25519 via tweetnacl `box`), once, at sign-up
  - Stores private key in secure storage
  - Returns public key for database
- `createConversationKey()`: Generates random 32-byte conversation key
- `wrapConversationKey()`: Wraps conversation key with recipient's public key
  - Uses ECDH (Elliptic Curve Diffie-Hellman)
  - Uses HKDF for key derivation
  - Returns wrapped key and nonce
- `unwrapConversationKey()`: Unwraps conversation key using private key
  - Uses ECDH to derive shared secret
  - Uses HKDF for key derivation
  - Returns conversation key
- `wrapConversationKeyV2(conversationKey, recipientPublicKey, recipientKemPublicKey, userId)` / `unwrapConversationKeyV2(wrappedKey, nonce, kemCiphertext, otherPartyPublicKey, userId)`: the hybrid (v2) wrap. X25519 as in v1, plus an ML-KEM-1024 encapsulation to the recipient's KEM key, combined by `PqKeys.hybridKey` (HKDF-SHA512 over `ss_x || ss_k || ct || kem_pk`, info `conversation-key-wrap-v2-hybrid`). A v2 row never opens on the v1 path. Callers go through `wrapConversationKeyFor` (ConversationKeyResolver.ts), which picks the version.
- `ownKemKeyPair(userId)` / `ownPqSigningKeyPair(userId)`: the ML-KEM-1024 and ML-DSA-87 pairs derived from the identity key (see `PqKeys.ts`), cached per user and re-derived when the identity key changes.

#### Ephemeral pairing (device-to-device key sync)
Added for the QR and server-relayed device-pairing flows — a lower-level, transport-agnostic building block distinct from `wrapConversationKey`'s use of the account's long-lived identity key:
- `generateEphemeralKeyPair()`: generates a throwaway X25519 key pair that only ever lives in memory (never written to secure storage)
- `ecdhSeal(plaintext, recipientPublicKey, senderSecretKey, info)`: ECDH → HKDF-SHA512 (domain-separated by `info`) → ChaCha20-Poly1305; returns `{ ciphertext, nonce }`
- `ecdhOpen(ciphertext, nonce, senderPublicKey, recipientSecretKey, info)`: inverse of `ecdhSeal`; throws if the keys/`info` don't match or the AEAD tag fails to verify
- `generateEphemeralKemKeyPair()`: a throwaway ML-KEM-1024 pair, memory only
- `hybridSeal(plaintext, recipientPublicKey, recipientKemPublicKey, senderSecretKey, info)` / `hybridOpen(ciphertext, nonce, kemCiphertext, senderPublicKey, recipientSecretKey, recipientKem, info)`: the hybrid versions used by both pairing flows, derived with `<info>-v2-hybrid`. Returns / takes the KEM ciphertext next to `{ ciphertext, nonce }`.

### `securedMessage/PqKeys.ts`
**Purpose**: The post-quantum half of every public-key operation (see `documentation/pqc-remediation.md`). Algorithms and sizes live here in one place: `KEM` = ML-KEM-1024 (public key and ciphertext 1568 bytes), `DSA` = ML-DSA-87 (public key 2592, signature 4627), from `@noble/post-quantum`.
- `deriveKemKeyPair(identitySecret)` / `deriveDsaKeyPair(identitySecret)`: deterministic, from the 32-byte X25519 identity secret via HKDF-SHA512 (`sd-chat/kem-mlkem1024/v1`, 64-byte seed; `sd-chat/signing-mldsa87/v1`, 32-byte seed). Nothing new is stored: pairing, the key QR and vault backup already carry the identity secret.
- `hybridKey(ss_x, ss_k, ct, kem_pk, info)`: the combiner. Secure if either X25519 or ML-KEM is.

#### Utilities
- `bytesToBase64()`: Converts Uint8Array to base64 string
- `base64ToBytes()`: Converts base64 string to Uint8Array
- `deletePrivateKey()`: Removes private key from secure storage
- `hkdfSha512()`: HKDF key derivation function

**Security Features**:
- Private keys stored in device secure storage
- Key wrapping for secure key exchange
- Unique nonces for each encryption
- Authentication tags prevent tampering
- Zeroing sensitive buffers

### `securedMessage/ConversationKeyManagement.ts`
**Purpose**: Manages conversation encryption keys with caching.

**Class**: `ConversationKeyManager`

**Features**:
- **In-Memory Cache**: Fast access to frequently used keys
- **Secure Storage**: Persistent key storage on device
- **Base64 Conversion**: Supports both Uint8Array and base64 formats

**Methods**:
- `getKey()`: Get key as Uint8Array (checks cache, then storage)
- `get()`: Get key as base64 string (for router params)
- `setConversationKey()`: Store key in cache and secure storage
- `makeKey()`: Generate storage key from conversation ID (SHA256 hash)
- `clear()`: Clear cache (optionally for specific conversation)

**Storage**:
- Keys stored with prefix `ck_` + SHA256 hash of conversation ID
- Uses expo-secure-store for secure storage
- Cache improves performance for repeated access

### `securedMessage/KeySyncPayload.ts`
**Purpose**: Builds the payload an already-synced device hands to a new device during pairing: the account's private key plus every conversation key this device holds.

**Export**: `buildKeySyncPayload(userId)` → `Promise<KeyObject | null>`
- Returns `null` when this device has no private key yet (nothing to share).
- Reads conversation keys via `ConversationKeyManager`, private key via `MessageEncryption.getPrivateKey()`.
- Shared by both `ManageKeys.tsx` (local QR flow) and `RemoteDevicePairing.approve()` (server-relayed flow) so the payload is built the same way regardless of transport.

### `securedMessage/DevicePairing.ts`
**Purpose**: Crypto and in-memory state for the sealed local key-sync QR (used again since 2026-09-28, security #4). The new device's one-time key pair lives only in module memory. It's never persisted or passed through navigation, and it's wiped after one use, on cancel, and when `ScanningKeys` unmounts.

**Export**: `DevicePairing` object
- `startPairing(userId)`: generates the one-time X25519 and ML-KEM-1024 key pairs (called by `EnterPairingCode`). The returned `pair_init` payload is no longer shown as a QR; only its public key is used.
- `publicKey()` / `kemPublicKey()`: base64 public halves of the pending key pairs, or null.
- `sealForPeer(peerPublicKey, peerKemPublicKey, payload)`: the old device (`ManageKeys`) seals a `KeyObject` hybrid (`hybridSeal`) and returns `{ qr, kemCiphertext }`. `qr` is the `pair_data` payload (`v: 2`). The 2 KB KEM ciphertext doesn't fit the 2900-character QR, so `ManageKeys` stores it on the pairing code row (`LocalPairingCode.putKemCiphertext`).
- `openFromPeer(data, kemCiphertext)`: the new device (`ScanningKeys`) opens `pair_data` with the KEM ciphertext from `LocalPairingCode.status()`. It rejects expired or undecryptable payloads, and resets after success. A QR without `v: 2` or without a KEM ciphertext throws `PairingVersionError` (outdated sender, or a downgrade attempt).
- `reset()` / `isPairing()`: wipe or query the in-memory key pairs.

Also exports the `isPairInitPayload()` / `isPairDataPayload()` type guards.

### `securedMessage/LocalKeyTransfer.ts`
**Purpose**: Glue for the sealed local QR (added 2026-09-28). Binds the new device's one-time public key to the pairing code, so the server can't hand the old device a different key without knowing the code.

**Export**: `LocalKeyTransfer` object, and `isLegacyPlaintextPayload()`
- `computeKeyProof(userId, code, ephemeralPublicKey, kemPublicKey)` (new device) / `verifyKeyProof(...)` (old device, constant-time): `HMAC-SHA256(key = "sd-chat-pairing-proof-v2|userId|code", msg = X25519 key || ML-KEM key)` via `@noble/hashes`.
- `pairingCheck(ephemeralPublicKey, kemPublicKey)`: 4 uppercase hex characters of SHA-256 of both keys, shown on both screens.
- `setIssuedCode` / `takeIssuedCode` (read once) / `clearIssuedCode`: the code the old device is displaying, kept in memory for `ManageKeys`.
- `isLegacyPlaintextPayload(value)`: recognizes a pre-2026-09-28 plaintext `KeyObject` QR so `ScanningKeys` can refuse it with an "update the other device" message.

Unit tests: `utility/securedMessage/__tests__/LocalKeyTransfer.test.ts`. The project's `jest-expo` preset currently fails to load (missing `@react-native/jest-preset`), so run it with the inline config in `progress.md` (2026-09-28, session 2).

### `securedMessage/DevicePairingFunctionClient.ts`
**Purpose**: Shared low-level caller for the `device-pairing` Supabase Edge Function, used by both `RemoteDevicePairing.ts` and `LocalPairingCode.ts`.

**Export**: `invokeDevicePairing<T>(action, payload)` — invokes the function with `{ action, ...payload }`, normalizes error extraction from both a non-2xx response and a `{ error }` field on an HTTP-200 body (the latter exists so "soft failure" responses like the local code's lockout countdown carry structured data instead of being swallowed as a thrown error), and throws an `Error` with the server's message on failure.

### `securedMessage/LocalPairingCode.ts`
**Purpose**: Client for the same-room, 4-digit pairing-code gate that sits in front of the QR key-sharing flow (see `documentation/app/tabs/managekeys/PairingCode.md` / `EnterPairingCode.md`). Added 2026-09-15 (commit `3104094`). Since 2026-09-28 it also carries the new device's one-time **public** key and its proof, but never a secret.

**Export**: `LocalPairingCode` object, calling the `local-code-*` device-pairing Edge Function actions via `invokeDevicePairing`:
- `create(deviceRowId)` — old device: request a fresh 4-digit code
- `status()` — either device: poll the account's current code state
- `verify(deviceRowId, code, ephemeralPublicKey, kemPublicKey, keyProof)` — new device: submit the digits with the one-time public keys and proof; returns `verified`, or `locked` with `retryAfterSeconds`, or `attemptsRemaining`
- `status()` also returns `requesterEphemeralPublicKey` / `requesterEphemeralKemPublicKey` / `requesterKeyProof` once the code is verified, and `kemCiphertext` once the old device sealed the QR
- `putKemCiphertext(deviceRowId, kemCiphertext)` — old device: leave the sealed QR's KEM ciphertext on its verified code (`local-code-kem`, which also gives the new device a fresh 3-minute window)
- `cancel(deviceRowId)` — old device: invalidate the code immediately

### `securedMessage/RemoteDevicePairing.ts`
**Purpose**: Client for the **server-relayed** alternative to the QR flow — pairs devices that aren't physically together by relaying end-to-end sealed key material through the `device-pairing` Supabase Edge Function (see `documentation/supabase/README.md`). Not yet wired into a screen.

**Export**: `RemoteDevicePairing` object, mirroring the edge function's actions:
- `createRequest(deviceRowId)` — new device: generates an ephemeral key pair and registers a pairing request
- `status(deviceRowId)` — either device: polls the account's in-flight request
- `approve(deviceRowId, requesterEphemeralPublicKeyBase64, payload)` — old device: builds the payload via `buildKeySyncPayload`-shaped input, seals it locally with `MessageEncryption.ecdhSeal`, uploads only ciphertext, gets back a one-time display code
- `confirm(deviceRowId, requestId, code)` — new device: submits the code (single-shot server-side check)
- `fetchAndUnwrap(deviceRowId, requestId)` — new device: fetches the sealed payload (server deletes it on read) and unwraps it locally with `MessageEncryption.ecdhOpen`
- `cancel(deviceRowId, requestId)` / `reset()`

The ephemeral secret key generated by `createRequest` lives only in this module's memory for the duration of one attempt.

Hybrid since PQC step D: `createRequest` also makes a one-time ML-KEM-1024 key and sends it with the X25519 key. The commitment is `H("sd-chat-remote-pairing-commit-v2" || K || SHA-256(KEM key) || Nn)` and the 6-digit check covers the KEM key too, so a server can't swap or grind it. `approve` seals with `hybridSeal` and uploads the KEM ciphertext; `fetchAndUnwrap` opens with `hybridOpen`. `challenge` throws `RemotePairingVersionError` for a request without a KEM key, and `fetchAndUnwrap` refuses a sealed key without a KEM ciphertext.

### `securedMessage/DeviceIdentity.ts`
**Purpose**: Stable per-install device identity used by the remote pairing flow and the `devices` bookkeeping table.

**Export**: `DeviceIdentity` object
- `registerCurrentDevice(userId)`: ensures a `devices` row exists for this install (a device id generated once via `expo-crypto` and persisted in SecureStore, so it survives re-login but not a restore onto different hardware) and returns that row's database id
- `markKeySynced(rowId)`: flips `synced_key = true, is_new = false` after a successful import

### `securedMessage/ConversationKeyResolver.ts`
**Purpose**: Resolve the key for a conversation this user is part of, from whatever is available.

**Export**: `resolveConversationKey(conversationId, userId, fallbackPublicKeys)` → `{ status: 'found', key } | { status: 'absent' } | { status: 'failed' }`

Looks first at what this device already holds (memory cache, then Secure Store), then at the wrapped key on this user's `conversation_participants` row. Unwrapping is ECDH between this device's private key and the public key of the device that *wrapped* the row — never this user's own — so `fallbackPublicKeys` exists for rows written before that was handled correctly; when a fallback works, the row is corrected in place.

The `absent` / `failed` distinction is load-bearing: minting a fresh conversation key on top of a wrapped key that merely failed to open is what leaves two devices holding different keys, which surfaces on the peer as `Key unwrapping failed`.

This is also what brings conversations back after a vault recovery, since the vault blob holds only the identity key.

**Wrap versions** (PQC step C): the row is read by `wrap_version`. `1` (or no column yet) goes to `unwrapConversationKey`, legacy-KDF fallback included; `2` goes to `unwrapConversationKeyV2` with the row's `kem_ciphertext`.

`wrapConversationKeyFor(conversationKey, userId, recipientId, recipientPublicKey, publishedKemKey?)` → `{ wrappedKey, nonce, kemCiphertext }` is how every row gets written (Chat.tsx group and DM creation, and `backfillMissingWrappedKeys`). It wraps v2 when the recipient has a KEM key (their own derived key for the user's own row; for a peer, `profiles.kem_public_key`, pinned on first use), and v1 with a warning otherwise. Once a peer's KEM key is pinned, a missing or different one throws rather than quietly falling back to v1. Pass the result's `kemCiphertext` to `storeConversationKey` / `fillMissingConversationKey`, which set `wrap_version` from it.

### `securedMessage/MessageSigning.ts`
**Purpose**: Prove who sent a message (security #8c). Every member holds the same conversation key, so only the sender's own signature shows which member wrote a row.

**Key**: Ed25519, seeded with HKDF-SHA512 from the X25519 identity secret (`info = "sd-chat/signing/v1"`). Every device holding the identity key has the same signing key, so nothing new is stored or synced.

**What is signed** (length-prefixed, domain `sdchat-msg-v1`): `id`, `conversation_id`, `sender_id`, `message_type` (empty means `text`), `content`, `nonce`, `wrapped_key`, `key_nonce`. Missing fields sign as `''`.

**Exports**:
- `buildSignedMessageRow({ conversationId, senderId, messageType, envelope, id? })`: the columns for an insert or edit, with a new UUID unless `id` is given. Throws without an identity key.
- `classifySignature(message, senderKey, requiredAfter?, pq?)` → `'verified' | 'unsigned' | 'invalid'`. A signed message with no key to check against is `invalid`. An unsigned one is `unsigned`, unless `SIGNATURES_REQUIRED_AFTER` is set and the message was created at or after it. With `pq` (the sender's ML-DSA-87 key and when this device pinned it), a `pq_signature` must also verify, and a message created after the pin without one is `invalid`. Older messages, and senders with no PQ key, are checked with Ed25519 alone.
- `classifySignatureCached(...)`: the same, cached for as long as the app runs (up to 2000 results).
- `ownSigningKeyPair(userId)` / `ownSigningPublicKey(userId)` / `ownPqSigningPublicKey(userId)`, `deriveSigningKeyPair(secret)`, `signingBytes`, `signFields`, `verifyFields`, `signFieldsPq`, `verifyFieldsPq`.

**Hybrid** (PQC step E): `buildSignedMessageRow` also fills `pq_signature`, ML-DSA-87 over `"sdchat-msg-v2-mldsa87" || signingBytes(fields)`. About 6.2 KB base64 per row; it stays in the row and never goes in a push.
- `SIGNATURES_REQUIRED_AFTER`: `null` for now. Set it to an ISO date once most users send signed messages.

### `securedMessage/SenderSigningKeys.ts`
**Purpose**: Where signing keys come from.
- `publishOwnPublicKeys(userId, profile)`: writes `profiles.signing_public_key`, `kem_public_key` and `pq_signing_public_key` when missing or stale. Called from the tabs layout once the identity key is verified.
- `resolveSenderKeys(localUserId, senderIds)` → `Map<id, { key, changedTo?, pq? }>`: your own id gets this device's keys. A peer's published key is pinned on first use (`PeerKeyPins.checkPeerSigningKey`). A different published key is returned as `changedTo` while `key` stays the pin. Offline, it falls back to the pins. `pq` is the peer's ML-DSA-87 key and its pin time; a PQ key that differs from its pin comes back as `key: ''`, so later messages fail rather than drop to Ed25519 alone.

PQ keys are 2-3.5 KB, over SecureStore's 2048-byte value limit, so `PeerKeyPins.checkPeerPqKey` / `getPeerPqPin` keep only a SHA-256 of the key and the time it was first seen. Trusting a changed X25519 key clears the KEM pin, and trusting a changed Ed25519 key clears the ML-DSA pin, since each PQ key is derived from the same identity secret.

### `securedMessage/chatPreview.ts`
**Purpose**: The line under each chat in the list.
- `lastMessagePreview(userId, room)`: the last message's text, "Photo", "File" or "No messages yet", with "You: " before your own.
- `useChatPreviews(userId, rooms)`: the previews by conversation id. Each message is decrypted once, until it is edited.

Same rules as notification previews: only keys already on this phone, no network, no prompts, and Ed25519 only (the chat screen checks both signatures). A missing key, or a sender that doesn't verify, gives "Open the chat to read this message". The text stays in memory; the saved chat list keeps the ciphertext.

### `push-notification/MessageNotification.ts`
**Purpose**: Show Android message notifications with the decrypted text, without any network call.
- `senderVerifies(userId, push)`: checks the push's signature against the pinned key (your own key for your own messages). For a sender never seen before, it pins the `signing_public_key` the push carries. A changed key is never trusted here. If the check fails, the notification says "New message". The ML-DSA signature can't fit a 4 KB push, so previews are checked with Ed25519 only (`shortcut:` comment in the code); the chat screen checks both.

### `securedMessage/VaultBackup.ts`
**Purpose**: The "doomsday vault" — a second recovery path for the identity private key, for when no device is left to pair with. Zero-knowledge: the key is sealed on-device and the vault only ever receives ciphertext.

**Exports**
- `backupIdentityKey(userId, passphrase)`: derives a sealing key with scrypt (N=2¹⁵, r=8, p=1), seals the identity key with ChaCha20-Poly1305 binding the account id as associated data, `PUT`s the ciphertext to the vault, then records the scrypt parameters and nonce in `key_backups`. Upserts — a second call replaces the first.
- `recoverIdentityKey(passphrase)`: reads those parameters, fetches the blob, opens it, **verifies the recovered key against `profiles.public_key` before writing anything**, installs it via `MessageEncryption.setPrivateKey()`, and registers/marks this device through `DeviceIdentity`.
- `deleteVaultBackup(userId)`: removes blob and parameters. Called by `deleteAccountAndLocalData` *before* sign-out, since the vault authenticates with the live session.
- `hasVaultBackup(userId)`: whether a backup exists, for deciding what the UI offers.

**Errors**: `NoBackupFoundError`, `WrongPassphraseError`, `VaultUnreachableError`, `IdentityMismatchError` — each maps to its own message in `RecoverKey.tsx`, because each calls for a different response from the user.

**Notes**
- The passphrase is separate from the login password and is stored nowhere. Forgetting it makes the backup unopenable, by anyone, permanently.
- KDF parameters are stored per backup rather than assumed, so the cost can be lowered later (e.g. N=2¹⁴ if scrypt proves too slow on Hermes) without stranding existing backups.
- Ciphertext travels as base64 inside JSON, not as a raw binary body: React Native's `fetch` is an XHR polyfill with uneven binary support, and this is the one code path that only runs after a user has already lost everything else.
- `EXPO_PUBLIC_VAULT_URL` points at the vault. Server side lives outside this repo's app tree, in `sd-chat-vault/` — see `sd-chat-vault/DEPLOY.md`.

### `localstorage/snapshot.ts`
**Purpose**: The copy of chats kept on the phone, shown before Supabase answers and when there is no internet. One SQLite file per account.

| Table | Holds |
|---|---|
| `cache` | Saved data by key: `conversations` (the chat list) and `messages:<conversationId>` (the newest 25 messages) |
| `snapshots` | Only the ids of chats this phone has held a key for. Linking a device and deleting the account need them. Its message columns are no longer used |

- `readCache(userId, key)`: Returns the saved value, or `null` on any error. It is synchronous on purpose, so a screen has the data in its first render. An async read waited 0.1-0.3 s behind the work of opening the screen.
- `writeCache(userId, key, value)`: Saves a value. It does nothing if another account has signed in since, so a late response can't land in the wrong file.
- `SnapShot.deleteSnapshotByConversationId()`: Forgets a chat and its saved messages.
- `deleteSnapshotDatabase(userId)`: Deletes an account's file.

**Never pass decrypted text to `writeCache`.** Save rows as Supabase returned them.

### `localstorage/saveRecentChats.ts`
**Export**: `saveRecentChats(userId, rooms)`. Runs after each fetch of the chat list and saves the 10 most recent chats, one at a time.
- Also gets each chat's conversation key and pins its senders' keys, so the chat can be read offline.
- Never prompts. A chat whose key is missing or changed is skipped, and the normal warning shows when it's opened.
- Skips chats that are already up to date, and stops at the first failed fetch.

### `leaveChat.ts`
**Export**: `leaveChat(userId, conversationId)`. Used by "Delete chat" in Chats and in Archived chats. Leaves the chat on the server, then removes its key and saved messages from the phone. Throws if the server refuses, and then nothing is removed from the phone.

### `announce.ts`
**Export**: `announce(message)`. Says something through VoiceOver or TalkBack, after what is being read. For text that shows on screen, use `components/StatusText` instead: it announces on iOS and is a live region on Android.

### `overlayAccessibility.ts`
**Purpose**: gluestack draws dialogs in the same window as the app, so a screen reader could walk into the screen behind them.
- `useHidesScreenBehind(isOpen)`: used by `AlertDialog` and `Actionsheet`. While one is open, `GluestackUIProvider` hides the app from screen readers.
- `useScreenReaderOn()`: true while VoiceOver or TalkBack is on. The chat room uses it to pick its list order.
- `useFocusOnMount()`: a ref for the view a screen reader should move to when it appears.

gluestack's `useRNModal` isn't used: iOS can't show a second native modal while the first is closing, and "Delete account" goes from a dialog straight to the PIN prompt.

### `auth/passwordReset.ts`
**Export**: `startPasswordReset(email)` returns `sendCode()` and `finish(code, newPassword)`. Both resolve to a message to show, or `null` when they worked. It uses its own Supabase client that saves no session; don't move it to the shared one. Rules: [Forgot Password](../app/ForgotPassword.md#rules).

### `session/SessionProvider.tsx`
**Purpose**: React context for session, profile, theme, and conversation-key state. (Note: this section previously documented an older `UserContext.tsx`/`useUser()` API that no longer exists in the codebase; corrected here in passing, not otherwise audited today.)

**Context Provider**: `SessionProvider`, consumed via the `useSession()` hook.

**State** (`SessionState`):
- `user`, `profile`: current authenticated user and profile
- `themeMode`: what the user chose: `'system'` (Default), `'light'` or `'dark'`
- `isDarkMode`: `'light'` or `'dark'`, what `themeMode` comes to right now. Screens read this one
- `conversationKey`, `currentConversationId`: the currently-open conversation's key material
- `loading`, `initialized`: startup/auth-check state

**Methods** (`SessionContextType`):
- `refreshProfile()`: refetch profile from database
- `fetchThemeMode()` / `setThemeMode()`: theme persistence (AsyncStorage key `darkmode`; nothing saved means `'system'`)
- `logout()`: sign out, clear state, redirect to home
- `setCurrentConversation()` / `getConversationKey()` / `clearCurrentConversation()`: conversation-key context used while a chat room is open

**Startup and sign-out**:
- Opens with the `user` and `profile` saved in AsyncStorage, if their ids match and the profile has a display name. The session is checked with Supabase afterwards.
- Signs out only when the server rejects the login, when there is no stored session, or on `SIGNED_OUT`. A network error keeps the account. `INITIAL_SESSION` without a session can just mean offline, so it is ignored.
- **Never await a Supabase call inside `onAuthStateChange`.** On a token refresh the client holds its auth lock until the listener returns, and every query needs that lock, so all requests would hang until the app restarts.

Navigation is decided by [`Bootstrap`](../app/Bootstrap.md).

### `types/supabse.ts`
**Purpose**: TypeScript type definitions for Supabase database schema.

**Types**:
- `Database`: Complete database schema with tables, views, functions
- `UserProfile`: User profile interface
- `Conversation`: Conversation interface with participants
- `Message`: Message interface (includes `signature`, null on messages from before security #8c)
- `ApiResponse<T>`: Generic API response wrapper
- `Json`: JSON value type

**Tables Defined**:
- `profiles`: User profiles
- `conversations`: Chat conversations
- `conversation_participants`: Conversation membership
- `messages`: Chat messages

**Functions Defined**:
- `create_dm_conversation`: Creates DM between two users
- `mark_messages_as_read`: Marks messages as read

### `types/user.ts`
**Purpose**: TypeScript types for user, profile, and device-pairing data.

**Types**:
- `User`: Supabase Auth user type
- `Profile`: User profile type from database
- `UserContextType`: User context interface
- `KeyObject`: the key-sync payload (`req`, `userId`, `validTime`, `private_key`, `list` of `{id, key}`) — what gets sealed and transported by either pairing flow
- `PairInitPayload` / `PairDataPayload`: one-time key announcement / sealed key QR. `PairDataPayload` is what `ManageKeys` shows and `ScanningKeys` accepts since 2026-09-28 (see `DevicePairing.ts` above).

**Fields**:
- User: id, email, user_metadata, app_metadata, timestamps
- Profile: id, email, username, displayname, public_key, signing_public_key, avatar_url, bio, timestamps
- UserContextType: user, profile, loading, refreshProfile, logout

## Usage Patterns

### API Calls
```typescript
import { authAPI, profileAPI, conversationAPI } from '@/utility/messages';

// Authentication
const result = await authAPI.signIn(email, password);

// Profile
const profile = await profileAPI.getProfile(userId);

// Conversations
const conversations = await conversationAPI.getConversations();
```

### Encryption
```typescript
import { MessageEncryption } from '@/utility/securedMessage/secured';

// Encrypt
const encrypted = MessageEncryption.encryptMessage(text, conversationKey);

// Decrypt
const decrypted = MessageEncryption.decryptMessage(encrypted, conversationKey);
```

### User Context
```typescript
import { useSession } from '@/utility/session/SessionProvider';

const { user, profile, refreshProfile } = useSession();
```

### Storage
```typescript
import { storageAPIs, handleDeviceFilePath } from '@/utility/handleStorage';

// Upload image
const result = await storageAPIs.uploadImageToSupabase(uri, filename, conversationId, userId);

// Pick image
const image = await handleDeviceFilePath.pickImageFromAlbumOrGallery();
```

## Dependencies

### Core
- `@supabase/supabase-js`: Supabase client
- `@react-native-async-storage/async-storage`: Local storage
- `expo-secure-store`: Secure key storage
- `expo-sqlite`: Copy of chats and messages kept on the phone
- `expo-crypto`: Cryptographic functions

### Encryption
- `@stablelib/chacha20poly1305`: ChaCha20-Poly1305 encryption
- `tweetnacl`: X25519 (`nacl.box`) key pairs and ECDH — **not Ed25519**, despite how often it gets described that way. The identity key is a 32-byte `nacl.box` secret key; assuming otherwise is what made the first draft of `VaultBackup.ts` restore a key to a Secure Store slot nothing reads.
- `@noble/hashes`: scrypt, for stretching the vault recovery passphrase (pure JS — no native module, so no dev-client rebuild)
- `@noble/post-quantum` (pinned 0.7.1): ML-KEM-1024 and ML-DSA-87. Pure TS, ESM-only (Jest transforms `@noble`). Import by sub-path (`@noble/post-quantum/ml-kem.js`) only.
- `react-native-get-random-values`: imported first in `app/_layout.tsx` so `crypto.getRandomValues` exists for `@noble/post-quantum`.
- Removed 2026-12-04: `aes-js`, `crypto-js`, `expo-random` (nothing imported them).

### Media
- `expo-image-picker`: Image selection
- `expo-document-picker`: File selection
- `expo-image-manipulator`: Image processing

### Notifications
- `expo-notifications`: Push notifications
- `expo-device`: Device information

## Security Considerations

1. **Private Keys**: Stored only in device secure storage, never in database
2. **Key Wrapping**: Conversation keys wrapped with recipient's public key
3. **Secure Storage**: Uses expo-secure-store with device-only access
4. **Key Derivation**: Uses HKDF for key derivation from shared secrets
5. **Nonce Management**: Unique nonces for each encryption operation
6. **Ephemeral Pairing Keys**: Device-pairing key pairs (`generateEphemeralKeyPair`) exist only in memory, are never written to secure storage, and are wiped (`.fill(0)`) as soon as a handshake completes, fails, or is cancelled
7. **Sender Signatures**: every message row carries the sender's Ed25519 signature (`MessageSigning.ts`), checked against a key pinned on first use. This proves which member wrote a message even though all members share the conversation key. Since PQC step E it also carries an ML-DSA-87 signature, and both must verify for a sender with a pinned PQ key.
10. **Post-quantum hybrid**: every public-key operation is X25519 + ML-KEM-1024 or Ed25519 + ML-DSA-87, and holds if either half does (`documentation/pqc-remediation.md`). Symmetric parts (ChaCha20-Poly1305, scrypt, HMAC) are unchanged. Conversations whose key was first distributed X25519-only (v1) stay exposed to a recording of those rows until the conversation key is rotated, which is not built yet.
8. **Vault Backups**: the identity key is sealed on-device with a scrypt-derived key before it is uploaded; the vault stores ciphertext and never sees the passphrase or the key. The account id is bound in as AEAD associated data, so a blob cannot be opened under a different account. A forgotten passphrase is unrecoverable by design.
9. **Service Role Key — KNOWN ISSUE, not yet fixed**: `connection.ts` currently exports `supabaseAdmin` built from `EXPO_PUBLIC_SUPABASE_SERVICE_KEY`. Because Expo inlines any `EXPO_PUBLIC_*` variable into the client bundle, the service-role key (which bypasses RLS) ships inside the compiled app and is extractable from it. It's actively used client-side for account/message deletion (`utility/messages.ts`) and `auth.admin.deleteUser()`. This needs to move into server-side Edge Functions and the key needs rotating; deliberately left untouched during the device-pairing work below so it doesn't get committed together with unrelated changes.

## Error Handling

All API functions return `ApiResponse<T>` with:
- `data`: Success data or null
- `error`: Error object or null

This allows consistent error handling across the application.
