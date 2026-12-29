/** Forgot password: what is sent to Supabase, and what the user is told. */
import { beforeEach, expect, it, jest } from '@jest/globals';
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

const mockAuth = {
  resetPasswordForEmail: jest.fn<(email: string) => Promise<any>>(),
  verifyOtp: jest.fn<(params: object) => Promise<any>>(),
  updateUser: jest.fn<(params: object) => Promise<any>>(),
  signOut: jest.fn<(params: object) => Promise<any>>(),
};
const mockCreateClient = jest.fn((..._args: any[]) => ({ auth: mockAuth }));
jest.mock('@supabase/supabase-js', () => ({
  ...(jest.requireActual('@supabase/supabase-js') as object),
  createClient: (...args: any[]) => mockCreateClient(...args),
}));

import { startPasswordReset } from '../passwordReset';

const ok = { data: {}, error: null };
const fails = (error: Error) => ({ data: null, error });
const offline = fails(new AuthRetryableFetchError('no network', 0));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  mockAuth.resetPasswordForEmail.mockResolvedValue(ok);
  mockAuth.verifyOtp.mockResolvedValue(ok);
  mockAuth.updateUser.mockResolvedValue(ok);
  mockAuth.signOut.mockResolvedValue(ok);
});

it('uses a client that saves no session, so the code alone signs nobody in', () => {
  startPasswordReset('a@b.c');
  expect(mockCreateClient.mock.calls[0][2]).toMatchObject({ auth: { persistSession: false, autoRefreshToken: false } });
});

it('checks the code, sets the password, then signs every session out', async () => {
  expect(await startPasswordReset('a@b.c').finish('12345678', 'New-pass-1')).toBeNull();
  expect(mockAuth.verifyOtp).toHaveBeenCalledWith({ email: 'a@b.c', token: '12345678', type: 'recovery' });
  expect(mockAuth.updateUser).toHaveBeenCalledWith({ password: 'New-pass-1' });
  expect(mockAuth.signOut).toHaveBeenCalledWith({ scope: 'global' });
});

it('does not touch the password when the code is refused', async () => {
  mockAuth.verifyOtp.mockResolvedValue(fails(new AuthApiError('Token has expired', 403, 'otp_expired')));
  expect(await startPasswordReset('a@b.c').finish('12345678', 'New-pass-1')).toMatch(/wrong or has expired/);
  expect(mockAuth.updateUser).not.toHaveBeenCalled();
});

it('does not use the code twice when the first password is refused', async () => {
  mockAuth.updateUser.mockResolvedValueOnce(fails(new AuthApiError('same', 422, 'same_password')));
  const reset = startPasswordReset('a@b.c');
  expect(await reset.finish('12345678', 'Old-pass-1')).toMatch(/different from your old one/);
  expect(mockAuth.signOut).not.toHaveBeenCalled();
  expect(await reset.finish('12345678', 'New-pass-1')).toBeNull();
  expect(mockAuth.verifyOtp).toHaveBeenCalledTimes(1);
});

it('does not reveal that an account exists, but does say when offline', async () => {
  // Supabase only applies the per-user email limit to accounts that exist.
  mockAuth.resetPasswordForEmail.mockResolvedValueOnce(fails(new AuthApiError('wait', 429, 'over_email_send_rate_limit')));
  expect(await startPasswordReset('a@b.c').sendCode()).toBeNull();
  mockAuth.resetPasswordForEmail.mockResolvedValueOnce(offline);
  expect(await startPasswordReset('a@b.c').sendCode()).toMatch(/offline/);
});

it('still succeeds when only the final sign-out fails', async () => {
  mockAuth.signOut.mockRejectedValue(new Error('network'));
  expect(await startPasswordReset('a@b.c').finish('12345678', 'New-pass-1')).toBeNull();
});
