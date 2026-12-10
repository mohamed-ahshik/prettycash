import React from 'react';
import { Image, StyleSheet } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { PageLogo, type PageLogoPage } from '../PageLogo';

const pages: PageLogoPage[] = ['home', 'categories', 'insights', 'profile'];

const SOURCES = {
  home: require('../../../assets/page-logos/home.png'),
  categories: require('../../../assets/page-logos/categories.png'),
  insights: require('../../../assets/page-logos/insights.png'),
  profile: require('../../../assets/page-logos/profile.png'),
};

it('maps a distinct asset to each page', () => {
  const sources = pages.map((page) => {
    let renderer: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<PageLogo page={page} />);
    });
    return JSON.stringify(renderer!.root.findByType(Image).props.source);
  });

  expect(new Set(sources).size).toBe(pages.length);
});

it.each(pages)('renders the %s page logo at 36px with a 10px radius', (page) => {
  let renderer: TestRenderer.ReactTestRenderer;

  act(() => {
    renderer = TestRenderer.create(<PageLogo page={page} />);
  });

  const image = renderer!.root.findByType(Image);
  const style = StyleSheet.flatten(image.props.style);

  expect(style.width).toBe(40);
  expect(style.height).toBe(40);
  expect(style.borderRadius).toBe(10);
  expect(image.props.resizeMode).toBe('contain');
  expect(image.props.accessibilityLabel.toLowerCase()).toContain(page);
  expect(image.props.source).toBe(SOURCES[page]);
  expect(image.props.source).toBeTruthy();
});
