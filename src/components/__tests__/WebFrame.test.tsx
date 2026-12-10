import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { WebFrame } from '../WebFrame';

jest.mock('../../context/ThemeContext', () => ({
  useThemedStyles: (factory: (colors: Record<string, string>) => unknown) =>
    factory({ canvas: '#EEF2F0', background: '#FAFAFA', card: '#FFFFFF' }),
}));

function renderFrame() {
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <WebFrame>
        <Text>content</Text>
      </WebFrame>,
    );
  });
  return renderer!.root;
}

it('renders children without a phone frame on native', () => {
  const root = renderFrame();
  expect(root.findAllByType(Text)).toHaveLength(1);
  expect(root.findAllByType(View)).toHaveLength(0);
});

it('wraps children in the web phone frame on web', () => {
  const original = Platform.OS;
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  try {
    const root = renderFrame();
    const views = root.findAllByType(View);
    expect(views).toHaveLength(2);
    expect(StyleSheet.flatten(views[0].props.style).backgroundColor).toBe('#EEF2F0');
    expect(StyleSheet.flatten(views[1].props.style).maxWidth).toBe(430);
  } finally {
    Object.defineProperty(Platform, 'OS', { value: original, configurable: true });
  }
});
