import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

let mockHiddenBalance = false;

jest.mock('../../context/ThemeContext', () => ({
  useThemedStyles: () => ({}),
  useTheme: () => ({ colors: { primary: '#000', mutedForeground: '#555' } }),
}));

jest.mock('../../context/CurrencyContext', () => ({
  useCurrency: () => ({ symbol: '$', decimals: 2 }),
}));

jest.mock('../../context/CategoriesContext', () => ({
  useCategories: () => ({ expenseCategories: [] }),
}));

jest.mock('../../hooks/useBalanceVisibility', () => ({
  useBalanceVisibility: () => ({ hidden: mockHiddenBalance, toggle: jest.fn() }),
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

const ready = (captureId: string, merchant = 'FairPrice', amount = 10): BatchItem => ({
  captureId,
  ownerId: 'user-1',
  localFileName: `${captureId}.jpg`,
  mimeType: 'image/jpeg',
  createdAt: 1,
  updatedAt: 1,
  status: 'ready',
  requestId: `r-${captureId}`,
  draft: {
    merchant,
    amount,
    note: '',
    items: [{ name: 'Milk', price: amount }],
  },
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

function render(items: BatchItem[]) {
  const onConfirmAll = jest.fn();
  const onViewAll = jest.fn();
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <ReceiptBatchCard
        items={items}
        onConfirm={jest.fn()}
        onConfirmAll={onConfirmAll}
        onEdit={jest.fn()}
        onRetry={jest.fn()}
        onViewAll={onViewAll}
      />,
    );
  });
  return { renderer, onConfirmAll, onViewAll };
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

beforeEach(() => {
  mockHiddenBalance = false;
});

it('shows a collapsed summary and counts valid Ready only', () => {
  const { renderer, onConfirmAll, onViewAll } = render([
    ready('c1'),
    ready('c2', 'GrabFood', 20),
    ready('c3', 'Ya Kun', 5),
    ready('c6', ''),
    failed('c4'),
    reading('c5'),
  ]);

  const text = texts(renderer);
  expect(text).toContain('3 receipts ready');
  expect(text).toContain('Confirm all (3)');
  expect(text).toContain('View all (6)');
  expect(text).toContain('1 needs details');
  expect(text).toContain('1 failed');
  expect(text).toContain('1 reading');
  expect(text).toContain('-$35.00');
  expect(text).not.toContain('c1');

  pressByLabel(renderer, 'Confirm all 3 ready receipts');
  expect(onConfirmAll).toHaveBeenCalled();

  pressByLabel(renderer, 'View all 6 receipts');
  expect(onViewAll).toHaveBeenCalled();
});

it('expands to individual receipt rows from the header', () => {
  const { renderer } = render([ready('c1'), ready('c2'), ready('c3'), failed('c4')]);

  expect(texts(renderer)).not.toContain('c1');

  pressByLabel(renderer, 'Expand receipt summary');
  expect(texts(renderer)).toContain('c1');
  expect(texts(renderer)).toContain('c2');
  expect(texts(renderer)).toContain('c3');

  pressByLabel(renderer, 'Collapse receipt summary');
  expect(texts(renderer)).not.toContain('c1');
});

it('hides the card when only reading or failed items remain', () => {
  const { renderer } = render([reading('c1'), failed('c2')]);

  expect(renderer.toJSON()).toBeNull();
});

it('shows needs details without Confirm all when every Ready item is invalid', () => {
  const { renderer } = render([ready('c1', ''), reading('c2')]);

  const text = texts(renderer);
  expect(text).toContain('1 receipt needs details');
  expect(text).not.toContain('Confirm all');
});

it('masks the summary total when balances are hidden', () => {
  mockHiddenBalance = true;

  const { renderer } = render([ready('c1'), ready('c2')]);

  expect(texts(renderer)).toContain('-••••');
  expect(texts(renderer)).not.toContain('-$20.00');
});
