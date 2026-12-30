# Chat Tab

**Source:** [`app/tabs/(tabs)/Chat.tsx`](../../../app/tabs/(tabs)/Chat.tsx)

## Overview
The Chat tab is the main interface for viewing and managing conversations. It displays a list of all chat rooms and provides functionality to search, start new conversations, and navigate to individual chat rooms.

## Features

### User List
- **Horizontal Scrollable List**: Shows up to 15 users (excluding the current user). Searching asks the server, so anyone outside those 15 can still be found
- **User Avatars**: Shows user avatars with fallback text (first 2 characters of display name)
- **Start New Chat**: Tap on any user to start or continue a conversation

### Conversation List
- **Conversation Display**: Shows the conversations the user is part of, except 1-1 chats whose other person deleted their account. Those are in [Archived chats](ArchivedChats.md)
- **Participant Information**: Displays the other participant's name and avatar. A 1-1 chat with nobody else in it shows "Left the chat": the other person deleted the chat, or deleted their account before the server kept a record of it
- **Last Message Preview**: The last message, decrypted on the phone by `useChatPreviews()` (see [utility](../../utility/README.md#securedmessagechatpreviewts)). Your own messages start with "You: ", attachments show as "Photo" or "File". If the key isn't on this phone or the sender can't be verified, it says "Open the chat to read this message"
- **Timestamp**: The last message's time if it was sent today, otherwise its date. A chat without messages uses the time it was created
- **Empty State**: Shows a message when no conversations exist

### Search Functionality
- **Search**: Filters users and conversations 150 ms after typing stops
- **Search Criteria**:
  - Users: Display name, searched on the server
  - Conversations: Participant name and the preview text. Older messages aren't searched

### Saved List and Refresh
- The list saved on the phone is shown first, then replaced by the server's.
- The list is fetched each time the screen gets focus, when the app returns to the foreground, when a notification arrives, and when the realtime connection comes back. A reconnect also reloads the users bar.
- If a fetch fails, the list on screen stays. An empty answer without a valid login counts as a failure too, because the server then returns no rows instead of an error.
- After each fetch, `saveRecentChats()` saves the messages of the 10 most recent chats in the background, so they open at once and can be read offline.

### Delete Chat (added 2026-09-16, commit `4e02cce`)
- Long-pressing a conversation row (`onLongPress`) selects it (`activeChatId`) and reveals an inline "Delete chat" row below it, instead of navigating.
- Tapping elsewhere on the screen (a `Pressable` wrapping the whole tab) or tapping the same row again clears the selection.
- Screen readers get the same thing as a "Delete chat" action on the row, because a long press can't be found with one.
- "Delete chat" opens a confirmation `AlertDialog` titled "Delete chat?" ("This removes the chat from your list. The other participant keeps their copy.").
- On confirm, `handleDeleteChat()` calls `leaveChat(userId, conversationId)` (`utility/leaveChat.ts`) — deletes only the current user's `conversation_participants` row, clears the chat's cached key and deletes its saved messages. The screen then removes the room from local state and fetches the list again so the saved list no longer has it. This is a leave-for-me action, not delete-for-everyone: the other participant's copy and the message history are untouched.
- The delete-chat row's `testID` is `automationLocatorsDataState.homeScreen.deleteChatButton`.

### Push Notifications
- Registration and notification-response routing are handled by [`Bootstrap`](../Bootstrap.md).
- The Chat screen refreshes its conversation list when a notification is received.

### Real-time Updates
- **Conversation Subscriptions**: Subscribes to real-time conversation updates
- **New Conversation Detection**: Adds new conversations to the list when created, without duplicates
- **Renames**: A group's new name or avatar shows without a reload
- **Reconnects**: Realtime doesn't replay what was missed, so the list is fetched again

## Key Components

### State Management
- `userId`: Current user's ID
- `listUser`: Users shown in the users bar (at most 15)
- `listChatRooms`: List of all conversations
- `searchQuery`: Current search text
- `previews`: Preview text by conversation id, from `useChatPreviews()`. Kept in memory only
- `filteredChatRooms`, `filteredUsers`: Derived from the above with `useMemo`, not state
- `reconnects`: Counts returns of the realtime connection; each one reloads the chats and the users bar

### Key Functions

#### `fetchChatRooms()`
Retrieves all conversations for the current user, including participant information and last message. Saves the result on the phone and starts `saveRecentChats()`.

#### `lookupConversationKey()`
- Retrieves or unwraps the conversation encryption key
- Checks cache first for performance
- Falls back to database if not cached
- Uses E2E encryption to unwrap the key using the other participant's public key

#### `createGroupChat(name, recipientIds)`
- Creates a group conversation.
- Generates a conversation key and wraps it for each participant.
- Stores wrapped keys and caches the group key before opening the room.

## Encryption & Security

### Conversation Key Management
- **Key Caching**: Uses `ConversationKeyManager` to cache conversation keys in memory and secure storage
- **Key Wrapping**: New conversations create a shared encryption key wrapped with each participant's public key
- **Key Validation**: Validates public key sizes before encryption operations

### New Conversation Flow
1. Verify if conversation already exists between users
2. If exists: Fetch and cache the conversation key
3. If new:
   - Create new conversation via API
   - Generate new conversation encryption key
   - Wrap key for recipient using their public key
   - Store wrapped key in database
   - Cache key locally

## Navigation

### To Chat Room
When a user taps on a conversation or user:
- Retrieves conversation encryption key (from cache or database)
- Navigates to `../msg/[room_id]` with parameters:
  - `conversation_id`: The conversation ID
  - `displayName`: Other participant's display name
  - The current conversation key is placed in `SessionProvider`; it is not passed as a route parameter by the current Chat implementation.

## Dependencies
- `expo-router`: Navigation
- `@/utility/messages`: API functions
- `@/utility/localstorage/snapshot`, `saveRecentChats`: Saved list and messages
- `@/utility/session/SessionProvider`: Session and conversation-key context
- `@/utility/push-notification/push-Notification`: Push notification handling
- `@/utility/securedMessage/secured`: Message encryption
- `@/utility/securedMessage/ConversationKeyManagement`: Key management
- `@/utility/securedMessage/chatPreview`: Decrypted previews

## UI Components Used
- `Box`, `HStack`, `VStack`: Layout components
- `Heading`, `Text`: Text components
- `Input`, `InputField`: Search input
- `Avatar`, `AvatarFallbackText`, `AvatarImage`: User avatars
- `Pressable`: Touchable components
- `ScrollView`: Scrollable containers
