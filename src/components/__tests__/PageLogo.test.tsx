import React from 'react';
import { Image, StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { PageLogo, type PageLogoPage } from '../PageLogo';

const pages: PageLogoPage[] = ['home', 'categories', 'insights', 'profile'];

it.each(pages)('renders the %s page logo at 36px with a 10px radius', (page) => {
  let renderer: TestRenderer.ReactTestRenderer;

  act(() => {
    renderer = TestRenderer.create(<PageLogo page={page} />);
  });

  const image = renderer!.root.findByType(Image);
  const style = StyleSheet.flatten(image.props.style);

  expect(style.width).toBe(36);
  expect(style.height).toBe(36);
  expect(style.borderRadius).toBe(10);
  expect(image.props.resizeMode).toBe('contain');
  expect(image.props.accessibilityLabel.toLowerCase()).toContain(page);
  expect(image.props.source).toBeTruthy();
});
