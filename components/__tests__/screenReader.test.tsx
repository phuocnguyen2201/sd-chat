/** What VoiceOver and TalkBack are given by the shared pieces. */
import { afterEach, expect, it, jest } from '@jest/globals';
jest.mock('@/utility/connection', () => ({ supabase: {} }));
jest.mock('@react-native-async-storage/async-storage', () => ({}));
// Jest has no Tailwind config, and setting a colour scheme needs one.
jest.mock('nativewind', () => ({
  ...(jest.requireActual('nativewind') as object),
  useColorScheme: () => ({ colorScheme: 'light', setColorScheme: () => undefined }),
}));

import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StatusText } from '@/components/StatusText';
import { RecipientOption } from '@/components/RecipientOption';
import { RememberedAccountsPanel } from '@/components/RememberedAccountsPanel';
import { GluestackUIProvider } from '@/components/ui/gluestack-ui-provider';
import { AlertDialog, AlertDialogContent, AlertDialogHeader } from '@/components/ui/alert-dialog';

const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
afterEach(() => {
  say.mockClear();
});

it('says a status once, not on every tick of the countdown beside it', async () => {
  const { rerender } = await render(<StatusText message="Too many attempts">Too many attempts (9s)</StatusText>);
  await rerender(<StatusText message="Too many attempts">Too many attempts (8s)</StatusText>);
  expect(say).toHaveBeenCalledTimes(1);
  await rerender(<StatusText message="Incorrect code" />);
  expect(say).toHaveBeenLastCalledWith('Incorrect code', { queue: true });
});

it('exposes a recipient as a checkbox', async () => {
  await render(<RecipientOption name="Ana" username="ana" selected onPress={jest.fn()} />);
  expect(screen.getByRole('checkbox', { name: 'Ana', checked: true })).toBeTruthy();
});

it('keeps "More options" outside the account card', async () => {
  const onSelect = jest.fn();
  const account = { userId: 'u', email: 'a@b.c', displayName: 'Ana', hasSession: true } as any;
  await render(
    <RememberedAccountsPanel accounts={[account]} busyUserId={null} onSelect={onSelect} onRemove={jest.fn()} onSignIn={jest.fn()} onSignUp={jest.fn()} />
  );
  const heading = screen.getByText('Logined accounts');
  let node: any = heading.parent;
  while (node && !node.queryAll((n: any) => n.props.onLayout).length) node = node.parent;
  await fireEvent(node.queryAll((n: any) => n.props.onLayout)[0], 'layout', { nativeEvent: { layout: { width: 300 } } });

  const card = screen.getByRole('button', { name: 'Sign in as Ana' });
  const menu = screen.getByRole('button', { name: 'More options for Ana' });
  let parent: any = menu.parent;
  while (parent) {
    expect(parent).not.toBe(card);
    parent = parent.parent;
  }
});

it('hides the screen behind an open dialog, and brings it back', async () => {
  const ui = (isOpen: boolean) => (
    <GluestackUIProvider mode="light">
      <Text>Behind</Text>
      <AlertDialog isOpen={isOpen}>
        <AlertDialogContent>
          <AlertDialogHeader><Text>Title</Text></AlertDialogHeader>
        </AlertDialogContent>
      </AlertDialog>
    </GluestackUIProvider>
  );
  const { rerender } = await render(ui(true));
  // The default queries skip what a screen reader can't reach only when asked to.
  const reachable = (text: string) => screen.queryByText(text, { includeHiddenElements: false });
  expect(reachable('Title')).toBeTruthy();
  expect(reachable('Behind')).toBeNull();
  await rerender(ui(false));
  expect(reachable('Behind')).toBeTruthy();
});
