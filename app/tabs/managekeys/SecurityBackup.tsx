import { useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { StatusText } from '@/components/StatusText';
import { SettingsRow } from '@/components/SettingsRow';
import { useSession } from '@/utility/session/SessionProvider';
import { useConfirmIdentity } from '@/utility/auth/ConfirmIdentityProvider';
import { AppPin } from '@/utility/auth/AppPin';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';

/*
  Security & Backup, opened from Settings: key management (share, receive,
  back up), biometrics and the app PIN, kept off the main Settings screen.
*/
export default function SecurityBackup() {
  const router = useRouter();
  const { user } = useSession();
  const { managePin } = useConfirmIdentity();
  const [hasAppPin, setHasAppPin] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (!user?.id) return;
    AppPin.hasPin(user.id).then(setHasAppPin).catch(() => setHasAppPin(false));
  }, [user?.id]);

  async function handleManagePin(): Promise<void> {
    const changed = await managePin();
    if (user?.id) {
      setHasAppPin(await AppPin.hasPin(user.id));
    }
    if (changed) {
      setSuccessMessage('App PIN saved');
      setTimeout(() => setSuccessMessage(''), 3000);
    }
  }

  return (
    <ScrollView className="flex-1 px-4 md:px-6 lg:px-8">
      <Box className="p-6">
        <Text className="text-gray-600 dark:text-gray-400 mb-6">Protect your account and the keys that unlock your chats</Text>

        {successMessage ? (
          <Box className="bg-green-100 p-3 rounded-lg mb-4">
            <StatusText message={successMessage} className="text-green-800" />
          </Box>
        ) : null}

        <SettingsRow
          testID={automationLocatorsDataState.settingsScreen.manageKeysButton}
          title="Key Management"
          description="Share, receive and back up your keys"
          hint="Share, receive and back up your keys"
          onPress={() => router.push({ pathname: '/tabs/managekeys/ManageKeys' })}
        />

        <SettingsRow
          testID={automationLocatorsDataState.settingsScreen.manageBiometricsButton}
          title="Biometric Authentication"
          description="Face ID or fingerprint"
          hint="Turns Face ID or fingerprint on or off"
          onPress={() =>
            router.push({
              pathname: '/tabs/managekeys/EnableBiometric',
              params: { previousScreen: 'setting' },
            })
          }
        />

        {/* App PIN: the fallback when Face ID / fingerprint is not available */}
        <SettingsRow
          testID={automationLocatorsDataState.settingsScreen.manageAppPinButton}
          title="App PIN"
          value={hasAppPin ? 'Set' : 'Not set'}
          hint={hasAppPin ? 'Changes your app PIN' : 'Sets up an app PIN'}
          onPress={handleManagePin}
        />
      </Box>
    </ScrollView>
  );
}
