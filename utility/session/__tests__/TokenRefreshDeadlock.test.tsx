import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { supabase } from '@/utility/connection';
import { SessionProvider, useSession } from '../SessionProvider';

/*
  Supabase holds its auth lock while it waits for onAuthStateChange listeners.
  A listener that awaits a query (which needs that lock) froze every later
  request until the app restarted. Uses the real client, only fetch is faked.
*/

const mockSession = (accessToken: string) => ({
  access_token: accessToken,
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: 'user-1', email: 'a@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
});

jest.mock('@/utility/connection', () => {
  const { createClient, processLock } = jest.requireActual('@supabase/supabase-js');
  const store = new Map<string, string>();
  const fakeFetch = async (url: any) => {
    const body = String(url).includes('/auth/v1/token')
      ? mockSession('new-token')
      : [{ id: 'user-1', displayname: 'A', files_profiles: [], push_notification_tokens: [] }];
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return {
    supabase: createClient('http://localhost', 'key', {
      global: { fetch: fakeFetch },
      auth: {
        storage: {
          getItem: async (k: string) => store.get(k) ?? null,
          setItem: async (k: string, v: string) => void store.set(k, v),
          removeItem: async (k: string) => void store.delete(k),
        },
        autoRefreshToken: false,
        persistSession: true,
        detectSessionInUrl: false,
        lock: processLock,
      },
    }),
  };
});
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/utility/auth/RememberedAccounts', () => ({
  RememberedAccounts: { saveSession: jest.fn(async () => {}), upsert: jest.fn(async () => {}) },
}));
// Not used here; they pull in native modules.
jest.mock('@/utility/handleStorage', () => ({ utilityFunction: { buildFileUrl: () => '' } }));
jest.mock('@/utility/auth/signOutThisDevice', () => ({ signOutThisDevice: jest.fn() }));
jest.mock('@/utility/securedMessage/ConversationKeyManagement', () => ({ ConversationKeyManager: {} }));
jest.mock('@/utility/localstorage/snapshot', () => ({ setSnapshotUser: jest.fn() }));

test('requests still work after the login token is refreshed', async () => {
  await supabase.auth.setSession({ access_token: jwt(), refresh_token: 'refresh' });
  let ctx: ReturnType<typeof useSession>;
  const Probe = () => { ctx = useSession(); return null; };
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(ctx.initialized && ctx.profile?.id).toBe('user-1'));

  const timeout = new Promise((resolve) => setTimeout(() => resolve('stuck'), 2000));
  const refreshThenRead = (async () => {
    await supabase.auth.refreshSession();
    return (await supabase.auth.getSession()).data.session?.access_token;
  })();
  expect(await Promise.race([refreshThenRead, timeout])).toBe('new-token');
});

function jwt() {
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })}.c2ln`;
}
