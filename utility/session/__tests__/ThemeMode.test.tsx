/** Dark Mode: Default follows the phone, Light and Dark don't, and the choice is kept. */
import React from 'react';
import { beforeEach, expect, it, jest } from '@jest/globals';
import { act, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

let mockPhone: 'light' | 'dark' = 'light';
jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({ __esModule: true, default: () => mockPhone }));
jest.mock('@/utility/connection', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
  },
}));
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);
jest.mock('@/utility/auth/RememberedAccounts', () => ({ RememberedAccounts: {} }));
jest.mock('@/utility/handleStorage', () => ({ utilityFunction: {} }));
jest.mock('@/utility/auth/signOutThisDevice', () => ({}));
jest.mock('@/utility/securedMessage/ConversationKeyManagement', () => ({ ConversationKeyManager: {} }));
jest.mock('@/utility/localstorage/snapshot', () => ({ setSnapshotUser: () => undefined }));

import { SessionProvider, useSession } from '../SessionProvider';

let ctx: ReturnType<typeof useSession>;
const Probe = () => {
  ctx = useSession();
  return null;
};
const start = async () => {
  await render(<SessionProvider><Probe /></SessionProvider>);
  await waitFor(() => expect(ctx.initialized).toBe(true));
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

it.each([
  // saved, phone, mode, shown
  [null, 'light', 'system', 'light'],
  [null, 'dark', 'system', 'dark'],
  ['system', 'dark', 'system', 'dark'],
  ['light', 'dark', 'light', 'light'],
  ['dark', 'light', 'dark', 'dark'],
] as const)('saved %s, phone %s: mode %s, shows %s', async (saved, phone, mode, shown) => {
  if (saved) await AsyncStorage.setItem('darkmode', saved);
  mockPhone = phone;
  await start();
  await waitFor(() => expect(ctx.themeMode).toBe(mode));
  expect(ctx.isDarkMode).toBe(shown);
});

it('keeps the choice for the next launch', async () => {
  mockPhone = 'light';
  await start();
  await act(async () => { await ctx.setThemeMode('dark'); });
  expect(ctx.isDarkMode).toBe('dark');
  expect(await AsyncStorage.getItem('darkmode')).toBe('dark');
});
