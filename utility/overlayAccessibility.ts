import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, type View } from 'react-native';

/*
  gluestack draws dialogs and sheets in the same window as the app, so a screen
  reader could walk out of them into the screen behind. While one is open, the
  provider hides that screen from screen readers.

  Not `useRNModal`: iOS can't present a second native modal while the first is
  closing, and "Delete account" goes from a dialog straight to the PIN prompt.
*/
let open = 0;
const listeners = new Set<() => void>();
const change = (by: number) => {
  open += by;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Call in a dialog or sheet with its open state. */
export function useHidesScreenBehind(isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return;
    change(1);
    return () => change(-1);
  }, [isOpen]);
}

/** True while any dialog or sheet is open. */
export function useScreenIsBehindOverlay(): boolean {
  return useSyncExternalStore(subscribe, () => open > 0, () => false);
}

/** True while VoiceOver or TalkBack is on. */
export function useScreenReaderOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isScreenReaderEnabled().then((enabled) => {
      if (!cancelled) setOn(enabled);
    });
    const listener = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => {
      cancelled = true;
      listener.remove();
    };
  }, []);
  return on;
}

/** Moves a screen reader to the view with this ref when it appears. */
export function useFocusOnMount() {
  const ref = useRef<View>(null);
  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isScreenReaderEnabled().then((on) => {
      if (on && !cancelled && ref.current) {
        AccessibilityInfo.sendAccessibilityEvent(ref.current, 'focus');
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return ref;
}
