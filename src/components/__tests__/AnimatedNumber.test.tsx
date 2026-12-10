jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => true }));

import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { AnimatedNumber } from '../AnimatedNumber';

it('keeps a large balance on one line by shrinking it to fit', () => {
  let renderer: TestRenderer.ReactTestRenderer;

  act(() => {
    renderer = TestRenderer.create(
      <AnimatedNumber value={1234567.89} format={(value) => `$${value.toFixed(2)}`} />,
    );
  });

  const text = renderer!.root.findByType(Text);
  expect(text.props.numberOfLines).toBe(1);
  expect(text.props.adjustsFontSizeToFit).toBe(true);
  expect(text.props.minimumFontScale).toBe(0.72);
});
