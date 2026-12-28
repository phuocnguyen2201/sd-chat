import { afterEach, describe, expect, it, jest } from '@jest/globals';

// A real SQLite engine (Node's), one database per file name.
const mockDbs = new Map<string, any>();
jest.mock('expo-sqlite', () => ({
  openDatabaseSync: (name: string) => {
    const { DatabaseSync } = jest.requireActual('node:sqlite') as any;
    if (!mockDbs.has(name)) mockDbs.set(name, new DatabaseSync(':memory:'));
    const db = mockDbs.get(name);
    return {
      execSync: (sql: string) => db.exec(sql),
      closeSync: () => undefined,
      runAsync: async (sql: string, args: any[] = []) => db.prepare(sql).run(...args),
      getFirstSync: (sql: string, args: any[] = []) => db.prepare(sql).get(...args) ?? null,
      getAllAsync: async (sql: string, args: any[] = []) => db.prepare(sql).all(...args),
    };
  },
  deleteDatabaseSync: (name: string) => {
    if (!mockDbs.delete(name)) throw new Error('not found');
  },
}));

import { messagesCacheKey, readCache, setSnapshotUser, SnapShot, writeCache } from '../snapshot';

afterEach(() => {
  setSnapshotUser(null);
  mockDbs.clear();
});

describe('message cache', () => {
  it('returns what was saved last', async () => {
    setSnapshotUser('a');
    expect(readCache('a', 'k')).toBeNull();
    await writeCache('a', 'k', [{ id: '1' }]);
    await writeCache('a', 'k', [{ id: '2' }]);
    expect(readCache('a', 'k')).toEqual([{ id: '2' }]);
  });

  it('never mixes accounts, even when a response arrives after a switch', async () => {
    setSnapshotUser('a');
    await writeCache('a', 'k', 'from a');
    setSnapshotUser('b');
    await writeCache('a', 'k', 'late'); // a's request finishing after the switch
    expect(readCache('b', 'k')).toBeNull();
    expect(readCache('a', 'k')).toBeNull();
    setSnapshotUser('a');
    expect(readCache('a', 'k')).toBe('from a');
  });

  it('reads damaged data as nothing saved', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    setSnapshotUser('a');
    await writeCache('a', 'k', 'x');
    mockDbs.get('snapshot_a').exec(`UPDATE cache SET data = '{broken'`);
    expect(readCache('a', 'k')).toBeNull();
    warn.mockRestore();
  });

  it('forgets the messages of a deleted chat only', async () => {
    setSnapshotUser('a');
    await SnapShot.saveMessageSnapshot('c1', '', '');
    await writeCache('a', messagesCacheKey('c1'), ['m1']);
    await writeCache('a', messagesCacheKey('c2'), ['m2']);
    await SnapShot.deleteSnapshotByConversationId('c1');
    expect(readCache('a', messagesCacheKey('c1'))).toBeNull();
    expect(readCache('a', messagesCacheKey('c2'))).toEqual(['m2']);
    expect(await SnapShot.getMessagesSnapshot()).toHaveLength(0);
  });
});
