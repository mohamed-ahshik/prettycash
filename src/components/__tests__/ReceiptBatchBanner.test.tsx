import React from 'react';
import { Pressable, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('../../context/ThemeContext', () => ({
  useThemedStyles: () => ({}),
  useTheme: () => ({ colors: { primary: '#000', primaryForeground: '#fff', mutedForeground: '#555' } }),
}));

jest.mock('../Icon', () => ({ Icon: () => null }));

import { ReceiptBatchBanner } from '../ReceiptBatchBanner';
import type { BatchItem } from '../../services/receiptBatch/types';

const ready = (captureId: string): BatchItem => ({
  captureId,
  ownerId: 'user-1',
  localFileName: `${captureId}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'ready',
  requestId: `r-${captureId}`,
  draft: { merchant: 'FairPrice', amount: 10, note: '', items: [{ name: 'Milk', price: 10 }] },
});

const failed = (captureId: string): BatchItem => ({
  ...ready(captureId),
  status: 'failed',
  error: { code: 'FAILED', message: 'Could not read', retryable: true },
});

const reading = (captureId: string): BatchItem => ({
  ...ready(captureId),
  status: 'reading',
  draft: undefined,
  jobId: 'job-1',
});

function text(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

function render(items: BatchItem[]) {
  const onPress = jest.fn();
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<ReceiptBatchBanner items={items} onPress={onPress} />);
  });
  return { renderer: renderer!, onPress };
}

it('prefers Ready over Reading and Failed', () => {
  const { renderer, onPress } = render([ready('c1'), reading('c2'), failed('c3')]);

  const copy = text(renderer);
  expect(copy).toContain('1 receipt ready to review');
  expect(copy).toContain('Action needed');
  expect(copy).not.toContain('Reading 1 receipts');

  act(() => {
    renderer.root
      .findAll(
        (node) =>
          node.props.accessibilityRole === 'button' &&
          typeof node.props.onPress === 'function' &&
          typeof node.type !== 'string',
      )[0]
      .props.onPress();
  });
  expect(onPress).toHaveBeenCalled();
});

it('shows settled progress when only Reading remains', () => {
  const { renderer } = render([reading('c1'), reading('c2'), failed('c3')]);

  expect(text(renderer)).toContain('Reading 2 receipts');
  expect(text(renderer)).toContain('1 of 3 done');
});

it('shows attention when every active item failed', () => {
  const { renderer } = render([failed('c1'), failed('c2')]);

  expect(text(renderer)).toContain('2 receipts need attention');
});
