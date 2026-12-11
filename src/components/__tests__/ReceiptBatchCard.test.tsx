import React from 'react';
import { Pressable, Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

jest.mock('../../context/ThemeContext', () => ({
  useThemedStyles: () => ({}),
  useTheme: () => ({ colors: { primary: '#000', mutedForeground: '#555' } }),
}));

jest.mock('../Icon', () => ({ Icon: () => null }));

jest.mock('../ReceiptBatchRow', () => {
  const { Pressable, Text } = require('react-native');
  return {
    ReceiptBatchRow: ({
      item,
      onConfirm,
    }: {
      item: { captureId: string };
      onConfirm: () => void;
    }) => (
      <Pressable accessibilityRole="button" onPress={onConfirm}>
        <Text>{item.captureId}</Text>
      </Pressable>
    ),
  };
});

import { ReceiptBatchCard } from '../ReceiptBatchCard';
import type { BatchItem } from '../../services/receiptBatch/types';

const ready = (captureId: string, merchant = 'FairPrice'): BatchItem => ({
  captureId,
  ownerId: 'user-1',
  localFileName: `${captureId}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'ready',
  requestId: `r-${captureId}`,
  draft: { merchant, amount: 10, note: '', items: [{ name: 'Milk', price: 10 }] },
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

function texts(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

it('shows three rows, counts valid Ready only, and offers View all', () => {
  const items = [
    ready('c1'),
    ready('c2'),
    ready('c3'),
    failed('c4'),
    failed('c5'),
    ready('c6', ''),
  ];
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <ReceiptBatchCard
        items={items}
        onConfirm={jest.fn()}
        onConfirmAll={jest.fn()}
        onEdit={jest.fn()}
        onRetry={jest.fn()}
        onViewAll={jest.fn()}
      />,
    );
  });

  const text = texts(renderer!);
  expect(text).toContain('Confirm all (3)');
  expect(text).toContain('View all (6)');
  expect(text).toContain('· 2 failed');
  expect(text).not.toContain('c4');
  expect(text).not.toContain('c6');
});

it('hides the card when nothing is active', () => {
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <ReceiptBatchCard
        items={[]}
        onConfirm={jest.fn()}
        onConfirmAll={jest.fn()}
        onEdit={jest.fn()}
        onRetry={jest.fn()}
        onViewAll={jest.fn()}
      />,
    );
  });

  expect(renderer!.toJSON()).toBeNull();
});

it('does not offer Confirm all when every Ready item needs details', () => {
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <ReceiptBatchCard
        items={[ready('c1', ''), reading('c2')]}
        onConfirm={jest.fn()}
        onConfirmAll={jest.fn()}
        onEdit={jest.fn()}
        onRetry={jest.fn()}
        onViewAll={jest.fn()}
      />,
    );
  });

  const text = texts(renderer!);
  expect(text).not.toContain('Confirm all');
  expect(text).toContain('· 1 reading');
});
