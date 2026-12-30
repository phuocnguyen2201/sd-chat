/** Chats with a deleted account: gone from Chats, listed in the archive. */
import { beforeEach, expect, it, jest } from '@jest/globals';

const person = (id: string) => ({ profiles: { id, displayname: id, files_profiles: [] } });
const chat = (id: string, people: string[], extra: object = {}) => ({
  id,
  name: null,
  is_group: false,
  created_by: 'gone',
  created_at: '2026-01-01T00:00:00Z',
  conversation_participants: people.map(person),
  messages: [],
  ...extra,
});
const mockRooms = [
  chat('active', ['me', 'Bea']),
  chat('left', ['me']),
  chat('archived', ['me'], { peer_deleted_at: '2026-01-02T00:00:00Z' }),
];
const mockLeave = jest.fn(async (..._args: unknown[]) => ({ data: true, error: null }));
const mockResolve = jest.fn(async (..._args: unknown[]) => ({ status: 'found', key: new Uint8Array(32) }));
const mockSetCurrent = jest.fn(async (..._args: unknown[]) => undefined);
const mockWriteCache = jest.fn();
const mockPush = jest.fn();

jest.mock('@/utility/session/SessionProvider', () => {
  const session = {
    user: { id: 'me' },
    profile: { id: 'me' },
    isDarkMode: 'light',
    setCurrentConversation: (...args: unknown[]) => mockSetCurrent(...args),
  };
  return { useSession: () => session };
});
jest.mock('@/utility/messages', () => ({
  profileAPI: { getAllProfiles: async () => ({ data: [], error: null }) },
  conversationAPI: {
    getConversations: async () => ({ data: mockRooms }),
    leaveConversation: (...args: unknown[]) => mockLeave(...args),
  },
  realtimeAPI: { subscribeToConversations: () => ({ unsubscribe: () => undefined }) },
}));
jest.mock('@/utility/localstorage/snapshot', () => ({
  CONVERSATIONS_CACHE: 'conversations',
  createSnapshotTable: () => undefined,
  readCache: () => null,
  writeCache: (...args: unknown[]) => mockWriteCache(...args),
  SnapShot: {
    getMessagesSnapshot: async () => [],
    saveMessageSnapshot: async () => undefined,
    deleteSnapshotByConversationId: async () => undefined,
  },
}));
jest.mock('@/utility/localstorage/saveRecentChats', () => ({ saveRecentChats: async () => undefined }));
jest.mock('@/utility/handleStorage', () => ({ utilityFunction: { buildFileUrl: () => '' } }));
jest.mock('@/utility/connection', () => ({ supabase: {} }));
jest.mock('@/utility/securedMessage/secured', () => ({ MessageEncryption: {} }));
jest.mock('@/utility/securedMessage/MessageSigning', () => ({}));
jest.mock('@/utility/securedMessage/ConversationKeyResolver', () => ({
  resolveConversationKeyInteractive: (...args: unknown[]) => mockResolve(...args),
}));
jest.mock('@/utility/securedMessage/ConversationKeyManagement', () => ({
  ConversationKeyManager: { clear: () => undefined },
}));
jest.mock('@/utility/securedMessage/PeerKeyPins', () => ({ PeerKeyPins: {} }));
jest.mock('expo-notifications', () => ({
  addNotificationReceivedListener: () => ({ remove: () => undefined }),
  addNotificationResponseReceivedListener: () => ({ remove: () => undefined }),
}));
jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  useFocusEffect: (effect: () => void) => require('react').useEffect(effect, [effect]),
}));
jest.mock('@/components/CreateGroupChat', () => () => null);
jest.mock('react-native-safe-area-context', () => ({
  ...(jest.requireActual('react-native-safe-area-context') as object),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('nativewind', () => ({
  ...(jest.requireActual('nativewind') as object),
  useColorScheme: () => ({ colorScheme: 'light', setColorScheme: () => undefined }),
}));

import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import Chat from '@/app/tabs/(tabs)/Chat';
import ArchivedChats from '@/app/tabs/ArchivedChats';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';

const open = (ui: React.ReactElement) => render(<GluestackUIProvider mode="light">{ui}</GluestackUIProvider>);

beforeEach(() => {
  jest.clearAllMocks();
});

it('leaves archived chats out of Chats and names one the other person left', async () => {
  await open(<Chat />);
  expect(await screen.findByRole('button', { name: 'Bea' })).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Left the chat' })).toHaveLength(1);
  // Saved whole, so the archive works offline.
  expect(mockWriteCache).toHaveBeenCalledWith('me', 'conversations', mockRooms);
});

it('lists only archived chats and opens one read-only', async () => {
  await open(<ArchivedChats />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Deleted account' }));
  await waitFor(() => expect(mockPush).toHaveBeenCalled());
  // The key was wrapped by the deleted person, who is only known as the creator.
  expect(mockResolve).toHaveBeenCalledWith('archived', 'me', { peerId: 'gone' }, 'Deleted account');
  expect(mockPush.mock.calls[0][0]).toMatchObject({ params: { conversation_id: 'archived', archived: '1' } });
});

it('deletes an archived chat only after confirming', async () => {
  await open(<ArchivedChats />);
  await fireEvent.press(await screen.findByRole('button', { name: /^Delete chat/ }));
  expect(mockLeave).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Delete'));
  await waitFor(() => expect(mockLeave).toHaveBeenCalledWith('archived', 'me'));
  expect(await screen.findByText('No archived chats')).toBeTruthy();
});
