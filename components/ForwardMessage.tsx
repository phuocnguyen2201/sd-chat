import { useState, useEffect } from 'react';
import { Modal, Pressable, ScrollView } from 'react-native';
import { Box } from '@/components/ui/box';
import { Text } from '@/components/ui/text';
import { Heading } from '@/components/ui/heading';
import { StatusText } from '@/components/StatusText';
import { RecipientOption } from '@/components/RecipientOption';
import { HStack } from '@/components/ui/hstack';
import { Button, ButtonText } from '@/components/ui/button';
import { profileAPI } from '@/utility/messages';
import { automationLocatorsDataState } from '@/constants/automationLocatorsDataState';

type ForwardMessageProps = {
  readonly isOpen: boolean;
  readonly messagePreview?: string; // decrypted/plaintext message preview
  onClose: () => void;
  onForward: (message: string, recipientIds: string[]) => Promise<void> | void;
};

type UserProfile = {
  id: string;
  username?: string;
  displayname?: string;
  avatar_url?: string | null;
};

export default function ForwardMessage({
  isOpen,
  messagePreview = '',
  onClose,
  onForward,
}: ForwardMessageProps) {
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let mounted = true;
    const load = async () => {
      setLoadingProfiles(true);
      const { data, error } = await profileAPI.getAllProfiles();
      if (!mounted) return;
      if (error) {
        setError('Failed to load users');
        setProfiles([]);
      } else {
        setProfiles(data as UserProfile[] || []);
      }
      setLoadingProfiles(false);
    };
    load();
    return () => {
      mounted = false;
      setProfiles([]);
      setSelected([]);
    };
  }, [isOpen]);

  const toggleSelect = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]));
  };

  const handleForward = async () => {
    if (selected.length === 0) {
      setError('Please select at least one recipient');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onForward(messagePreview, selected);
      onClose();
    } catch (e) {
      setError('Failed to forward message');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable
        className="absolute inset-0"
        // A tap outside closes it; screen readers have Cancel.
        accessible={false}
        importantForAccessibility="no"
        onPress={onClose}
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.4)' }}
      />

      <Box className="absolute left-4 right-4 bottom-28 bg-white dark:bg-gray-900 dark:border dark:border-gray-700 rounded-lg shadow-lg z-50 p-4">
        <Heading size="md" className="mb-2">Forward Message</Heading>

        {/* Message preview */}
        <Box className="mb-3 p-3 bg-gray-50 dark:bg-gray-800 rounded">
          <Text className="text-sm text-gray-800 dark:text-gray-100">{messagePreview || '—'}</Text>
        </Box>

        <Text className="text-sm text-gray-600 dark:text-gray-400 mb-2">Choose recipients</Text>
        <Box>
            <ScrollView style={{ maxHeight: 150 }} className="mb-3" horizontal keyboardShouldPersistTaps="handled">
                <HStack space="sm" className="mb-3">
                {loadingProfiles ? (
                    <Text>Loading...</Text>
                ) : (
                    profiles.map((p) => {
                    const isSelected = selected.includes(p.id);
                    return (
                        <RecipientOption
                            key={p.id}
                            name={p.displayname || p.username || ''}
                            username={p.username}
                            selected={isSelected}
                            onPress={() => toggleSelect(p.id)}
                        />
                    );
                    })
                )}
                </HStack>
            </ScrollView>
        </Box>

        {error && <StatusText message={error} className="text-red-700 dark:text-red-400 mb-2" />}

        <HStack space="sm" className="justify-end">
          <Button testID={automationLocatorsDataState.chatScreen.cancelForwardMessageButton} variant="outline" action="secondary" size="sm" onPress={onClose}>
            <ButtonText>Cancel</ButtonText>
          </Button>
          <Button testID={automationLocatorsDataState.chatScreen.confirmForwardMessageButton} size="sm" onPress={handleForward} disabled={submitting || selected.length === 0}>
            <ButtonText>{submitting ? 'Forwarding...' : `Forward (${selected.length})`}</ButtonText>
          </Button>
        </HStack>
      </Box>
    </Modal>
  );
}
