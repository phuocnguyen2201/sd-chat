import { createClient, isAuthRetryableFetchError } from '@supabase/supabase-js';

const OFFLINE = "You're offline. Check the connection and try again.";

/**
 * Forgot password, with a code typed into the app rather than a link: another
 * app can claim our URL scheme and catch a link.
 *
 * It has its own client that saves nothing, because on the shared one the code
 * alone would sign the user in, before a new password is set.
 *
 * Both calls resolve to a message to show, or null when they worked.
 */
export function startPasswordReset(email: string) {
  const { auth } = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL!, process.env.EXPO_PUBLIC_SUPABASE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'password-reset' },
  });
  // A code works once, so a retry after a refused password must not send it again.
  let verified = false;

  return {
    async sendCode(): Promise<string | null> {
      const { error } = await auth.resetPasswordForEmail(email);
      if (!error) return null;
      if (isAuthRetryableFetchError(error)) return OFFLINE;
      // Not shown: some errors only happen for an email that has an account.
      console.warn('Password reset email:', error.code);
      return null;
    },

    async finish(code: string, newPassword: string): Promise<string | null> {
      if (!verified) {
        const { error } = await auth.verifyOtp({ email, token: code, type: 'recovery' });
        if (error) {
          if (isAuthRetryableFetchError(error)) return OFFLINE;
          if (error.status === 429) return 'Too many attempts. Wait a few minutes and try again.';
          return 'That code is wrong or has expired. Check it, or send a new one.';
        }
        verified = true;
      }

      const { error } = await auth.updateUser({ password: newPassword });
      if (error) {
        if (isAuthRetryableFetchError(error)) return OFFLINE;
        return error.code === 'same_password'
          ? 'Choose a password that is different from your old one.'
          : error.message || 'Could not change the password. Please try again.';
      }

      // Whoever knew the old password is signed out everywhere. The password is already changed if this fails.
      await auth.signOut({ scope: 'global' }).catch(() => undefined);
      return null;
    },
  };
}
