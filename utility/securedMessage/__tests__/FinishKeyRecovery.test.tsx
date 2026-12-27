/**
 * After recovery, Back must not return to the recovery screens. Uses the real
 * router: the bug was in what `replace` leaves on the stack.
 */
import { expect, it } from '@jest/globals';
import React from 'react';
import { Stack, router } from 'expo-router';
import { act, renderRouter } from 'expo-router/testing-library';
import { finishKeyRecovery } from '../IdentityKeyGuard';

const Screen = () => null;
const layout = () => <Stack />;
const routes = {
  'tabs/_layout': { unstable_settings: { initialRouteName: '(tabs)' }, default: layout },
  'tabs/(tabs)/_layout': layout,
  'tabs/(tabs)/Settings': Screen,
  'tabs/managekeys/ScanningKeys': Screen,
  'tabs/managekeys/RecoverKey': Screen,
  Bootstrap: Screen,
};

it.each([
  '/tabs/managekeys/RecoverKey',
  '/tabs/managekeys/ScanningKeys',
] as const)('leaves nothing to go back to from %s', async (last) => {
  const app = renderRouter(routes, { initialUrl: '/Bootstrap' });
  await app;
  await act(async () => router.replace('/tabs/managekeys/ScanningKeys?recovery=1'));
  await act(async () => router.push(last));
  expect(router.canDismiss()).toBe(true);

  await act(async () => finishKeyRecovery());

  expect(app.getPathname()).toBe('/tabs/Settings');
  expect(router.canDismiss()).toBe(false);
});
