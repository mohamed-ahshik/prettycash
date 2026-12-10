import React from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import TestRenderer, { act } from 'react-test-renderer';
import { AppSplash } from '../AppSplash';
import { brand } from '../../theme';

it('renders the brand splash with a light status bar', () => {
  let renderer: TestRenderer.ReactTestRenderer;

  act(() => {
    renderer = TestRenderer.create(<AppSplash />);
  });

  const root = renderer!.root;
  const view = root.findAllByType(View)[0];
  const image = root.findByType(Image);
  const spinner = root.findByType(ActivityIndicator);
  const statusBar = root.findByType(StatusBar);

  expect(StyleSheet.flatten(view.props.style).backgroundColor).toBe(brand.green);
  expect(StyleSheet.flatten(image.props.style).width).toBe(220);
  expect(spinner.props.color).toBe(brand.white);
  expect(statusBar.props.style).toBe('light');
  const spinnerStyle = StyleSheet.flatten(spinner.props.style);
  expect(spinnerStyle.position).toBe('absolute');
  expect(spinnerStyle.top).toBe('50%');
  expect(spinnerStyle.marginTop).toBe(154);
});
