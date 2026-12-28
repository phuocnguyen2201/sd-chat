import { useEffect, type ComponentProps } from 'react';
import { Platform } from 'react-native';
import { Text } from '@/components/ui/text';
import { announce } from '@/utility/announce';

/**
 * An error or success line that screen readers say when it appears or changes.
 * Android has live regions for this; iOS has to be told. `message` is what is
 * said; `children` may show more, such as a countdown that must not be read
 * out every second.
 */
export function StatusText({ message, children, ...props }: { message: string } & ComponentProps<typeof Text>) {
  useEffect(() => {
    if (Platform.OS === 'ios') announce(message);
  }, [message]);

  return (
    <Text accessibilityLiveRegion="polite" accessibilityLabel={message} {...props}>
      {children ?? message}
    </Text>
  );
}
