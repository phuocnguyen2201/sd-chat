/**
 * gluestack names every field "Input Field" and hides slots from VoiceOver.
 * The wrappers in components/ui/input undo both, and keep the wrapper itself out of the way.
 */
import { expect, it, jest } from '@jest/globals';
import React from 'react';
import { Text } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { Input, InputField, InputSlot } from '@/components/ui/input';

it.each([
  ['aria-label first', { 'aria-label': 'A', accessibilityLabel: 'B', placeholder: 'C' }, 'A'],
  ['then accessibilityLabel', { accessibilityLabel: 'B', placeholder: 'C' }, 'B'],
  ['then the placeholder', { placeholder: 'C' }, 'C'],
])('field name: %s', async (_, props, name) => {
  await render(<Input><InputField testID="field" {...props} /></Input>);
  // Jest's TextInput mock keeps aria-label; the real one turns it into the label.
  expect(screen.getByTestId('field').props['aria-label']).toBe(name);
});

it('exposes a slot that can be pressed, as a button', async () => {
  await render(
    <Input><InputSlot testID="slot" accessibilityLabel="Show password" onPress={jest.fn()}><Text>x</Text></InputSlot></Input>
  );
  const slot = screen.getByTestId('slot');
  expect(slot.props.accessibilityElementsHidden).toBe(false);
  expect(slot.props.accessibilityRole).toBe('button');
});

it('keeps a decorative slot hidden', async () => {
  await render(<Input><InputSlot testID="slot"><Text>x</Text></InputSlot></Input>);
  expect(screen.getByTestId('slot', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(true);
});

it('does not let the wrapper swallow the field', async () => {
  await render(<Input testID="root"><InputField testID="field" /></Input>);
  expect(screen.getByTestId('root').props.accessible).toBe(false);
});
