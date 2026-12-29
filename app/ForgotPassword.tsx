import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { Heading } from '@/components/ui/heading';
import { Button, ButtonText } from '@/components/ui/button';
import { Input, InputField } from '@/components/ui/input';
import { StatusText } from '@/components/StatusText';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';
import { newPasswordProblem } from '@/utility/auth/passwordPolicy';
import { startPasswordReset } from '@/utility/auth/passwordReset';

const RESEND_COOLDOWN_SECONDS = 60;
const locators = automationLocatorsDataState.forgotPasswordScreen;

/** Email, then the emailed code with a new password, then back to log in with it. */
export default function ForgotPassword() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? '');
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const reset = useRef<ReturnType<typeof startPasswordReset> | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  // Runs one step: shows the message it returns, or true when it worked.
  const run = async (step: () => Promise<string | null>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError('');
    try {
      const problem = await step();
      setError(problem ?? '');
      return !problem;
    } catch (e) {
      console.warn('Password reset:', e);
      setError('Something went wrong. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const sendCode = async () => {
    const sent = await run(async () => {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'Please enter a valid email address';
      reset.current = startPasswordReset(email.trim());
      return reset.current.sendCode();
    });
    if (!sent) return;
    setCode('');
    setCodeSent(true);
    setCooldown(RESEND_COOLDOWN_SECONDS);
  };

  const savePassword = async () => {
    const saved = await run(async () => {
      if (!/^\d{6,10}$/.test(code.trim())) return 'Enter the code from the email';
      if (newPassword !== confirmPassword) return 'Passwords do not match';
      // Before the code is used up. Same rules as sign-up (security #14).
      return (await newPasswordProblem(newPassword)) ?? reset.current!.finish(code.trim(), newPassword);
    });
    if (!saved) return;
    router.replace({ pathname: '/login', params: { email: email.trim() } });
    Alert.alert('Password changed', 'Log in with your new password. Your other devices are signed out.');
  };

  return (
    <Box className="flex-1 bg-background-0">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24, paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }}
      >
        <VStack space="md" className="w-full max-w-md self-center">
          <Heading size="lg">Forgot password</Heading>
          {codeSent ? (
            <>
              <StatusText
                message={`If ${email.trim()} has an account, we've sent a code to it. Enter it here with a new password.`}
              />
              <Text size="sm">
                Your chats stay on this phone. On a new phone, the password alone does not bring back old messages: you
                also need your other device or your key backup.
              </Text>
              <Input className="min-h-12">
                <InputField
                  testID={locators.codeInput}
                  placeholder="Code from the email"
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  maxLength={10}
                  value={code}
                  onChangeText={setCode}
                />
              </Input>
              <Input className="min-h-12">
                <InputField
                  testID={locators.newPasswordInput}
                  placeholder="New Password"
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  value={newPassword}
                  onChangeText={setNewPassword}
                />
              </Input>
              <Input className="min-h-12">
                <InputField
                  testID={locators.confirmPasswordInput}
                  placeholder="Confirm Password"
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                />
              </Input>
            </>
          ) : (
            <>
              <Text>Enter your email and we&apos;ll send you a code to set a new password.</Text>
              <Input className="min-h-12">
                <InputField
                  testID={locators.emailInput}
                  accessibilityLabel="Email"
                  placeholder="Enter your email"
                  autoCapitalize="none"
                  autoComplete="email"
                  keyboardType="email-address"
                  value={email}
                  onChangeText={setEmail}
                />
              </Input>
            </>
          )}
          {error !== '' && <StatusText message={error} className="text-sm text-red-700 dark:text-red-400" />}
          <Button
            testID={codeSent ? locators.savePasswordButton : locators.sendCodeButton}
            size="xl"
            onPress={codeSent ? savePassword : sendCode}
            isDisabled={busy}
          >
            <ButtonText>{busy ? 'Loading...' : codeSent ? 'Change password' : 'Send code'}</ButtonText>
          </Button>
          {codeSent && (
            <Button
              testID={locators.resendCodeButton}
              variant="outline"
              className="min-h-12"
              onPress={sendCode}
              isDisabled={busy || cooldown > 0}
            >
              <ButtonText>{cooldown > 0 ? `Send a new code (${cooldown}s)` : 'Send a new code'}</ButtonText>
            </Button>
          )}
          <Pressable
            testID={locators.backToLoginLink}
            accessibilityRole="button"
            onPress={() => router.replace('/login')}
            className="min-h-12 items-center justify-center"
          >
            <Text className="font-semibold">Back to login</Text>
          </Pressable>
        </VStack>
      </ScrollView>
    </Box>
  );
}
