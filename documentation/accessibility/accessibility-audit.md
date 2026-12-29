# Accessibility audit: VoiceOver (iOS) and TalkBack (Android)

Date: 2026-12-28. Standard: WCAG 2.2 AA, plus Apple and Android platform guidance.

## Result

Before this audit the app could not be used with VoiceOver: the chat list was a single element, so no chat could be opened. TalkBack users could reach most things, but heard poor or missing names.

All 29 findings now have a fix in code, except part of one:
- **M3**: the countdown is spoken and there is another way in, but the key QR still lasts 30 seconds. Making it longer is a security decision.

"Fixed" means the code is changed and, where the table says so, seen in the accessibility tree. L7 was also checked by swiping with TalkBack on the Android emulator. Nothing else has been tried with a real screen reader yet, and nothing with VoiceOver: see [Device test](#device-test).

### How it was checked
- **live**: accessibility tree of the running app (iPhone 16 Pro Max simulator, iOS 18.2; Android emulator). Screens inspected: Chats, New Group, Settings, Change Password and the photo sheet on both; chat room, Forward, Delete, emojis, Edit Chat Room (now Chat Info), login and Security & Backup on iOS after the last changes.
- **code**: app source, React Native 0.85.3, gluestack 3.0.12, NativeWind 4.2.1.
- **device**: suspected, needs a phone with the screen reader on.

VoiceOver does not run in the iOS simulator, and TalkBack was turned on in the emulator only for L7. On Android, use `uiautomator dump --compressed` to see what TalkBack can reach: Maestro also lists views that are hidden from it.

## Fixed

### C1. The Chats screen was one element (WCAG 1.3.1, 2.1.1, 4.1.2)
A `Pressable` around the whole screen closes an open row on an outside tap. On iOS an accessible view hides everything inside it. On Android the chats could be reached, inside a stray "Chats" button. Evidence: live, both.

```tsx
// app/tabs/(tabs)/Chat.tsx, before
<Pressable style={{ flex: 1 }} onPress={...}>
// after: still a touch target, no longer an accessibility element
<Pressable style={{ flex: 1 }} accessible={false} importantForAccessibility="no" onPress={...}>
```
People, chat rows, "+" and "Delete chat" also got a role, and the first three a name.

### C2. Nothing inside a message could be reached (WCAG 1.3.1, 2.1.1, 4.1.2)
Same cause, per message. With the menu open, iOS exposed "👍, ❤️, … Edit, Forward, Delete, Message after edit" as one element. Android exposed the buttons separately. Evidence: live, both.

- The row is now only a touch target. The text bubble is the element: "You: Testing message".
- A **Message options** custom action opens the menu that otherwise needs a long press, and focus moves to its first button.
- Reactions say who reacted. Photos and files say who sent them.

```tsx
// app/tabs/msg/[room_id].tsx, on the text bubble
accessible
accessibilityLabel="You: Testing message"
accessibilityActions={[{ name: 'options', label: 'Message options' }]}
onAccessibilityAction={() => /* open or close the menu */}
```

### C3. Every form field was called "Input Field" (WCAG 1.3.1, 3.3.2, 4.1.2)
Two causes, both in shared code, affecting all 17 fields:
1. gluestack sets `aria-label="Input Field"` by default, which beats `accessibilityLabel`.
2. NativeWind renders a `View` with `hover:` classes as a `Pressable`. gluestack's input wrapper has them, so on iOS it swallowed the field itself. This was only found by re-checking the tree after the first fix.

```tsx
// components/ui/input/index.tsx
<UIInput accessible={false} importantForAccessibility="no" ... />
<UIInput.Input aria-label={ariaLabel ?? accessibilityLabel ?? props.placeholder} ... />
```
**When adding a field**, set `accessibilityLabel` if the placeholder is not a good name. **When adding a `hover:`, `active:` or `focus:` class to a `View`**, set `accessible={false}` on it.

### H1. Show/hide password could not be reached (WCAG 2.1.1, 4.1.2)
gluestack hides every `InputSlot` from VoiceOver. Slots with `onPress` are now exposed as buttons, and the login one has a label. Evidence: live on iOS (Recover Key); the login screen itself was not opened.

Tests: `components/__tests__/inputAccessibility.test.tsx`.

## Fixed: high, medium and low

"Seen" = checked in the live tree or on screen. "Code" = changed, but that screen or behaviour was not opened.

| # | Problem | What was done | Checked |
|---|---|---|---|
| H2 | Buttons with no name | "Close", "Close photo". "Edit chat" was later replaced by the chat's name in the header, a button with a hint | Seen; photo viewer code |
| H3 | Avatar read as initials | "Change profile photo", "Change group photo", "Change photo" | Seen; Complete Profile code |
| H4 | Dark Mode switch had no name | "Dark mode". Later replaced by a "Dark Mode" row that opens a sheet of three radio buttons | Seen; speech needs a phone |
| H5 | Recipients selected by colour only | `RecipientOption`: checkbox role, checked state, check mark | Seen, test |
| H6 | New Group and Forward not modal | RN `Modal`, hidden backdrop, title is a heading, Android Back closes them | Seen |
| H7 | Nothing was announced | `StatusText` for errors and success, `announce()` for messages sent, edited, deleted and received in the open chat. A received message is said after its signature check, with the warning if it fails | Test for `StatusText`; speech needs a phone |
| H8 | Delete chat only by long press | "Delete chat" action on the row, same dialog | Code |
| H9 | Preview was ciphertext, time was wrong | `chatPreview.ts` decrypts the last message; the time is that message's | Seen, test |
| H10 | "More options" inside the account card | Now beside it | Seen, test |
| M1 | Low contrast | `blue-600`, `red-600`, `red-700`/`red-400` text, `gray-600`/`gray-400` text, darker placeholders and outline buttons | Seen in both themes |
| M2 | Small targets | 48 for "+", password eye, close buttons, emoji close, links, sheet items, recipients. Small buttons stay 36 high with a larger touch area | Seen |
| M3 | Timed codes | Spoken at 10 s and on expiry; aiming help; points to the passphrase backup. **QR time unchanged** | Code |
| M4 | Pairing code read as one number | Read digit by digit | Code |
| M5 | Photos sound the same; old files had no actions | Date and time added; old files use the same button and actions | Code |
| M6 | Reaction popover | No longer a button for screen readers, the label has the name. Also fixed: opening one reaction opened every reaction on the message | Code |
| M7 | Missing button roles | Added | Seen on most screens |
| M8 | Screen behind dialogs reachable | Hidden while a dialog or sheet is open, and focus moves to the dialog's title. Not `useRNModal`: iOS can't open the PIN prompt while another native modal is closing | Seen on both, test; focus needs a phone |
| L1 | Vague buttons | Later replaced: each setting is one button with its name, value and a hint (`SettingsRow`) | Seen, test |
| L2 | "Notification" / "Okay" | "Delete message?", "Delete account?" with "Delete" | Seen |
| L3 | Titles not headings | Header role | Code |
| L4 | Page dots | "Page 1 of 2" | Code |
| L5 | PIN length | Selected state | Code |
| L6 | Fake "online" dots | Removed | Seen |
| L7 | A chat was read from the newest message up | A normal list instead of the inverted one while a screen reader is on, and only the messages on screen can be reached. Photo, emoji and file are one group before the message box, with "Access media" while there is text. See [Chat Room](../app/tabs/msg/room_id.md#scrolling) | TalkBack on the emulator, test; VoiceOver needs a phone |
| L8 | Fixed heights | Minimum heights. Also found: login could not scroll at the largest text size. Login and Complete Profile now do | Seen on login |
| File dialog | Android Back did not close it | Now cancelable | Code |

### How previews stay private
`utility/securedMessage/chatPreview.ts` follows the notification rules: only keys already on the phone, no network, no prompts. If the key is missing or the sender can't be verified, the row says "Open the chat to read this message". The text is kept in memory only; the saved list still holds ciphertext. Like notifications, it checks the Ed25519 signature but not the ML-DSA one; the chat screen checks both.

### For new screens
- Errors and success lines: `<StatusText message="..." />`. Anything not on screen: `announce("...")`.
- Dialogs: `AlertDialog` and `Actionsheet` already hide the screen behind them. Other custom panels should be an RN `Modal`.
- A setting is a `SettingsRow`: the whole card is one button. Put what it does in `hint`, not in a second button.
- Text colours: `text-gray-600 dark:text-gray-400`, `text-red-700 dark:text-red-400`. Buttons: `bg-blue-600` or `bg-red-600` with `text-white`.

## Maestro
- "Input Field" no longer exists. Flows that matched it now use `display-name-input`, "Enter new display name", or the field's own name.
- Dialog texts changed: "Notification" and "Okay" are now "Delete message?" / "Delete account?" and "Delete". Settings buttons are matched by id.
- `search-bar.yaml` passed on iOS after the critical fixes. The other edited flows were **not run**, because they change real accounts: change-display-name, change-password, change-password-mismatch, delete-message, forward-cancel-then-send, create-account-*, signup-unconfirmed, delete-account, login-errors, ci/setup-account, ci/teardown-account, register-and-confirm.
- On iOS, message text is now matched with its sender ("You: Testing message"), so exact matches such as `longPressOn: "Testing message"` need `".*Testing message"` there. Android still matches the plain text.

## Device test
About 15 minutes per phone. Turn on VoiceOver (Settings > Accessibility > VoiceOver) or TalkBack (Settings > Accessibility > TalkBack).

| Step | Expected |
|---|---|
| Log in | "Email", "Password" and "Show password" are announced; the button works |
| Swipe through Chats | Title, New group chat, Search, each person, each chat, one at a time |
| Open a chat and swipe through messages | "You: …" or "Name: …", from the top message on screen to the newest, then "Send a photo", "Emojis", "Send a file", the message box and "Send" (L7) |
| Type something, go back and press **Access media** | Focus lands on "Send a photo" |
| Press the chat's name in the header | Announced as a button with "Opens photos, files and chat settings"; opens Chat Info |
| On a message, choose **Message options** (VoiceOver: swipe up or down. TalkBack: open the menu, then Actions) | Menu opens and focus lands on "React with 👍" |
| React, then edit, forward and delete a test message | Each button is announced and works |
| Choose **Close message options** | Menu closes and focus is not lost |
| Open a photo and close it | "Close photo" is announced |
| On a chat row, choose the **Delete chat** action, then Cancel | The dialog opens and focus is on its title |
| Send and receive a message with the chat open | "Message sent"; then "Name: text" is spoken once |
| Create a group | Each person is a checkbox, checked or not; the screen behind can't be reached |
| Share Keys, then Receive Keys on another device | Code is read digit by digit; "10 seconds left" and the expiry are spoken; is 30 s enough? (M3) |
| Swipe through Settings | "Dark Mode, Default, button", then the hint. The same for every row |
| Open Dark Mode | Three radio buttons, the current one checked; the screen behind can't be reached |
| Open Change Password and swipe past "Update" | Focus starts on the title and stays in the dialog |
| Set the largest text size and go through the app | Text is not cut off and every screen scrolls (only login was checked) |
