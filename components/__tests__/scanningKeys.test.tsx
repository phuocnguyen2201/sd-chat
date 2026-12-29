/** ScanningKeys: signed in without a key, another account must stay reachable. */
import { beforeEach, expect, it, jest } from '@jest/globals';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';

const mockPush = jest.fn();
let mockParams: { recovery?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: (href: unknown) => mockPush(href), replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('nativewind', () => ({
  ...(jest.requireActual('nativewind') as object),
  useColorScheme: () => ({ colorScheme: 'light', setColorScheme: () => undefined }),
}));
jest.mock('@/utility/session/SessionProvider', () => ({ useSession: () => ({ user: { id: 'me' }, profile: {} }) }));
jest.mock('@/utility/securedMessage/ConversationKeyManagement', () => ({}));
jest.mock('@/utility/securedMessage/secured', () => ({}));
jest.mock('@/utility/securedMessage/IdentityKeyGuard', () => ({}));
jest.mock('@/utility/securedMessage/LocalPairingCode', () => ({}));
jest.mock('@/utility/securedMessage/LocalKeyTransfer', () => ({}));
jest.mock('@/utility/securedMessage/ImportScannedIdentityKey', () => ({}));
jest.mock('@/utility/securedMessage/DevicePairing', () => ({
  DevicePairing: { publicKey: () => null, kemPublicKey: () => null, reset: () => undefined },
}));
jest.mock('@/utility/account/deleteAccount', () => ({}));
jest.mock('@/utility/auth/ConfirmIdentityProvider', () => ({ useConfirmIdentity: () => ({}) }));
jest.mock('@/components/QrScannerView', () => ({ QrScannerView: () => null }));

import ScanningKeys from '@/app/tabs/managekeys/ScanningKeys';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';

const open = () => render(<GluestackUIProvider mode="light"><ScanningKeys /></GluestackUIProvider>);
const name = 'Sign in to a different account';

beforeEach(() => {
  mockPush.mockClear();
});

it('offers another account when this device has no key', async () => {
  mockParams = { recovery: '1' };
  await open();
  await fireEvent.press(screen.getByRole('button', { name }));
  expect(mockPush).toHaveBeenCalledWith('/login');
});

it('does not offer it during normal key sync', async () => {
  mockParams = {};
  await open();
  expect(screen.queryByText(name)).toBeNull();
});
