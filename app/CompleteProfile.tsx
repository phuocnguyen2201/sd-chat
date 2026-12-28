
import { Heading } from '@/components/ui/heading';
import { signOutThisDevice } from '@/utility/auth/signOutThisDevice';
import { Text } from '@/components/ui/text';
import { useState, useEffect } from 'react';
import { supabase } from '../utility/connection';
import { Box } from '@/components/ui/box';
import { FormControl} from '@/components/ui/form-control';
import { VStack } from '@/components/ui/vstack';
import { Input, InputField } from '@/components/ui/input';
import { Button, ButtonText } from '@/components/ui/button';
import { profileAPI } from '@/utility/messages';
import { router } from 'expo-router';
import { Divider } from '@/components/ui/divider';
import { Files, UserProfile } from '@/utility/types/supabse';
import { Pressable, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner } from '@/components/ui/spinner';

import { Avatar, AvatarFallbackText, AvatarImage, AvatarBadge } from '@/components/ui/avatar';
import { handleDeviceFilePath, storageAPIs, utilityFunction, filesAPI } from '@/utility/handleStorage';
import {
  Actionsheet,
  ActionsheetContent,
  ActionsheetItem,
  ActionsheetItemText,
  ActionsheetDragIndicator,
  ActionsheetDragIndicatorWrapper,
  ActionsheetBackdrop,
} from '@/components/ui/actionsheet';
import { useSession } from '@/utility/session/SessionProvider';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';
import { inputFocusClassName } from '@/constants/inputStyles';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Constants } from '@/constants/Constants';

export default function CompleteProfile() {
  const insets = useSafeAreaInsets();

  const Const = Constants.ASYNC_STORAGE_KEYS;
  const { user, profile, refreshProfile } = useSession();

  const [ displayName, setDisplayName] = useState<string>('');

  const [ loading, setLoading ] = useState<boolean>(false);
  
  const [ avatar, setAvatar] = useState<string>('');

  const [ showActionsheet, setShowActionsheet] = useState<boolean>(false);

  function pickImage() {
    handleDeviceFilePath.pickImageFromAlbumOrGallery().then((result) => {
      if (result != null)
      {
        setLoading(true);
        storageAPIs.resizedImage(result).then((data) => {

          storageAPIs.uploadAvatarToSupabase(data, user?.id || '')
          .then((data) => {
            if (data.msg?.success)
              setAvatar(data.msg?.avatar_url || '');

            if (data.msg?.data) {
              const avatar: Files = data.msg?.data;
              avatar.profile_id = user?.id || '';
              
              filesAPI.insertFileProfile(avatar);
            }
          })
          .finally(async () => {
            setShowActionsheet(false);
            setLoading(false);
          });
        });
       
      }});
  }

  function takePicture() {
    handleDeviceFilePath.takePicture().then((result) => {
      if (result != null)
      {
        setLoading(true);
        storageAPIs.resizedImage(result).then((data) => {
          
          storageAPIs.uploadAvatarToSupabase(data, user?.id || '')
          .then((data) => {

            if(data.msg?.success)
              setAvatar(data.msg?.avatar_url || '');

            if(data.msg?.data) {
              let avatar: Files = data.msg?.data;
              avatar.profile_id = user?.id;
              filesAPI.insertFileProfile(avatar);
            }
              
          })
          .finally(async () => {
            setShowActionsheet(false);
            setLoading(false);
          });
        })

      }});
    }   
    const updateProfile = async () => {
      const profile: Partial<Pick<UserProfile, 'id'| 'displayname'>> = {
        id: user?.id as string,
        displayname: displayName
      };

      const response = await profileAPI.updateProfile(profile);
      
      if (response.error) {
        console.error('Error creating profile:', response.error);
      }
      else {
        const touchID = await AsyncStorage.getItem(Const.TOUCH_ID+user?.id);
        const faceID = await AsyncStorage.getItem(Const.FACE_ID+user?.id);
        const skipped = await AsyncStorage.getItem(Const.SKIP+user?.id);

        if ((touchID === 'true' || faceID === 'true') && skipped === 'true') {
          router.replace({
            pathname: '/tabs/(tabs)/Chat',
          });
        }
        else {
          router.replace({
            pathname: '/tabs/managekeys/EnableBiometric',
          })
        }
        
      }
    };

    useEffect(() => {
      if(profile?.files_profiles) {
        const avatar = utilityFunction.buildFileUrl(profile.files_profiles[0])
        setAvatar(avatar)
      }

      refreshProfile();
    },[])

  return (
    <Box className="flex-1 bg-background-900 h-[100vh]">
      <Box className="absolute h-[500px] w-[500px] lg:w-[700px] lg:h-[700px]">

        </Box>
         {/* Scrolls when large text makes the form taller than the screen. */}
         <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}>
         <Box className="flex grow items-center mx-5 lg:my-24 lg:mx-32 py-safe">
                  <Box className="grow justify-center items-center h-auto w-[300px] lg:h-auto lg:w-[400px]">
         {/*
           The surface here is `background-900`, which gluestack mirrors across
           themes - dark under the light theme, light under the dark one. The
           typography scale is mirrored the same way, so `typography-100` stays
           legible against it in both without any branch on the theme.
         */}
         <FormControl className="p-4 border border-outline-200 rounded-lg w-full mb-6">
            <Heading className="text-typography-100 mb-2" size="lg">Complete the profile</Heading>
            <VStack className="gap-4">
              <VStack space="lg">
                <Text className="text-typography-100">Display Name</Text>
                <Input className={inputFocusClassName}>
                  <InputField testID={automationLocatorsDataState.completeProfileScreen.displayNameInput} accessibilityLabel="Display name" type="text" className="text-typography-100" value={displayName} onChangeText={setDisplayName} />
                </Input>
                <Box className="flex-row flex-wrap justify-between gap-2 mt-4">

                <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={() => {
                  setShowActionsheet(true);

                }
              }>
                  <Avatar testID={automationLocatorsDataState.completeProfileScreen.avatarImage} size="xl" className='bg-background-200'>
                    <AvatarFallbackText>{displayName}</AvatarFallbackText>
                    <AvatarImage
                      source={{
                        uri: `${avatar}`,
                      }}
                    />
                  </Avatar>
            </Pressable>

                </Box>
              </VStack>
           
              <VStack>
                <Button testID={automationLocatorsDataState.completeProfileScreen.saveProfileButton} className="p-0" size='xl'  
                    onPress={updateProfile}>
                <ButtonText>Save</ButtonText>
              </Button></VStack>

              <Divider className="my-0.5 mb-4" />

              <VStack>
                <Button testID={automationLocatorsDataState.completeProfileScreen.backButton} className="p-0" size='xl'  
                    onPress={async () => {
                      await signOutThisDevice(user?.id);
                       router.push('/');
                    }}>
                <ButtonText>Back to Home</ButtonText>
              </Button></VStack>
            </VStack>
          </FormControl>
         {/* <AlertDialogBackdrop /> */}
      <Actionsheet testID={automationLocatorsDataState.completeProfileScreen.dialogBackdrop} isOpen={showActionsheet} onClose={() => setShowActionsheet(false)}>
        <ActionsheetBackdrop />
        <ActionsheetContent>
          <ActionsheetDragIndicatorWrapper>
            <ActionsheetDragIndicator />
          </ActionsheetDragIndicatorWrapper>
          <ActionsheetItem testID={automationLocatorsDataState.completeProfileScreen.takePhotoButton} onPress={takePicture}>
            <ActionsheetItemText>Take Photo</ActionsheetItemText>
          </ActionsheetItem>
          <ActionsheetItem testID={automationLocatorsDataState.completeProfileScreen.selectFromAlbumButton} onPress={pickImage}>
            <ActionsheetItemText>Select from album</ActionsheetItemText>
            {loading ? <Spinner size="large" color="grey"/> : null}
          </ActionsheetItem>
        </ActionsheetContent>
      </Actionsheet>
        </Box>
      </Box>
      </ScrollView>
    </Box>
  );
}
