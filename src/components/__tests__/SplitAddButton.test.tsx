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

function render(withGallery: boolean) {
  const onScan = jest.fn();
  const onGallery = jest.fn();
  const onManual = jest.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <SplitAddButton
        onScan={onScan}
        onGallery={withGallery ? onGallery : undefined}
        onManual={onManual}
      />,
    );
  });
  return { renderer, onScan, onGallery, onManual };
}

function camera(renderer: TestRenderer.ReactTestRenderer) {
  return renderer.root.findAll(
    (candidate) =>
      (candidate.props.accessibilityLabel === 'Add receipt' ||
        candidate.props.accessibilityLabel === 'Scan receipt') &&
      typeof candidate.props.onPress === 'function' &&
      typeof candidate.type !== 'string',
  )[0];
}

it('opens the web menu from a direct tap and keeps manual entry direct', () => {
  const { renderer, onScan, onManual } = render(false);

  act(() => camera(renderer).props.onPress());
  const manual = renderer.root.findAll(
    (candidate) =>
      candidate.props.accessibilityLabel === 'Enter manually' &&
      typeof candidate.props.onPress === 'function' &&
      typeof candidate.type !== 'string',
  )[0];
  act(() => manual.props.onPress());

  expect(onScan).toHaveBeenCalled();
  expect(onManual).toHaveBeenCalled();
  expect(camera(renderer).props.onLongPress).toBeUndefined();
});

it('keeps tap-to-scan and hold-for-gallery on mobile', () => {
  const { renderer, onScan, onGallery } = render(true);

  act(() => camera(renderer).props.onPress());
  act(() => camera(renderer).props.onLongPress());

  expect(onScan).toHaveBeenCalled();
  expect(onGallery).toHaveBeenCalled();
});
