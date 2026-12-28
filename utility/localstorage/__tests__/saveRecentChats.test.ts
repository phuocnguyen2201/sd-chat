import { beforeEach, expect, it, jest } from '@jest/globals';

const mockCache = new Map<string, any>();
const mockRpc = jest.fn(async (_name: string, args: any): Promise<any> => ({ data: [{ id: `${args.convo_id}-last` }], error: null }));
const mockResolveKey = jest.fn(async (id: string): Promise<any> => ({ status: id === 'changed' ? 'peer_key_changed' : 'found' }));

jest.mock('@/utility/connection', () => ({ supabase: { rpc: (n: string, a: any) => mockRpc(n, a) } }));
jest.mock('@/utility/securedMessage/ConversationKeyResolver', () => ({ resolveConversationKey: (id: string) => mockResolveKey(id) }));
jest.mock('@/utility/securedMessage/SenderSigningKeys', () => ({ resolveSenderKeys: async () => new Map() }));
jest.mock('../snapshot', () => ({
  messagesCacheKey: (id: string) => id,
  readCache: (_u: string, key: string) => mockCache.get(key) ?? null,
  writeCache: async (_u: string, key: string, value: any) => void mockCache.set(key, value),
}));

import { saveRecentChats } from '../saveRecentChats';

const room = (id: string, minute: number): any => ({
  id,
  messages: [{ id: `${id}-last`, created_at: new Date(2026, 0, 1, 0, minute).toISOString() }],
});

beforeEach(() => {
  mockCache.clear();
  mockRpc.mockClear();
});

it('saves the 10 most recent chats and skips empty ones', async () => {
  const rooms = Array.from({ length: 12 }, (_, i) => room(`c${i}`, i));
  await saveRecentChats('me', [{ id: 'empty', messages: [] } as any, ...rooms]);
  expect([...mockCache.keys()]).toEqual(['c11', 'c10', 'c9', 'c8', 'c7', 'c6', 'c5', 'c4', 'c3', 'c2']);
});

it('does not fetch a chat that is already up to date, or one whose key changed', async () => {
  mockCache.set('same', [{ id: 'old' }, { id: 'same-last' }]);
  await saveRecentChats('me', [room('same', 1), room('changed', 2), room('new', 3)]);
  expect(mockRpc.mock.calls.map(([, args]) => args.convo_id)).toEqual(['new']);
});

it('stops at the first failure and works again next time', async () => {
  mockRpc.mockResolvedValueOnce({ data: null, error: new Error('offline') });
  await saveRecentChats('me', [room('a', 2), room('b', 1)]);
  expect(mockCache.size).toBe(0);
  await saveRecentChats('me', [room('a', 2), room('b', 1)]);
  expect(mockCache.size).toBe(2);
});
