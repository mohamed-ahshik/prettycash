import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('../../context/ThemeContext', () => ({
  useThemedStyles: () => ({}),
  useTheme: () => ({ colors: { primary: '#000', mutedForeground: '#555' } }),
}));

jest.mock('../BottomSheet', () => {
  const { View } = require('react-native');
  return {
    BottomSheet: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

jest.mock('../Icon', () => ({ Icon: () => null }));

import { AddActionSheet } from '../AddActionSheet';

function render() {
  const onTakePhoto = jest.fn();
  const onChoosePhotos = jest.fn();
  const onManual = jest.fn();
  const onClose = jest.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <AddActionSheet
        visible
        onClose={onClose}
        onTakePhoto={onTakePhoto}
        onChoosePhotos={onChoosePhotos}
        onManual={onManual}
      />,
    );
  });
  return { renderer, onTakePhoto, onChoosePhotos, onManual, onClose };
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

it('offers camera, gallery, and manual entry on one direct-tap menu', () => {
  const { renderer, onTakePhoto, onChoosePhotos, onManual } = render();

  pressByLabel(renderer, 'Take photo');
  pressByLabel(renderer, 'Choose photos');
  pressByLabel(renderer, 'Enter manually');

  expect(onTakePhoto).toHaveBeenCalled();
  expect(onChoosePhotos).toHaveBeenCalled();
  expect(onManual).toHaveBeenCalled();
});
