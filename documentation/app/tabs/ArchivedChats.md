# Archived Chats Screen

**Source:** [`app/tabs/ArchivedChats.tsx`](../../../app/tabs/ArchivedChats.tsx)
**Route:** `/tabs/ArchivedChats` (stack title "Archived chats")

## Overview
Opened from Settings (the "Archived chats" row, testID `archived-chats-button`). Lists 1-1 chats whose other person deleted their account. These chats are not shown in [Chats](Chat.md).

A chat is archived when `conversations.peer_deleted_at` is set. The `delete-account` function sets it; the app can't. See [Supabase](../../supabase/README.md#archived-chats-conversationspeer_deleted_at).

## The list
- Shows the chat list saved on the phone first, then the server's each time the screen gets focus. If the fetch fails or comes back empty, the list on screen stays.
- Each row (`archived-chat-row`) shows "Deleted account", the last message and its date. The person's name is gone with their account.
- The other person's messages were deleted with their account. Only the user's own are left.

## Opening a chat
Tapping a row opens the [chat room](msg/room_id.md#archived-chats) read-only. If the chat's key can't be found or opened on this phone, an error shows instead.

## Deleting a chat
The bin button (`archived-chat-delete-button`) asks "Delete chat?", then calls `leaveChat()` ([utility](../../utility/README.md#leavechatts)). The user can't read the chat again.

## Not supported
- Archiving a chat by hand, or taking one out of the archive.
- Groups. They keep their name and stay in Chats when a member deletes their account.

## Tests
Jest: `components/__tests__/archivedChats.test.tsx`. There is no Maestro flow yet.
