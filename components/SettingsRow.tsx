import type { ComponentProps, ReactNode } from 'react';
import { Pressable } from 'react-native';
import { Text } from '@/components/ui/text';
import { VStack } from '@/components/ui/vstack';
import { Icon, ChevronRightIcon } from '@/components/ui/icon';

type SettingsRowProps = Pick<ComponentProps<typeof Pressable>, 'testID' | 'onPress'> & {
  title: string;
  /** What pressing the row does. Read by screen readers after the name. */
  hint: string;
  /** The current setting. Shown, and read as the row's value. */
  value?: string;
  /** Replaces the text shown for `value`, when it doesn't read well aloud (dots, icons). */
  children?: ReactNode;
  /** Shown only: the hint already says it to screen readers. */
  description?: string;
};

/** A settings card that is one button, so there is no separate Open / Edit / Change button. */
export function SettingsRow({ title, hint, value, description, children, ...props }: Readonly<SettingsRowProps>) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      accessibilityValue={value ? { text: value } : undefined}
      className="mb-6 min-h-12 flex-row items-center justify-between rounded-lg border border-gray-200 bg-white p-4 active:opacity-70 dark:border-white dark:bg-black"
      {...props}
    >
      <VStack className="flex-1 pr-3">
        <Text className="text-lg font-semibold">{title}</Text>
        {children ?? (value ? <Text>{value}</Text> : null)}
        {description ? <Text className="text-xs text-gray-600 dark:text-gray-400">{description}</Text> : null}
      </VStack>
      <Icon as={ChevronRightIcon} size="md" className="text-gray-600 dark:text-gray-400" />
    </Pressable>
  );
}
