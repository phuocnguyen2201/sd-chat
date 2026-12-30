/** Settings: each row is one button that says its name, value and what it does. */
import { beforeEach, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockPush = jest.fn();
const mockSetThemeMode = jest.fn();
const mockUpdatePassword = jest.fn(async (_password: string) => ({ data: null, error: null }));
const mockVerify = jest.fn(async (_email: string, _password: string): Promise<any> => ({ ok: true }));
const mockSession = {
  user: { id: 'me', email: 'me@example.com' },
  profile: { displayname: 'Ana', files_profiles: [] },
  themeMode: 'system',
  isDarkMode: 'light',
  setThemeMode: mockSetThemeMode,
  refreshProfile: jest.fn(),
  logout: jest.fn(),
};
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({
  ...(jest.requireActual('react-native-safe-area-context') as object),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('nativewind', () => ({
  ...(jest.requireActual('nativewind') as object),
  useColorScheme: () => ({ colorScheme: 'light', setColorScheme: () => undefined }),
}));
jest.mock('@/utility/connection', () => ({ supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
jest.mock('@/utility/session/SessionProvider', () => ({ useSession: () => mockSession }));
jest.mock('@/utility/handleStorage', () => ({ utilityFunction: { buildFileUrl: () => '' } }));
jest.mock('@/utility/messages', () => ({
  authAPI: { updatePassword: (password: string) => mockUpdatePassword(password) },
  profileAPI: {},
}));
jest.mock('@/utility/account/deleteAccount', () => ({}));
jest.mock('@/utility/auth/ConfirmIdentityProvider', () => ({
  useConfirmIdentity: () => ({ confirmIdentity: jest.fn(), managePin: jest.fn() }),
}));
jest.mock('@/utility/auth/AppPin', () => ({ AppPin: { hasPin: async () => true } }));
jest.mock('@/utility/auth/verifyAccountPassword', () => ({
  verifyAccountPassword: (email: string, password: string) => mockVerify(email, password),
}));
jest.mock('@/utility/auth/leakedPassword', () => ({ checkLeakedPassword: async () => 'ok', LEAKED_PASSWORD_MESSAGE: '' }));

import Settings from '@/app/tabs/(tabs)/Settings';
import SecurityBackup from '@/app/tabs/managekeys/SecurityBackup';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';

const open = (screenUnderTest: React.ReactElement) =>
  render(<GluestackUIProvider mode="light">{screenUnderTest}</GluestackUIProvider>);
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

beforeEach(() => {
  jest.clearAllMocks();
});

it.each([
  ['Security & Backup', undefined, 'Opens keys, biometrics and app PIN'],
  ['Archived chats', undefined, 'Opens chats with deleted accounts'],
  ['Dark Mode', 'Default', 'Choose default, light or dark'],
  ['Display Name', 'Ana', 'Changes the name other people see'],
  ['Password', 'Hidden', 'Changes your password'],
])('%s is one button with its value and hint', async (name, value, hint) => {
  await open(<Settings />);
  const row = screen.getByRole('button', { name });
  expect(row.props.accessibilityHint).toBe(hint);
  expect(row.props.accessibilityValue?.text).toBe(value);
});

it('leaves only the three account buttons apart from the rows', async () => {
  await open(<Settings />);
  for (const gone of ['Open', 'Edit', 'Change']) expect(screen.queryByText(gone)).toBeNull();
  expect(screen.queryByRole('switch')).toBeNull();
  for (const kept of ['Delete Account', 'Switch Account', 'Sign Out']) expect(screen.getByText(kept)).toBeTruthy();
});

it('Security & Backup rows say what they do too', async () => {
  await open(<SecurityBackup />);
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'App PIN' }).props).toMatchObject({
      accessibilityValue: { text: 'Set' },
      accessibilityHint: 'Changes your app PIN',
    })
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Key Management' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/tabs/managekeys/ManageKeys' });
});

it('Dark Mode opens a sheet with three options, the current one checked', async () => {
  await open(<Settings />);
  await fireEvent.press(screen.getByRole('button', { name: 'Dark Mode' }));
  expect(screen.getByRole('radio', { name: 'Default', checked: true })).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Light', checked: false })).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Dark', checked: false }));
  expect(mockSetThemeMode).toHaveBeenCalledWith('dark');
});

const fillPasswords = async (current: string, next: string, confirm: string) => {
  await fireEvent.press(screen.getByRole('button', { name: 'Password' }));
  await fireEvent.changeText(screen.getByPlaceholderText('Current Password'), current);
  await fireEvent.changeText(screen.getByPlaceholderText('New Password'), next);
  await fireEvent.changeText(screen.getByPlaceholderText('Confirm Password'), confirm);
};

it('changes the password only after the current one is checked', async () => {
  await open(<Settings />);
  await fillPasswords('Old-pass-1', 'New-pass-1', 'New-pass-1');
  mockVerify.mockResolvedValueOnce({ ok: false, message: 'That password is not correct.' });
  await fireEvent.press(screen.getByText('Update'));
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Error', 'That password is not correct.'));
  expect(mockUpdatePassword).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByText('Update'));
  await waitFor(() => expect(mockUpdatePassword).toHaveBeenCalledWith('New-pass-1'));
  expect(mockVerify).toHaveBeenLastCalledWith('me@example.com', 'Old-pass-1');
  expect(await screen.findByText('Password updated successfully')).toBeTruthy();
});

it('forgets typed passwords when the dialog is cancelled', async () => {
  await open(<Settings />);
  await fillPasswords('Old-pass-1', 'New-pass-1', 'other');
  await fireEvent.press(screen.getByText('Update'));
  expect(alert).toHaveBeenCalledWith('Error', 'Passwords do not match');
  await fireEvent.press(screen.getByText('Cancel'));
  await fireEvent.press(screen.getByRole('button', { name: 'Password' }));
  expect(screen.getByPlaceholderText('Current Password').props.value).toBe('');
});
