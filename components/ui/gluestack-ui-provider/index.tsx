import React, { useEffect } from 'react';
import { config } from './config';
import { Appearance, View, ViewProps } from 'react-native';
import { OverlayProvider } from '@gluestack-ui/core/overlay/creator';
import { ToastProvider } from '@gluestack-ui/core/toast/creator';
import { useColorScheme } from 'nativewind';
import { useScreenIsBehindOverlay } from '@/utility/overlayAccessibility';

/** The app itself, hidden from screen readers while a dialog or sheet covers it. */
function AppContent({ children }: { children?: React.ReactNode }) {
  const covered = useScreenIsBehindOverlay();
  return (
    <View
      style={{ flex: 1 }}
      accessibilityElementsHidden={covered}
      importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
    >
      {children}
    </View>
  );
}

export type ModeType = 'light' | 'dark' | 'system';

export function GluestackUIProvider({
  mode = 'light',
  ...props
}: {
  mode?: ModeType;
  children?: React.ReactNode;
  style?: ViewProps['style'];
}) {
  const { colorScheme, setColorScheme } = useColorScheme();

  useEffect(() => {
    // nativewind passes null for 'system', which React Native's Android module refuses.
    if (mode === 'system') Appearance.setColorScheme('unspecified');
    else setColorScheme(mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  return (
    <View
      style={[
        config[colorScheme!],
        { flex: 1, height: '100%', width: '100%' },
        props.style,
      ]}
    >
      <OverlayProvider>
        <ToastProvider>
          <AppContent>{props.children}</AppContent>
        </ToastProvider>
      </OverlayProvider>
    </View>
  );
}
