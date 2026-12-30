/** The chat room for a screen reader: message order, and the media buttons. */
import { beforeEach, expect, it, jest } from '@jest/globals';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(require('crypto').randomBytes(n)),
}));

const mockKey = new Uint8Array(32).fill(9);
const mockMessages: unknown[] = [];
jest.mock('@/utility/connection', () => {
  const channel: any = { on: () => channel, subscribe: () => channel };
  return {
    supabase: {
      rpc: () => ({ limit: async () => ({ data: mockMessages, error: null }) }),
      channel: () => channel,
      removeChannel: () => undefined,
    },
  };
});
jest.mock('@/utility/session/SessionProvider', () => ({
  useSession: () => ({
    user: { id: 'me' },
    profile: { id: 'me' },
    isDarkMode: 'light',
    conversationKey: mockKey,
    currentConversationId: 'room',
    getConversationKey: async () => mockKey,
    setCurrentConversation: async () => undefined,
  }),
}));
const mockSetOptions = jest.fn();
const mockPush = jest.fn();
const mockParams: Record<string, string> = { conversation_id: 'room', displayName: 'Room' };
jest.mock('expo-router', () => {
  const navigation = { setOptions: (options: unknown) => mockSetOptions(options), isFocused: () => true };
  return {
    useLocalSearchParams: () => mockParams,
    useRouter: () => ({ push: mockPush }),
    useNavigation: () => navigation,
  };
});
jest.mock('@/utility/securedMessage/ConversationKeyResolver', () => ({}));
jest.mock('@/utility/messages', () => ({
  realtimeAPI: { subscribeToConversationRow: () => ({}) },
}));
jest.mock('@/utility/localstorage/snapshot', () => ({
  messagesCacheKey: (id: string) => id,
  readCache: () => null,
  writeCache: () => undefined,
}));
jest.mock('@/utility/handleStorage', () => ({ utilityFunction: { buildFileUrl: () => '' } }));
jest.mock('@/utility/securedMessage/SenderSigningKeys', () => ({ resolveSenderKeys: async () => new Map() }));
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-document-picker', () => ({}));
jest.mock('@/components/EncryptedAttachment', () => () => null);
jest.mock('@/components/ZoomImage', () => () => null);
jest.mock('@/components/ForwardMessage', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { MessageEncryption } from '@/utility/securedMessage/secured';
import ChatScreen from '@/app/tabs/msg/[room_id]';

const readerOn = jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled');

beforeEach(() => {
  delete mockParams.archived;
  mockMessages.length = 0;
  for (let i = 1; i <= 15; i++) {
    const sealed = MessageEncryption.encryptMessage(`m${i}`, mockKey);
    mockMessages.push({
      id: `id-${i}`,
      conversation_id: 'room',
      sender_id: 'me',
      message_type: 'text',
      content: sealed.ciphertext,
      nonce: sealed.nonce,
      wrapped_key: sealed.wrappedKey,
      key_nonce: sealed.keyNonce,
    });
  }
});

const messagesRead = () =>
  screen.queryAllByLabelText(/^You: m/, { includeHiddenElements: false }).map((n) => n.props.accessibilityLabel);
const youSaid = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => `You: m${from + i}`);

it('reads only the messages on screen, from the top down', async () => {
  readerOn.mockResolvedValue(true);
  await render(<ChatScreen />);
  await screen.findByText('m15');
  expect(messagesRead()).toEqual(youSaid(1, 15));

  // 15 messages of 100, on a screen that fits 7, scrolled to the end.
  const list = screen.getByText('m1').parent!;
  let node: any = list;
  while (!node.props.onScroll) node = node.parent;
  const cells = node.queryAll((n: any) => n.props.onLayout && n !== node);
  await fireEvent(node, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 700 } } });
  let top = 0;
  for (const cell of cells) {
    if (!cell.queryAll((n: any) => /^You: m/.test(n.props.accessibilityLabel ?? '')).length) continue;
    if (cell.queryAll((n: any) => /^You: m/.test(n.props.accessibilityLabel ?? '')).length > 1) continue;
    await fireEvent(cell, 'layout', { nativeEvent: { layout: { x: 0, y: top, width: 400, height: 100 } } });
    top += 100;
  }
  expect(top).toBe(1500);
  await fireEvent.scroll(node, {
    nativeEvent: {
      contentOffset: { x: 0, y: 800 },
      contentSize: { width: 400, height: 1500 },
      layoutMeasurement: { width: 400, height: 700 },
    },
  });
  expect(messagesRead()).toEqual(youSaid(9, 15));
});

it('keeps the inverted list without a screen reader', async () => {
  readerOn.mockResolvedValue(false);
  await render(<ChatScreen />);
  await screen.findByText('m15');
  expect(messagesRead()[0]).toBe('You: m15');
});

it('opens photos, files and settings from the name in the header', async () => {
  readerOn.mockResolvedValue(false);
  await render(<ChatScreen />);
  const { headerTitle } = mockSetOptions.mock.lastCall![0] as { headerTitle: () => React.ReactElement };
  await render(headerTitle());
  await fireEvent.press(screen.getByRole('button', { name: 'Room' }));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/tabs/msg/ChatRoomEditing',
    params: { conversation_id: 'room', displayName: 'Room' },
  });
});

it('groups photo, emojis and file, and folds them while typing', async () => {
  readerOn.mockResolvedValue(false);
  await render(<ChatScreen />);
  await screen.findByText('m15');
  const input = screen.getByTestId('message-input');
  const buttons = () =>
    screen
      .getAllByRole('button')
      .map((n) => n.props.accessibilityLabel)
      .filter((l) => ['Send a photo', 'Emojis', 'Send a file', 'Access media', 'Send'].includes(l));
  const media = ['Send a photo', 'Emojis', 'Send a file'];

  expect(buttons()).toEqual([...media, 'Send']);
  expect(screen.getByRole('button', { name: 'Send', disabled: true })).toBeTruthy();
  await fireEvent.changeText(input, 'hi');
  expect(buttons()).toEqual(['Access media', 'Send']);
  await fireEvent.press(screen.getByLabelText('Access media'));
  expect(buttons()).toEqual([...media, 'Send']);

  // Picking an emoji adds text, but is not typing.
  await fireEvent.press(screen.getByLabelText('Emojis'));
  await fireEvent.press(screen.getByLabelText('😀'));
  expect(input.props.value).toBe('hi😀');
  expect(buttons()).toEqual([...media, 'Send']);

  await fireEvent.changeText(input, 'hi there');
  expect(buttons()).toEqual(['Access media', 'Send']);
  await fireEvent.changeText(input, '');
  expect(buttons()).toEqual([...media, 'Send']);
});

it('is read-only when the other account was deleted', async () => {
  readerOn.mockResolvedValue(false);
  mockParams.archived = '1';
  await render(<ChatScreen />);
  const message = await screen.findByText('m15');
  expect(screen.getByText(/This account was deleted/)).toBeTruthy();
  expect(screen.queryByTestId('message-input')).toBeNull();
  expect(screen.getByLabelText('You: m15').props.accessibilityActions).toBeUndefined();
  await fireEvent(message, 'longPress');
  expect(screen.queryByTestId('edit-message-button')).toBeNull();
});
