import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockConfirmAction = jest.fn();

jest.mock('../../lib/confirm', () => ({
  confirmAction: (...args: unknown[]) => mockConfirmAction(...args),
}));

jest.mock('../../context/ThemeContext', () => ({
  useThemedStyles: () => ({}),
  useTheme: () => ({ colors: { mutedForeground: '#555', primary: '#000' } }),
}));

jest.mock('../Icon', () => ({ Icon: () => null }));

jest.mock('../BottomSheet', () => {
  const { View } = require('react-native');
  return {
    BottomSheet: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
  };
});

jest.mock('../../services/receiptBatch/images', () => ({
  resolveFile: (_userId: string, fileName: string) => ({ uri: `file:///${fileName}` }),
}));

import { CaptureBar } from '../CaptureBar';
import type { SessionCapture } from '../../services/receiptBatch/types';

const capture = (id: string): SessionCapture => ({
  captureId: id,
  fileName: `session/${id}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
});

function render(captures: SessionCapture[]) {
  const onScan = jest.fn();
  const onClose = jest.fn();
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <CaptureBar
        visible
        userId="user-1"
        captures={captures}
        onAddAnother={jest.fn()}
        onRetakeCapture={jest.fn()}
        onRemoveCapture={jest.fn()}
        onScan={onScan}
        onClose={onClose}
      />,
    );
  });
  return { renderer: renderer!, onScan, onClose };
}

function visibleText(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

it('shows the count and starts scanning every capture', () => {
  const { renderer, onScan } = render([capture('c1'), capture('c2'), capture('c3')]);

  const text = visibleText(renderer);
  expect(text).toContain('3 of 10');
  expect(text).toContain('Scan now (3)');

  const scan = renderer.root.findAll(
    (node) =>
      node.props.accessibilityRole === 'button' &&
      typeof node.props.onPress === 'function' &&
      typeof node.type !== 'string' &&
      node.props.accessibilityLabel === 'Scan 3 receipts now',
  )[0];
  act(() => scan.props.onPress());

  expect(onScan).toHaveBeenCalled();
});

it('blocks Add another at ten and asks before discarding', () => {
  mockConfirmAction.mockReset();
  const captures = Array.from({ length: 10 }, (_, index) => capture(`c${index}`));
  const { renderer, onClose } = render(captures);

  const text = visibleText(renderer);
  expect(text).toContain('10 of 10');

  const close = renderer.root.findAll(
    (node) =>
      node.props.accessibilityRole === 'button' &&
      typeof node.props.onPress === 'function' &&
      typeof node.type !== 'string' &&
      node.props.accessibilityLabel === 'Close capture bar',
  )[0];
  act(() => close.props.onPress());

  expect(mockConfirmAction).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Discard 10 photos?',
      confirmLabel: 'Discard',
    }),
  );
  expect(onClose).not.toHaveBeenCalled();
});
