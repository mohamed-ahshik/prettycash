import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';

const mockSignInWithProvider = jest.fn();

jest.mock('../../context/AuthContext', () => ({
  useAuth: () => ({
    signInWithProvider: mockSignInWithProvider,
    signInWithEmailOtp: jest.fn(),
    signInWithPassword: jest.fn(),
    authError: null,
  }),
}));
jest.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, isDark: false }),
  useThemedStyles: () => ({}),
}));
jest.mock('react-native-safe-area-context', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SafeAreaView: ({ children, ...props }: { children?: React.ReactNode }) =>
      React.createElement(View, props, children),
  };
});
jest.mock('../../components/BrandMark', () => ({ BrandMark: () => null }));
jest.mock('../../components/SocialLogo', () => ({
  GoogleLogo: () => null,
}));

import { LoginScreen } from '../LoginScreen';

function collectText(renderer: TestRenderer.ReactTestRenderer): string {
  return renderer.root
    .findAllByType(Text)
    .map((node) => {
      const children = node.props.children;
      return Array.isArray(children) ? children.join('') : String(children ?? '');
    })
    .join(' | ');
}

async function renderScreen(): Promise<TestRenderer.ReactTestRenderer> {
  let renderer!: TestRenderer.ReactTestRenderer;
  await act(async () => {
    renderer = TestRenderer.create(<LoginScreen />);
  });
  return renderer;
}

it('offers Google sign-in', async () => {
  const text = collectText(await renderScreen());

  expect(text).toContain('Continue with Google');
});

it('does not offer Facebook sign-in', async () => {
  const text = collectText(await renderScreen());

  expect(text).not.toContain('Continue with Facebook');
});
