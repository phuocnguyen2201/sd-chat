// chat room can edit room name and avatar and 2 panels to display images and files
import { useEffect, useState } from 'react';
import { TextInput, TouchableOpacity, Text, Image, ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Box } from '@/components/ui/box';
import { supabase } from '@/utility/connection';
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
import { Spinner } from '@/components/ui/spinner';
import { conversationAPI } from '@/utility/messages';
import { Files, Message } from '@/utility/types/supabse';
import { Grid, GridItem } from '@/components/ui/grid';
import { Card } from '@/components/ui/card';
import { Heading } from '@/components/ui/heading';
import ZoomImage from '@/components/ZoomImage';
import EncryptedAttachment from '@/components/EncryptedAttachment';
import { useSession } from '@/utility/session/SessionProvider';

export default function ChatRoomEditing() {
  const { user, isDarkMode, getConversationKey } = useSession();
  const router = useRouter();
  const { conversation_id, displayName } = useLocalSearchParams<{
    conversation_id?: string;
    displayName?: string;
  }>();
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [name, setName] = useState(displayName || '');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [showActionSheet, setShowActionSheet] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [activeImageUrl, setActiveImageUrl] = useState<string>('');
  const [isGroup, setIsGroup] = useState(false);
  const [conversationKey, setConversationKey] = useState<Uint8Array | null>(null);

  useEffect(() => {
    if (!conversation_id) return;
    getConversationKey(conversation_id).then(setConversationKey);
  }, [conversation_id, getConversationKey]);
  const pickImage = async () => {
    handleDeviceFilePath.pickImageFromAlbumOrGallery().then((result) => {
      if (result != null)
      {
        setLoading(true);
        storageAPIs.resizedImage(result).then((data) => {

          storageAPIs.uploadAvatarToSupabase(data, conversation_id || '')
          .then((data) => {
            if(data.msg?.success)
              setAvatarUri(data.msg?.avatar_url || '');

            if(data.msg.data) {
               let avatar: Files = data.msg?.data;
              avatar.conversation_id = conversation_id;

              filesAPI.selectFileGroup(conversation_id ?? '').then((data) => {
                if(data?.data?.id){

                  avatar.id = data.data.id;
                  filesAPI.updateFileGroup(avatar);
                }
                else
                  filesAPI.insertFileGroup(avatar);
              })
            }

          })
          .finally(async () => {
            setShowActionSheet(false);
            setLoading(false);
          });
        });
       
      }});
  };
  const takePicture = async ()=> {
    handleDeviceFilePath.takePicture().then((result) => {
      if (result != null)
      {
        setLoading(true);
        storageAPIs.resizedImage(result).then((data) => {
          //last parameter to updateload to group
          storageAPIs.uploadAvatarToSupabase(data, conversation_id || '').then((data) => {

            if(data.msg?.success)
              setAvatarUri(data.msg?.avatar_url || '');

            if(data.msg.data) {
               let avatar: Files = data.msg?.data;
              avatar.conversation_id = conversation_id;

              filesAPI.selectFileGroup(conversation_id ?? '').then((data) => {
                if(data?.data?.id){

                  avatar.id = data.data.id;
                  filesAPI.updateFileGroup(avatar);
                }
                else
                  filesAPI.insertFileGroup(avatar);
              })
            }
          })
          .finally(async () => {
            setShowActionSheet(false);
            setLoading(false);
          });
        })

      }});
  }

  const handleSave = async () => {

    if(!name) return;

    const { error } = await supabase
    .from('conversations')
    .update({name: name})
    .eq('id', conversation_id)

    if(error) throw error?.message
    router.back();
  };

  const loadAvatar = async () => {
    const avatarRes = await conversationAPI.getCurrentConversation(conversation_id || '');
    if(avatarRes?.data){

      const convertedData = avatarRes.data;

      setIsGroup(convertedData?.is_group)

      if(convertedData?.is_group) {
        const avatar = utilityFunction.buildFileUrl(convertedData.files_group?.[0]);
        setAvatarUri(avatar)
      }
      else{
         const participantAvatar =
                    convertedData.conversation_participants?.[1]?.profiles?.id == user?.id
                      ?  convertedData.conversation_participants?.[0]?.profiles.files_profiles?.[0]
                      : convertedData.conversation_participants?.[1]?.profiles.files_profiles?.[0];
          const buildURL = utilityFunction.buildFileUrl(participantAvatar || null);
        setAvatarUri(buildURL)
      }
    }
  }

  const loadFilesAndImages = async () => {
    const fileAndImage = await filesAPI.getFilesAndImagesOnly({conversation_id: conversation_id})
    if(fileAndImage?.data && fileAndImage?.data?.length > 0){
         
        setMessages(fileAndImage.data)
    }
  }

  useEffect(() =>{
    if( avatarUri != null || messages.length > 0 ) return;

    loadAvatar();
    loadFilesAndImages();

  },[avatarUri, messages])

  const renderMessageContent = (m: Message, msgType: string) => {
    if (msgType.includes('image')) {
      return (
        <EncryptedAttachment
          message={m}
          file={m?.files?.[0] ?? null}
          conversationKey={conversationKey}
          kind="image"
          onPressImage={(uri) => {
            setActiveImageUrl(uri);
            setModalVisible(true);
          }}
        />
      );
    }

    if (msgType.includes('file')) {
      return (
        <EncryptedAttachment
          message={m}
          file={m?.files?.[0] ?? null}
          conversationKey={conversationKey}
          kind="file"
          isCurrentUser={isDarkMode === 'dark'}
        />
      );
    }

    return null;
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" className={`${isDarkMode == "dark"? 'bg-black':'bg-white'}`} contentContainerStyle={{ padding: 16 }}>
      <Box className="items-center mb-6 border border-gray-200 dark:border-gray-800">
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={isGroup ? 'Change group photo' : 'Change photo'}
          onPress={() => setShowActionSheet(true)}
        >
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={{ width: 100, height: 100, borderRadius: 50 }} />
          ) : (
            <Box
              className="bg-gray-300 dark:bg-gray-700 rounded-full items-center justify-center px-2"
              style={{ width: 100, height: 100 }}
            >
              <Text className="text-center text-gray-700 dark:text-gray-200">Select Avatar</Text>
            </Box>
          )}
        </TouchableOpacity>
        </Box>
        <Box className="mb-4">
            { isGroup ? (
              <>
                <Text className={`mb-2 text-lg ${isDarkMode == "dark"? 'text-white':'text-black'} font-semibold`}>Group Name</Text>
                  <TextInput
                    accessibilityLabel="Group name"
                    value={name}
                    onChangeText={setName}
                    placeholder="Enter room name"
                    className={`border border-gray-300 rounded px-3 py-2 ${isDarkMode == "dark"? 'text-white':'text-black'}`}
                  />
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={handleSave}
                  className="min-h-12 justify-center bg-blue-600 rounded px-4 py-2 items-center mt-2"
                  >
                  <Text className="text-white font-semibold">Save</Text>
              </TouchableOpacity>
              </>
            ) : (
              <Heading>{name}</Heading>
            )}
        </Box>

       

        <Card size="md" variant="elevated" className="m-3">
            <Heading size="md" className="mb-1">
                Images & Files
            </Heading>
        </Card>

        <Grid
            className="gap-4"
            _extra={{
                className: 'grid-cols-8',
            }}
        >

        {messages?.length > 0? messages.map((m) => {
            const msg_type = m.message_type? m.message_type : '';
            return(

                <GridItem
                    key={`${m.id}-${m.conversation_id}`}
                    className="bg-background-50 p-4 rounded-md text-center"
                    _extra={{
                    className: 'col-span-4',
                    }}
                >
                    {renderMessageContent(m, msg_type)}
                </GridItem>

            )
        }):
          <GridItem  
          className="bg-background-50 p-6 rounded-md"
          _extra={{ className: 'col-span-8' }}>
            <Text className="text-gray-600 dark:text-gray-400 text-center">No images and files yet.</Text>
          </GridItem>}
        </Grid>

        {/* ZoomImage Modal - Rendered at top level */}
        <ZoomImage
            image={activeImageUrl}
            visible={modalVisible}
            onClose={() => setModalVisible(false)}
        />

        {/* <AlertDialogBackdrop /> */}
        <Actionsheet isOpen={showActionSheet} onClose={() => setShowActionSheet(false)}>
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
                {loading ? <Spinner size="large" color="grey"/> : null}
            </ActionsheetItem>
            </ActionsheetContent>
        </Actionsheet>
    </ScrollView>
  );
}