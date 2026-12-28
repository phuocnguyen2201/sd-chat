import { AccessibilityInfo } from 'react-native';

/**
 * Says something through VoiceOver or TalkBack; silent when neither is on.
 * Queued, so it doesn't cut off what is being read. For text that shows on
 * screen, use StatusText instead.
 */
export function announce(message: string): void {
  if (message) AccessibilityInfo.announceForAccessibilityWithOptions(message, { queue: true });
}
