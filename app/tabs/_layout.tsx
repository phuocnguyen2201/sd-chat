export {
  // Catch any errors thrown by the Layout component.
  ErrorBoundary,
} from 'expo-router';

export const unstable_settings = {
  // Ensure that reloading on `/modal` keeps a back button present.
  initialRouteName: '(tabs)',
};

import { Stack } from 'expo-router';

export default function AppLayout() {
  return (
    <Stack>
      <Stack.Screen name="(tabs)" options={{ headerShown: false, headerTitle: 'Home' }} />
      <Stack.Screen name="msg/[room_id]" />
      <Stack.Screen name="msg/ChatRoomEditing" options={{ title: 'Chat Info' }} />
      <Stack.Screen name="ArchivedChats" options={{ title: 'Archived chats' }} />
      <Stack.Screen name="managekeys/SecurityBackup" options={{ title: 'Security & Backup' }} />
      <Stack.Screen name="managekeys/ManageKeys" options={{ title: 'Manage Keys' }} />
      <Stack.Screen name='managekeys/ScanningKeys' options={{ title: 'Scan keys' }}/>
      <Stack.Screen name='managekeys/EnableBiometric' options={{ title: 'Enable Biometric Authentication'}}/>
      <Stack.Screen name='managekeys/PairingCode' options={{ title: 'Pairing Code'}}/>
      <Stack.Screen name='managekeys/BackupKey' options={{ title: 'Back Up Key'}}/>
      <Stack.Screen name='managekeys/RecoverKey' options={{ title: 'Recover From Backup'}}/>
      <Stack.Screen name='managekeys/EnterPairingCode' options={{ title: 'Enter Pairing Code'}}/>
      <Stack.Screen name='managekeys/CryptoBench' options={{ title: 'Crypto Benchmark'}}/>
    </Stack>
  );
}
