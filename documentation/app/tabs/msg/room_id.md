# Chat Room Screen

**Source:** [`app/tabs/msg/[room_id].tsx`](../../../../app/tabs/msg/[room_id].tsx)

## Overview
The Chat Room screen (`[room_id].tsx`) is the individual conversation interface where users can send and receive messages in real-time. It supports text messages, image sharing, and file attachments with end-to-end encryption.

## Features

### Header
- Tapping the chat's name opens Chat Info (`ChatRoomEditing`), with the chat's images and files. For groups, the name can be changed there

### Message Display
- **Message List**: Displays messages in chronological order, newest at the bottom. A short chat starts under the header
- **Message Bubbles**: 
  - Sent messages: Blue background, aligned right
  - Received messages: White with a thin border in light mode, light gray in dark mode, aligned left
- **Message Types**:
  - **Text**: Encrypted text messages
  - **Image**: Clickable images with zoom functionality
  - **File**: File attachments that can be saved or shared
- **Empty State**: Shows message when conversation has no messages

### Message Sending
- **Input bar**: Photo, emoji and file buttons, growing text box, then Send, which is gray until there is text. While typing, the three buttons fold into a `<` button ("Access media") that brings them back
- **Emojis**: The emoji button opens `EmojiPicker` below the input bar: a gray search box and 32 common emojis. While its keyboard is open, the emojis become one line that scrolls sideways. Picked emojis are added to the end of the message. It closes with ✕, the emoji button, a tap on the message box, or sending
- **Emoji search**: `searchEmojis()` looks through names and keywords in `constants/emojis.json` (English only, 40 results at most)
- **After sending**: The message shows as soon as the server accepts it, without waiting for realtime
- **When sending fails**: An alert shows and the text stays in the box

### Saved Messages and Offline
- The screen opens with the messages saved on the phone, already in the first frame, then the server's copy replaces them. If the server can't be reached, the saved ones stay.
- After a successful load, the newest 25 messages are saved every time `messages` changes, so edits, deletes and reactions are kept too.
- Messages are saved as the server sent them, still encrypted and with their signatures. Decrypted text is never written.
- Photos and files are not saved, so they need internet.
- With an expired login and no internet, the send error may take up to about 30 seconds to appear.

### Real-time Updates
- New messages, edits, deletes and reactions appear without a refresh.
- Realtime doesn't replay what was missed, so messages are loaded again on every (re)connect and when the app returns to the foreground.

### Image Handling
- **Image Display**: Shows images inline in chat
- **Zoom Functionality**: Tap image to view in full-screen zoom modal
- **Image Upload**: Uploads images to Supabase storage and sends as message

### File Handling
- **File Display**: Shows the decrypted file name; tap it to open
- **File Upload**: Uploads files to Supabase storage and sends as message
- **Open**: Decrypts the file to a private temp file. Android offers **Save to device** or **Share** (Back closes that dialog); iOS opens the share sheet. Unencrypted files from before attachment encryption open their link

### Message Actions
- **Emoji reactions**: Long-press a message to add or update a reaction. Tapping anywhere outside the panel closes it.
- **Edit and delete**: Long-press **your own** message to edit (text only) or delete it ("Delete message?", then **Delete**). The buttons are hidden on other people's messages.
- **Forward**: Long-press a message to forward text or file/image references. The Forward dialog is a native modal; selected people get a check mark.
- **Who reacted**: Tap a reaction to see the name.

### Archived Chats
With the `archived` param, set by [Archived chats](../ArchivedChats.md), the room is read-only:
- The input bar is replaced by "This account was deleted. You can't send messages here."
- The long-press menu and the **Message options** action are off.
- An empty chat says "No messages".

This is only in the app. The server still accepts messages from someone who is in the chat.

### Screen Readers
- **Order**: header, the messages on screen from top to bottom, photo, emoji, file, message box, Send. Messages that are not on screen are skipped; scroll to reach them. See [Scrolling](#scrolling).
- **Access media** moves focus to the photo button.
- Each message is one element: "You: text" or "Name: text". Photos and files also say when they were sent.
- The long-press menu is also a **Message options** action on the message.
- "Message sent", "Message edited" and "Message deleted" are announced.
- A message from someone else is announced while its chat is open and the app is in front. It waits for the signature check, and adds "Couldn't verify who sent this" if that fails.

## Key Components

### Route Parameters
- `conversation_id`: The conversation ID
- `displayName`: Other participant's display name
- `archived`: `'1'` makes the room read-only
- `public_key`: Sent by notifications but not used: the wrapper's key is looked up and checked against its pin instead

The active conversation key is loaded through `SessionProvider` and `ConversationKeyManager`, rather than passed as `conversationKey` navigation data.

### State Management
- `messages`: Messages on screen, starting with the saved ones
- `visibleIds`: Messages on screen, only used while a screen reader is on
- `syncedConversationId`: The conversation whose messages came from the server. Nothing is saved until then
- `editing`: The message being edited, with its text
- `signatureStates`: Result of the sender check for each message
- `loading`: Loading state for send and upload
- `modalVisible`, `activeImageUrl`: Image zoom modal

The draft text is state of the `Composer` component, so typing re-renders only the input bar.

### Key Functions

#### `loadMessages()`
Loads messages from the database with the `get_messages_with_reactions` RPC, which returns the newest 25. Messages that arrive through realtime during the load are kept.

#### `handleSend()`
Sends a new encrypted message.
1. Validates message content and conversation ID
2. Gets current user ID
3. Encrypts message using conversation key
4. Inserts message into database with:
   - Encrypted content (ciphertext)
   - Nonce for encryption
   - Wrapped key and key nonce
   - A client-made message `id` and the sender's `signature` (built by `buildSignedMessageRow`, see "Sender signatures" below)
5. Adds the message to the screen and clears the input field. The realtime copy has the same `id`, so it isn't added twice

When editing, the same function updates the row instead and signs it again under the same `id`.

#### `pickImage()`
Handles image selection and upload.
- Requests media library permissions
- Opens image picker
- Encrypts the image and uploads it to Supabase storage
- Creates a message with the encrypted descriptor (name, type, per-file key)
- Message type: 'image'

#### `pickFile()`
Handles file selection and upload.
- Opens document picker
- Encrypts the file and uploads it to Supabase storage
- Creates a message with the encrypted descriptor (name, type, per-file key)
- Message type: 'file'

## Encryption

### Message Encryption
- **Algorithm**: ChaCha20-Poly1305
- **Key Management**: Uses the conversation key from `SessionProvider`
- **Encryption Process**:
  1. Generate unique message key
  2. Encrypt message with message key
  3. Wrap message key with conversation key
  4. Store ciphertext, nonce, wrapped key, and key nonce

### Message Decryption
- **Decryption Process**:
  1. Unwrap message key using conversation key
  2. Decrypt message using unwrapped message key
  3. Display plaintext message

### Sender signatures (security #8c)
Everyone in a chat holds the same conversation key, so decrypting a message doesn't prove who wrote it. Each row is also signed with the sender's Ed25519 key (`utility/securedMessage/MessageSigning.ts`).
- **Signed when sending:** text, edits (same `id`), forwards (signed by the person forwarding, with `is_forward` set), and image/file uploads (in `handleStorage.ts`).
- **Checked when reading:** after `messages` changes, the screen loads each sender's key with `resolveSenderKeys` (pinned on first use). It checks every message with `classifySignatureCached`, giving the UI thread a turn between checks. Results go into `signatureStates`.
- **Warning:** a message in state `invalid` shows "⚠ Couldn't verify who sent this" under the bubble (testID `signature-warning`). Older unsigned messages show normally until `SIGNATURES_REQUIRED_AFTER` is set.
- **Changed key:** if a sender's published key no longer matches the pin, the "Security key changed" dialog appears once per sender. Until the user trusts the new key, the pin is used, so messages signed with the new key show the warning.

### Security Features
- Each message uses a unique encryption key
- Keys are wrapped with conversation key
- Nonces prevent replay attacks
- Authentication tags ensure message integrity

## Real-time Subscriptions

### Message Channel
- **Channel Name**: `public:messages:conversation_id=eq.{conversation_id}`
- **Messages**: `INSERT` and `UPDATE` for this conversation. `DELETE` has no filter, because a deleted row carries only its `id`
- **Reactions**: All events on `reactions`. RLS limits them to the user's conversations
- **On `SUBSCRIBED`**: Loads the messages again. This also fires after a reconnect
- **Requires**: The `messages` and `reactions` tables in the realtime publication. They were enabled by hand in the live dashboard and there is no migration for it yet, so a new project needs the same step

A second channel (`subscribeToConversationRow`) updates the title when a group is renamed.

### Cleanup
- Unsubscribes from channel on component unmount
- Prevents memory leaks and duplicate subscriptions

## UI/UX Features

### Keyboard Avoidance
- `KeyboardSpace` wraps `KeyboardAvoidingView`. On Android it is off while the keyboard is closed, because it otherwise leaves a gap

### Scrolling
- The list is an inverted `FlatList`, so it opens on the newest message and stays there without scrolling code
- Screen readers follow the order of the native views, which an inverted list has newest first. While one is on (`useScreenReaderOn`), the list is a normal one, oldest first:
  - It scrolls to the end by itself (`stayAtEnd`), unless the user scrolled up or a message menu is open. It does so one frame late, because Android still has the old size when the layout events arrive
  - Messages count as on screen when fully visible or when they fill a tenth of the list (`ON_SCREEN`). The others are hidden from the screen reader
  - React Native's `experimental_accessibilityOrder` is not used: it is switched off in the standard builds

### Message Rendering
- **Text Messages**: Decrypted and displayed as text
- **Signature warning**: shown under any bubble whose sender signature doesn't verify
- **Image Messages**: Rendered as clickable images
- **File Messages**: Rendered as download links with icon

### Input Bar
- Fixed at the bottom of the screen (`Composer`), rounded, for both themes
- Left: photo, emoji and file buttons, or `<` while there is text. Pressing `<` brings them back until the next typed character; picking an emoji doesn't fold them
- Folding slides and fades for 200 ms (`FOLD_MS`, Reanimated), or is instant with the phone's reduced motion setting
- Middle: text box that grows with the text
- Right: Send, disabled until there is text, or a spinner while sending
- Below: the emoji picker if it's open
- While editing, a line above it shows "Editing message" with a Cancel button

## Storage Integration

Photos go to the `storage-msg` bucket and files to `chat-files`. Both are encrypted on the phone first, stored under a random name with the type `application/octet-stream`, and read through a signed URL that lasts 365 days.

## Error Handling
- **Permission Errors**: Shows alerts for denied permissions
- **Upload Errors**: Handles upload failures gracefully
- **Decryption Errors**: A message that can't be decrypted shows "Message cannot be decrypted on this device"; the rest of the chat stays usable
- **Network Errors**: Saved messages stay on screen; a failed send shows an alert and keeps the text

## Dependencies
- `expo-router`: Navigation and route parameters
- `expo-image-picker`: Image selection
- `expo-document-picker`: File selection
- `@supabase/supabase-js`: Database and real-time
- `@/utility/handleStorage`: Storage operations
- `@/utility/securedMessage/secured`: Message encryption
- `@/utility/securedMessage/MessageSigning`, `SenderSigningKeys`, `PeerKeyPins`: sender signatures and key pins
- `@/utility/localstorage/snapshot`: Messages saved on the phone
- `@/utility/session/SessionProvider`: Session and conversation-key context
- `@/components/ZoomImage`: Image zoom component
- `@/components/MessageAction`: Reaction and action panel
- `@/components/ForwardMessage`, `RecipientOption`: Forward dialog
- `@/utility/announce`: Screen reader announcements
- `@/utility/overlayAccessibility`: `useScreenReaderOn`
- `react-native-reanimated`: Folding of the media buttons
- `@/components/EmojiPicker`: Emoji search and list
- `@/components/EncryptedAttachment`: Photo and file messages

## UI Components Used
- `KeyboardAvoidingView`: Keyboard handling
- `FlatList`: Message list
- `Box`, `VStack`, `HStack`: Layout components
- `Text`: Message text display
- `TextInput`: Message input
- `Pressable`: Touchable buttons
- `Icon`: Button icons
