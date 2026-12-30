import { useState, useEffect } from 'react';
import { Heading } from '@/components/ui/heading';
import { Text } from '@/components/ui/text';
import { StatusText } from '@/components/StatusText';
import { Spinner } from '@/components/ui/spinner';
import { Box } from '@/components/ui/box';
import { VStack } from '@/components/ui/vstack';
import { HStack } from '@/components/ui/hstack';
import { Button, ButtonText } from '@/components/ui/button';
import { Input, InputField } from '@/components/ui/input';
import { Avatar, AvatarFallbackText, AvatarImage, AvatarBadge } from '@/components/ui/avatar';
import { supabase } from '@/utility/connection';
import { ScrollView, Pressable, Alert, Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  AlertDialog,
  AlertDialogBackdrop,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogCloseButton,
  AlertDialogBody,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { Icon, CheckIcon, ChevronRightIcon, CloseIcon, SunIcon, MoonIcon } from '@/components/ui/icon';
import { authAPI, profileAPI }  from '@/utility/messages';
import {
  Actionsheet,
  ActionsheetContent,
  ActionsheetItem,
  ActionsheetItemText,
  ActionsheetDragIndicator,
  ActionsheetDragIndicatorWrapper,
  ActionsheetBackdrop,
} from '@/components/ui/actionsheet';
import { handleDeviceFilePath, storageAPIs, utilityFunction, filesAPI } from '@/utility/handleStorage';
import { useSession, type ThemeMode } from '@/utility/session/SessionProvider';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { deleteAccountAndLocalData } from '@/utility/account/deleteAccount';
import { Files } from '@/utility/types/supabse';
import { SettingsRow } from '@/components/SettingsRow';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';
import { useConfirmIdentity } from '@/utility/auth/ConfirmIdentityProvider';
import { verifyAccountPassword } from '@/utility/auth/verifyAccountPassword';
import { newPasswordProblem } from '@/utility/auth/passwordPolicy';

const THEME_LABELS: Record<ThemeMode, string> = { system: 'Default', light: 'Light', dark: 'Dark' };

export default function Settings() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [avatar, setAvatar] = useState('');
  const [displayName, setDisplayName] = useState('');
  // What the Change Display Name dialog is editing; displayName stays the saved value.
  const [draftDisplayName, setDraftDisplayName] = useState('');
  

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  const [activeDialog, setActiveDialog] = useState<'displayName' | 'password' | 'deleteAccount' | 'manageKeys' | null>(null);
  const [showActionsheet, setShowActionsheet] = useState(false);
  const [showThemeSheet, setShowThemeSheet] = useState(false);
  
  const [loading, setLoading] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  const { user, profile, themeMode, isDarkMode, setThemeMode, refreshProfile, logout } = useSession();
  const { confirmIdentity } = useConfirmIdentity();

  /*
    Keyed on the account, not on avatar/displayName: re-running whenever those
    changed refetched the profile on every keystroke (or as soon as the field was
    empty, or whenever there was no avatar) and put the old name back.
  */
  useEffect(() => {
    getProfile();
  }, [user?.id, profile])

  const getProfile = async () => {
    
    if (profile?.files_profiles) {
      const avaURL = utilityFunction.buildFileUrl(profile.files_profiles[0])
      setAvatar(avaURL)
      setDisplayName(profile.displayname||'')
    }
    else {
      const data = await authAPI.getProfileUser(user?.id ?? '');
      if (data?.data?.files_profiles) {        
        const avaURL = utilityFunction.buildFileUrl(data.data.files_profiles?.[0]);

        setAvatar(avaURL || '')
      }

      if (data?.data?.displayname) {
        setDisplayName(data.data.displayname)
      }
    }
  }

  async function updateProfile(): Promise<void> {
    setLoading(true);
    if (user?.id) {
      // updateProfile reports failure in its result rather than by rejecting.
      const { error } = await profileAPI.updateProfile({
        id: user.id,
        displayname: draftDisplayName,
      });
      setLoading(false);
      setActiveDialog(null);

      if (error) {
        Alert.alert('Error', 'Failed to update display name');
        return;
      }

      setDisplayName(draftDisplayName);
      // Keep the session's profile (used by other screens) in step with the new name.
      refreshProfile();
      setSuccessMessage('Profile updated successfully');
      setTimeout(() => setSuccessMessage(''), 3000);
  }}

  /*
    The current password is checked first (security #21). Signing in with it
    is also the "recent sign-in" that secure_password_change requires, so a
    stolen session alone cannot set a new password.
  */
  async function updatePassword(current: string, password: string, confirmPassword: string): Promise<void> {
    if (password !== confirmPassword) {
      Alert.alert('Error', 'Passwords do not match');
      return;
    }
    if (!current) {
      Alert.alert('Error', 'Enter your current password');
      return;
    }

    setLoading(true);
    try {
      const check = await verifyAccountPassword(user?.email ?? '', current);
      if (!check.ok) {
        Alert.alert('Error', check.message);
        return;
      }

      // Same rules as sign-up, then known breaches (security #14).
      const problem = await newPasswordProblem(password);
      if (problem) {
        Alert.alert('Error', problem);
        return;
      }

      const { error } = await authAPI.updatePassword(password);
      if (error) {
        const needsReauth = (error as { code?: string }).code === 'reauthentication_needed';
        Alert.alert(
          'Error',
          needsReauth
            ? 'For your security, sign out and sign back in, then change your password.'
            : error.message || 'Failed to update password'
        );
        return;
      }

      closeDialog();
      setSuccessMessage('Password updated successfully');
      setTimeout(() => setSuccessMessage(''), 3000);
    } catch (e) {
      console.warn(e);
      Alert.alert('Error', 'Failed to update password');
    } finally {
      setLoading(false);
    }
  }

  async function handleDeleteAccount(): Promise<void> {
    /*
      Close the dialog before any work starts, so the progress overlay is the
      only thing on screen and a second tap cannot start a second deletion.
    */
    setActiveDialog(null);

    // Always asked, even right after another check: this cannot be undone (security #21).
    if (!(await confirmIdentity({ reason: 'Delete your account', fresh: true }))) {
      return;
    }

    setDeletingAccount(true);

    const deleted = await deleteAccountAndLocalData(user?.id || '', !!profile?.avatar_url);

    if (!deleted) {
      setDeletingAccount(false);
      Alert.alert('Error', 'Failed to delete account');
      return;
    }

    /*
      Leave first, confirm second. Alert is a native dialog rather than part of
      this tree, so it survives the unmount and lands on top of the screen the
      user has already been moved to - no tap standing between them and a
      Settings page that belongs to an account that no longer exists.
    */
    router.replace('/');
    Alert.alert('Account deleted', 'Your account and everything on this device have been removed.');
  }

  function pickImage() {
    handleDeviceFilePath.pickImageFromAlbumOrGallery().then((result) => {
      if (result != null)
      {
        setLoading(true);
        storageAPIs.resizedImage(result).then((data) => {

          storageAPIs.uploadAvatarToSupabase(data, user?.id || '')
          .then((data) => {
            const uploadedFile = data.msg?.data;
            if (data.msg?.success && uploadedFile){
              setAvatar(data.msg?.avatar_url || '');
            
              const avatar: Files = uploadedFile;
              avatar.profile_id = user?.id;

              filesAPI.selectFileProfile(user?.id??'').then((profileData) => {
                if(profileData?.data?.id){

                  avatar.id = profileData.data.id;
                  filesAPI.updateFileProfile(avatar);
                }
                else
                  filesAPI.insertFileProfile(avatar);
              })
              
            }
          }
          )
          .finally(async () => {
            setShowActionsheet(false);
            setLoading(false);
          });
        });
       
      }});
  }

  function takePicture() {
    handleDeviceFilePath.takePicture().then((result) => {
      if (result != null) {
        setLoading(true);
        storageAPIs.resizedImage(result).then((data) => {
          storageAPIs.uploadAvatarToSupabase(data, user?.id || '')
            .then((data) => {
              const uploadedFile = data.msg?.data;
              if (data.msg?.success && uploadedFile) {
                setAvatar(data.msg?.avatar_url || '');

                const avatar: Files = uploadedFile;
                avatar.profile_id = user?.id;

                filesAPI.selectFileProfile(user?.id ?? '').then((profileData) => {
                  if (profileData?.data?.id) {
                    avatar.id = profileData.data.id;
                    filesAPI.updateFileProfile(avatar);
                  } else {
                    filesAPI.insertFileProfile(avatar);
                  }
                });
              }
            })
            .finally(async () => {
              setShowActionsheet(false);
              setLoading(false);
            });
        });
      }
    });
  }

  // Passwords typed so far don't wait in the dialog for the next time it opens.
  const closeDialog = () => {
    setActiveDialog(null);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

 
  return (
    <ScrollView className="flex-1 px-4 md:px-6 lg:px-8" contentContainerStyle={{ paddingTop: insets.top }}>
      <Box className="p-6">
        <Heading className="font-bold text-3xl mb-2">Settings</Heading>
        <Text className="text-gray-600 dark:text-gray-400 mb-6">Manage your profile and account</Text>

        {successMessage && (
          <Box className="bg-green-100 p-3 rounded-lg mb-4">
            <StatusText message={successMessage} className="text-green-800" />
          </Box>
        )}

        {/* Profile: photo (1/3) and display name (2/3) */}
        <Box className={`mb-6 p-4 ${isDarkMode == "dark"? 'bg-black border-white':'bg-white border-gray-200'} rounded-lg border`}>
          <HStack className="items-center">
            <Box className="flex-1 items-start">
              <Pressable
                testID={automationLocatorsDataState.settingsScreen.avatarImage}
                accessibilityRole="button"
                accessibilityLabel="Change profile photo"
                accessibilityHint="Take a photo or choose one from your album"
                onPress={() => setShowActionsheet(true)}>
                <Avatar size="xl">
                  <AvatarFallbackText>{displayName}</AvatarFallbackText>
                  <AvatarImage
                    source={{
                      uri: `${avatar}`,
                    }}
                  />
                </Avatar>
              </Pressable>
            </Box>
            <Pressable
              testID={automationLocatorsDataState.settingsScreen.editDisplayNameButton}
              accessibilityRole="button"
              accessibilityLabel="Display Name"
              accessibilityValue={{ text: displayName || 'Not set' }}
              accessibilityHint="Changes the name other people see"
              className="min-h-12 flex-row items-center pl-3 active:opacity-70"
              style={{ flex: 2 }}
              onPress={() => {
                setDraftDisplayName(displayName);
                setActiveDialog('displayName');
              }}
            >
              <VStack className="flex-1 pr-3">
                <Text className="text-xs text-gray-600 dark:text-gray-400">Display Name</Text>
                <Text numberOfLines={2} className="text-lg font-semibold">{displayName || 'Not set'}</Text>
              </VStack>
              {loading
                ? <Spinner size="small" color="grey" />
                : <Icon as={ChevronRightIcon} size="md" className="text-gray-600 dark:text-gray-400" />}
            </Pressable>
          </HStack>
        </Box>

        {/* Keys, biometrics and app PIN live on their own screen */}
        <SettingsRow
          testID={automationLocatorsDataState.settingsScreen.securityBackupButton}
          title="Security & Backup"
          description="Keys, biometrics and app PIN"
          hint="Opens keys, biometrics and app PIN"
          onPress={() => router.push({pathname:'/tabs/managekeys/SecurityBackup'})}
        />

        <SettingsRow
          testID={automationLocatorsDataState.settingsScreen.archivedChatsButton}
          title="Archived chats"
          description="Chats with deleted accounts"
          hint="Opens chats with deleted accounts"
          onPress={() => router.push('/tabs/ArchivedChats')}
        />

        <SettingsRow
          testID={automationLocatorsDataState.settingsScreen.darkModeButton}
          title="Dark Mode"
          value={THEME_LABELS[themeMode]}
          hint="Choose default, light or dark"
          onPress={() => setShowThemeSheet(true)}
        >
          <HStack className="items-center" space="sm">
            <Text>{THEME_LABELS[themeMode]}</Text>
            <Icon
              /* gluestack's Icon prop type omits testID even though it reaches
                 the native view. Spread, because JSX spreads are not excess
                 property checked - keeps the automation locator on the icon
                 itself rather than moving it to a wrapper. */
              {...{ testID: isDarkMode === 'dark' ? automationLocatorsDataState.settingsScreen.assertDarkMode : automationLocatorsDataState.settingsScreen.assertLightMode }}
              as={isDarkMode === 'dark' ? MoonIcon : SunIcon} className="text-info-600" size="md"/>
          </HStack>
        </SettingsRow>

        <SettingsRow
          testID={automationLocatorsDataState.settingsScreen.changePasswordButton}
          title="Password"
          value="Hidden"
          hint="Changes your password"
          onPress={() => setActiveDialog('password')}
        >
          <Text>••••••••</Text>
        </SettingsRow>
        <Button
        testID={automationLocatorsDataState.settingsScreen.deleteAccountButton}
          size="lg"
          className="bg-red-600 mb-6"
          onPress={() => setActiveDialog('deleteAccount')}
        >
          <ButtonText className="text-white">Delete Account</ButtonText>
        </Button>
        {/* Switch account: back to the remembered-account cards, still signed in */}
        <Button
          testID={automationLocatorsDataState.settingsScreen.switchAccountButton}
          size="lg"
          action="secondary"
          variant="outline"
          className="mb-6"
          onPress={() => router.push('/login')}
        >
          <ButtonText>Switch Account</ButtonText>
        </Button>
        {/* Sign Out Button */}
        <Button
        testID={automationLocatorsDataState.settingsScreen.logoutButton}
          size="lg"
          className="bg-red-600"
          onPress={async () => {
            // This device only. The account's card stays on the login screen
            // and asks for the password next time.
            await logout();
            router.replace('/');
          }}
        >
          <ButtonText className="text-white">Sign Out</ButtonText>
        </Button>
      </Box>

      {/* Unified Dialogs */}
      <AlertDialog isOpen={activeDialog !== null} onClose={closeDialog}>
        <AlertDialogBackdrop />
        <AlertDialogContent>
          <AlertDialogHeader>
            <Heading size="lg">
              {activeDialog === 'displayName' && 'Change Display Name'}
              {activeDialog === 'password' && 'Change Password'}
              {activeDialog === 'deleteAccount' && 'Delete account?'}
            </Heading>
            {activeDialog !== 'deleteAccount' && (
              <AlertDialogCloseButton onPress={closeDialog}>
                <Icon as={CloseIcon} />
              </AlertDialogCloseButton>
            )}
          </AlertDialogHeader>

          {activeDialog === 'displayName' && (
            <AlertDialogBody>
              <Input>
                <InputField
                  placeholder="Enter new display name"
                  value={draftDisplayName}
                  onChangeText={setDraftDisplayName}
                />
              </Input>
            </AlertDialogBody>
          )}

          {activeDialog === 'password' && (
            <AlertDialogBody>
              <VStack space="md">
                <Input>
                  <InputField
                    placeholder="Current Password"
                    secureTextEntry
                    autoCapitalize="none"
                    value={currentPassword}
                    onChangeText={setCurrentPassword}
                  />
                </Input>
                <Input>
                  <InputField
                    placeholder="New Password"
                    secureTextEntry
                    value={newPassword}
                    onChangeText={setNewPassword}
                  />
                </Input>
                <Input>
                  <InputField
                    placeholder="Confirm Password"
                    secureTextEntry
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                  />
                </Input>
              </VStack>
            </AlertDialogBody>
          )}

          {activeDialog === 'deleteAccount' && (
            <AlertDialogBody>
              <Text size="sm">
                Delete the account cannot be undone. Are you sure you want to delete your account?
              </Text>
            </AlertDialogBody>
          )}
          <AlertDialogFooter>
            {activeDialog === 'displayName' && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  action="secondary"
                  onPress={closeDialog}
                >
                  <ButtonText>Cancel</ButtonText>
                </Button>
                <Button
                  size="sm"
                  className="bg-blue-600"
                  onPress={() => updateProfile()}
                  disabled={loading}
                >
                  <ButtonText className="text-white">{loading ? 'Saving...' : 'Save'}</ButtonText>
                </Button>
              </>
            )}

            {activeDialog === 'password' && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  action="secondary"
                  onPress={closeDialog}
                >
                  <ButtonText>Cancel</ButtonText>
                </Button>
                <Button
                  size="sm"
                  className="bg-blue-600"
                  onPress={() => updatePassword(currentPassword, newPassword, confirmPassword)}
                  disabled={loading}
                >
                  <ButtonText className="text-white">{loading ? 'Saving...' : 'Update'}</ButtonText>
                </Button>
              </>
            )}

            {activeDialog === 'deleteAccount' && (
              <>
                <Button
                  variant="outline"
                  action="secondary"
                  onPress={closeDialog}
                  size="sm"
                >
                  <ButtonText>Cancel</ButtonText>
                </Button>
                <Button size="sm" action="negative" onPress={handleDeleteAccount} disabled={deletingAccount}>
                  <ButtonText>{deletingAccount ? 'Deleting...' : 'Delete'}</ButtonText>
                </Button>
              </>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Actionsheet isOpen={showActionsheet} onClose={() => setShowActionsheet(false)}>
        <ActionsheetBackdrop />
        <ActionsheetContent>
          <ActionsheetDragIndicatorWrapper>
            <ActionsheetDragIndicator />
          </ActionsheetDragIndicatorWrapper>
          <ActionsheetItem onPress={takePicture}>
            <ActionsheetItemText>Take Photo</ActionsheetItemText>
          </ActionsheetItem>
          <ActionsheetItem onPress={pickImage}>
            <ActionsheetItemText>Select from album</ActionsheetItemText>
          </ActionsheetItem>
        </ActionsheetContent>
      </Actionsheet>

      <Actionsheet isOpen={showThemeSheet} onClose={() => setShowThemeSheet(false)}>
        <ActionsheetBackdrop />
        <ActionsheetContent>
          <ActionsheetDragIndicatorWrapper>
            <ActionsheetDragIndicator />
          </ActionsheetDragIndicatorWrapper>
          {(Object.keys(THEME_LABELS) as ThemeMode[]).map((mode) => (
            <ActionsheetItem
              key={mode}
              testID={`${automationLocatorsDataState.settingsScreen.themeOption}-${mode}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: themeMode === mode }}
              accessibilityLabel={THEME_LABELS[mode]}
              accessibilityHint={mode === 'system' ? "Follows your phone's setting" : undefined}
              className="min-h-12"
              onPress={() => {
                setShowThemeSheet(false);
                setThemeMode(mode);
              }}
            >
              <ActionsheetItemText className="flex-1">
                {mode === 'system' ? "Default (follows your phone)" : THEME_LABELS[mode]}
              </ActionsheetItemText>
              {themeMode === mode && <Icon as={CheckIcon} className="text-info-600" />}
            </ActionsheetItem>
          ))}
        </ActionsheetContent>
      </Actionsheet>

      {/* Progress overlay for account deletion - a Modal so it covers the ScrollView */}
      <Modal visible={deletingAccount} transparent animationType="fade" statusBarTranslucent>
        <Box
          className="flex-1 items-center justify-center"
          style={{ backgroundColor: 'rgba(0, 0, 0, 0.6)' }}
        >
          <VStack
            space="md"
            className={`items-center rounded-2xl px-10 py-8 ${isDarkMode == "dark" ? 'bg-black' : 'bg-white'}`}
          >
            <Spinner size="large" color="grey" />
            <Text className="text-base font-semibold">Deleting your account</Text>
            <Text className="text-xs text-gray-600 dark:text-gray-400">This can take a moment</Text>
          </VStack>
        </Box>
      </Modal>
    </ScrollView>
  );
}
