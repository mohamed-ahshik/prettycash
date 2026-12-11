import React from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import TestRenderer, { act } from 'react-test-renderer';

import type { DeletionRequest } from '../../types/deletion';

const mockRequest: DeletionRequest = {
  userId: 'user-1',
  requestedAt: '2026-12-11T00:00:00Z',
  purgeAfter: '2027-01-10T00:00:00Z',
  requestedVia: 'app',
  status: 'pending',
};

const mockDeletion = {
  loading: false,
  request: null as DeletionRequest | null,
};

jest.mock('../../context/DeletionContext', () => ({
  useDeletion: () => ({
    loading: mockDeletion.loading,
    request: mockDeletion.request,
  }),
}));
jest.mock('../WebFrame', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    WebFrame: ({ children }: { children: React.ReactNode }) =>
      React.createElement(View, { testID: 'web-frame' }, children),
  };
});
jest.mock('../AppSplash', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { AppSplash: () => React.createElement(Text, null, 'Splash') };
});
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaProvider: ({ children }: { children?: React.ReactNode }) =>
      React.createElement(View, { testID: 'safe-area-provider' }, children),
  };
});
jest.mock('../../screens/DeletionPendingScreen', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return { DeletionPendingScreen: () => React.createElement(Text, null, 'Pending') };
});

import { DeletionGate } from '../DeletionGate';

function collectText(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

function renderGate(children: React.ReactNode = <Text>app-content</Text>): TestRenderer.ReactTestRenderer {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<DeletionGate>{children}</DeletionGate>);
  });
  return renderer;
}

beforeEach(() => {
  mockDeletion.loading = false;
  mockDeletion.request = null;
});

it('renders AppSplash inside WebFrame while loading', () => {
  mockDeletion.loading = true;

  const renderer = renderGate();

  expect(collectText(renderer)).toContain('Splash');
  expect(collectText(renderer)).not.toContain('app-content');
  expect(renderer.root.findByProps({ testID: 'web-frame' })).toBeTruthy();
});

it('renders DeletionPendingScreen inside WebFrame when a request is pending', () => {
  mockDeletion.request = { ...mockRequest };

  const renderer = renderGate();

  expect(collectText(renderer)).toContain('Pending');
  expect(collectText(renderer)).not.toContain('app-content');
  expect(renderer.root.findByProps({ testID: 'web-frame' })).toBeTruthy();
});

it('renders DeletionPendingScreen inside a SafeAreaProvider when a request is pending', () => {
  mockDeletion.request = { ...mockRequest };

  const renderer = renderGate();

  const providers = renderer.root.findAllByType(SafeAreaProvider);
  expect(providers).toHaveLength(1);

  const pendingText = providers[0]
    .findAllByType(Text)
    .map((node) => node.props.children)
    .join('');
  expect(pendingText).toContain('Pending');
});

it('renders children when there is no pending request', () => {
  const renderer = renderGate();

  expect(collectText(renderer)).toContain('app-content');
  expect(collectText(renderer)).not.toContain('Splash');
  expect(collectText(renderer)).not.toContain('Pending');
  expect(renderer.root.findAllByProps({ testID: 'web-frame' })).toHaveLength(0);
});

it('renders children, not the pending screen, when the request is cancelled', () => {
  mockDeletion.request = { ...mockRequest, status: 'cancelled' };

  const renderer = renderGate();

  expect(collectText(renderer)).toContain('app-content');
  expect(collectText(renderer)).not.toContain('Pending');
  expect(renderer.root.findAllByProps({ testID: 'web-frame' })).toHaveLength(0);
});
