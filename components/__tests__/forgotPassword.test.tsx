/** Forgot password, from the email to the login screen. */
import { beforeEach, expect, it, jest } from '@jest/globals';
import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

const mockReplace = jest.fn();
const mockSendCode = jest.fn<() => Promise<string | null>>();
const mockFinish = jest.fn<(code: string, password: string) => Promise<string | null>>();
const mockStart = jest.fn((_email: string) => ({ sendCode: mockSendCode, finish: mockFinish }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace }),
  useLocalSearchParams: () => ({ email: 'ana@example.com' }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/utility/auth/passwordReset', () => ({ startPasswordReset: (email: string) => mockStart(email) }));
jest.mock('@/utility/auth/leakedPassword', () => ({ checkLeakedPassword: async () => 'ok', LEAKED_PASSWORD_MESSAGE: '' }));

import ForgotPassword from '@/app/ForgotPassword';

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const fill = async (code: string, password: string, confirm = password) => {
  await fireEvent.changeText(screen.getByPlaceholderText('Code from the email'), code);
  await fireEvent.changeText(screen.getByPlaceholderText('New Password'), password);
  await fireEvent.changeText(screen.getByPlaceholderText('Confirm Password'), confirm);
  await fireEvent.press(screen.getByText('Change password'));
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSendCode.mockResolvedValue(null);
  mockFinish.mockResolvedValue(null);
});

it('sends a code to the email carried over from login, then changes the password', async () => {
  await render(<ForgotPassword />);
  await fireEvent.press(screen.getByText('Send code'));
  expect(mockStart).toHaveBeenCalledWith('ana@example.com');
  // Says "if": the screen must not reveal who has an account.
  expect(await screen.findByText(/^If ana@example.com has an account/)).toBeTruthy();
  expect(screen.getByText(/^Send a new code \(\d+s\)$/)).toBeTruthy();

  await fill('12345678', 'New-pass-1');
  await waitFor(() => expect(mockFinish).toHaveBeenCalledWith('12345678', 'New-pass-1'));
  expect(mockReplace).toHaveBeenCalledWith({ pathname: '/login', params: { email: 'ana@example.com' } });
  expect(alert).toHaveBeenCalledWith('Password changed', expect.stringContaining('Log in'));
});

it('checks what was typed before the code is used up', async () => {
  await render(<ForgotPassword />);
  await fireEvent.press(screen.getByText('Send code'));
  await screen.findByPlaceholderText('Code from the email');
  await fill('123', 'New-pass-1');
  expect(await screen.findByText('Enter the code from the email')).toBeTruthy();
  await fill('12345678', 'New-pass-1', 'other');
  expect(await screen.findByText('Passwords do not match')).toBeTruthy();
  await fill('12345678', 'weak');
  expect(await screen.findByText('Password must be at least 8 characters')).toBeTruthy();
  expect(mockFinish).not.toHaveBeenCalled();
});

it('stays on the step that failed and says why', async () => {
  mockSendCode.mockResolvedValueOnce("You're offline.");
  await render(<ForgotPassword />);
  await fireEvent.press(screen.getByText('Send code'));
  expect(await screen.findByText("You're offline.")).toBeTruthy();
  expect(screen.queryByPlaceholderText('Code from the email')).toBeNull();

  await fireEvent.press(screen.getByText('Send code'));
  await screen.findByPlaceholderText('Code from the email');
  mockFinish.mockResolvedValueOnce('That code is wrong');
  await fill('12345678', 'New-pass-1');
  expect(await screen.findByText('That code is wrong')).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
});
