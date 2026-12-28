import { Pressable, View } from 'react-native';
import CheckIcon from 'lucide-react-native/dist/esm/icons/check';
import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';

type Props = {
  readonly name: string;
  readonly username?: string;
  readonly selected: boolean;
  onPress: () => void;
};

/** One person to pick in the New Group and Forward dialogs. */
export function RecipientOption({ name, username, selected, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={name.trim()}
      onPress={onPress}
      style={{ minHeight: 48 }}
      className={`flex-row items-center justify-between p-2 rounded-lg ${selected ? 'bg-blue-100 dark:bg-blue-900' : 'bg-white dark:bg-gray-900'}`}
    >
      <View className="shrink">
        <Text className="text-sm font-medium">{name}</Text>
        <Text className="text-xs text-gray-600 dark:text-gray-300">@{username}</Text>
      </View>
      {/* Always takes its space, so picking someone doesn't move the row. */}
      <View style={{ width: 20, marginLeft: 8 }}>
        {selected ? <Icon as={CheckIcon} size="md" className="text-blue-700 dark:text-blue-200" /> : null}
      </View>
    </Pressable>
  );
}
