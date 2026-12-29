# Forgot Password Screen

**Source:** [`app/ForgotPassword.tsx`](../../app/ForgotPassword.tsx), [`utility/auth/passwordReset.ts`](../../utility/auth/passwordReset.ts)
**Route:** `/ForgotPassword`, optional `email` param

## Overview
Opened with **Forgot password?** on the login form, or in the password box of a saved account. The email is carried over.

1. Enter the email, then **Send code**.
2. Enter the code from the email and a new password twice, then **Change password**. **Send a new code** works again after 60 s.
3. Back on the login form with the email filled in. The user logs in with the new password.

## Rules
- **A code, never a link.** Another app can claim our URL scheme and catch a link.
- **Its own Supabase client**, which saves nothing. On the shared client the code alone would sign the user in before a new password is set.
- **Same message whether or not the email has an account.** Server errors when sending are logged, not shown. Being offline is shown.
- The new password is checked (sign-up rules, then known breaches) before the code is used, because a code works once. If Supabase refuses the password, the user can retry with the same code.
- All sessions of the account are signed out afterwards. An access token already issued works until it expires (up to 1 h).
- **Encryption keys are not touched.** Chats stay readable on this phone. A new phone also needs the other device or the key backup, and the screen says so.

## Setup
The "Reset password" email template must be [`supabase/templates/recovery.html`](../../supabase/templates/recovery.html). Supabase's default has a link and no code, so the flow can't be finished with it. Steps: `need-action.md`.

## Tests
- Jest: `utility/auth/__tests__/passwordReset.test.ts`, `components/__tests__/forgotPassword.test.tsx`
- Maestro: `forgot-password-form.yaml` (sends nothing), `forgot-password.yaml` (whole flow, needs a mail.tm or testmail.app account)
