import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn().mockResolvedValue('1'),
  setItem: jest.fn(),
}));

jest.mock('../../context/ThemeContext', () => ({
  useThemedStyles: () => ({}),
  useTheme: () => ({ colors: { primary: '#000', primaryForeground: '#fff' } }),
}));

jest.mock('../../lib/haptics', () => ({
  hapticSelection: jest.fn(),
  hapticSuccess: jest.fn(),
}));

jest.mock('../Icon', () => ({ Icon: () => null }));

import { SplitAddButton } from '../SplitAddButton';

function render() {
  const onAdd = jest.fn();
  const onManual = jest.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <SplitAddButton onAdd={onAdd} onManual={onManual} />,
    );
  });
  return { renderer, onAdd, onManual };
}

function pressByLabel(renderer: TestRenderer.ReactTestRenderer, label: string) {
  const node = renderer.root.findAll(
    (candidate) =>
      candidate.props.accessibilityLabel === label &&
      typeof candidate.props.onPress === 'function' &&
      typeof candidate.type !== 'string',
  )[0];
  act(() => node.props.onPress());
}

it('opens the add menu from a direct tap and keeps manual entry direct', () => {
  const { renderer, onAdd, onManual } = render();

  pressByLabel(renderer, 'Add receipt');
  pressByLabel(renderer, 'Enter manually');

  expect(onAdd).toHaveBeenCalled();
  expect(onManual).toHaveBeenCalled();
});

it('does not require a long press', () => {
  const { renderer } = render();
  const camera = renderer.root.findAll(
    (candidate) => candidate.props.accessibilityLabel === 'Add receipt',
  )[0];

  expect(camera.props.onLongPress).toBeUndefined();
});
