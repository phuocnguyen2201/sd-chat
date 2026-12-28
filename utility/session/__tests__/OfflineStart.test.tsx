import React from 'react';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { act, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

/* Starting the app with a saved account: only the server may sign it out. */

const mockGetSession = jest.fn<() => Promise<any>>();
const mockFetchProfile = jest.fn<() => Promise<any>>();
const mockSignOut = jest.fn(async () => ({ error: null }));
let mockEmit: (event: string, session: any) => void = () => undefined;

jest.mock('@/utility/connection', () => ({
  supabase: {
    auth: {
      getSession: () => mockGetSession(),
      signOut: () => mockSignOut(),
      onAuthStateChange: (listener: any) => {
        mockEmit = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
    },
    from: () => ({ select: () => ({ eq: () => mockFetchProfile() }) }),
  },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/utility/auth/RememberedAccounts', () => ({
  RememberedAccounts: { saveSession: async () => undefined, upsert: async () => undefined },
}));
jest.mock('@/utility/handleStorage', () => ({ utilityFunction: { buildFileUrl: () => '' } }));
jest.mock('@/utility/auth/signOutThisDevice', () => ({ signOutThisDevice: async () => undefined }));
jest.mock('@/utility/securedMessage/ConversationKeyManagement', () => ({ ConversationKeyManager: {} }));
jest.mock('@/utility/localstorage/snapshot', () => ({ setSnapshotUser: () => undefined }));

import { SessionProvider, useSession } from '../SessionProvider';

const user = { id: 'me', email: 'a@example.com' };
const profile = { id: 'me', displayname: 'Me', public_key: 'pk' };
let ctx: ReturnType<typeof useSession>;
const Probe = () => {
  ctx = useSession();
  return null;
};
const start = () => render(<SessionProvider><Probe /></SessionProvider>);
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
const save = (u: object, p: object) =>
  AsyncStorage.multiSet([['user', JSON.stringify(u)], ['profile', JSON.stringify(p)]]);

beforeEach(async () => {
  await AsyncStorage.clear();
  mockSignOut.mockClear();
  mockFetchProfile.mockResolvedValue({ data: null, error: { message: 'offline' } });
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { jest.restoreAllMocks(); });

it('opens right away, without waiting for the session check', async () => {
  await save(user, profile);
  mockGetSession.mockReturnValue(new Promise(() => undefined));
  await start();
  await waitFor(() => expect(ctx.initialized && !ctx.loading).toBe(true));
  expect(ctx.profile?.displayname).toBe('Me');
});

it('offline with a valid token: stays open with the saved profile', async () => {
  await save(user, profile);
  mockGetSession.mockResolvedValue({ data: { session: { user } }, error: null });
  await start();
  await settle();
  expect(ctx.user?.id).toBe('me');
  expect(ctx.profile?.displayname).toBe('Me');
});

it('offline with an expired token: stays open and is still saved for the next launch', async () => {
  await save(user, profile);
  mockGetSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('offline', 0) });
  await start();
  await settle();
  await act(async () => mockEmit('INITIAL_SESSION', null));
  expect(ctx.user?.id).toBe('me');
  expect(mockSignOut).not.toHaveBeenCalled();
  expect(await AsyncStorage.getItem('user')).not.toBeNull();
  expect(await AsyncStorage.getItem('profile')).not.toBeNull();
});

it.each([
  ['the server rejects the login', { data: { session: null }, error: new AuthApiError('revoked', 400, 'refresh_token_not_found') }],
  ['there is no stored login', { data: { session: null }, error: null }],
])('signs out and forgets the saved account when %s', async (_name, result) => {
  await save(user, profile);
  mockGetSession.mockResolvedValue(result);
  await start();
  await settle();
  expect(ctx.user).toBeNull();
  expect(ctx.profile).toBeNull();
  expect(await AsyncStorage.getItem('user')).toBeNull();
  expect(await AsyncStorage.getItem('profile')).toBeNull();
});

it('signs out when the server ends the session later', async () => {
  await save(user, profile);
  mockGetSession.mockResolvedValue({ data: { session: { user } }, error: null });
  await start();
  await settle();
  await act(async () => mockEmit('SIGNED_OUT', null));
  expect(ctx.user).toBeNull();
});

it("does not use a saved profile that belongs to another account", async () => {
  await save(user, { ...profile, id: 'someone-else' });
  mockGetSession.mockReturnValue(new Promise(() => undefined));
  await start();
  await settle();
  expect(ctx.user).toBeNull();
  expect(ctx.initialized).toBe(false);
});
