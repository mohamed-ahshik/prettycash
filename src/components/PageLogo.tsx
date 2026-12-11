import React from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';

const SOURCES = {
  home: require('../../assets/page-logos/home.png'),
  categories: require('../../assets/page-logos/categories.png'),
  insights: require('../../assets/page-logos/insights.png'),
  profile: require('../../assets/page-logos/profile.png'),
} as const;

export type PageLogoPage = keyof typeof SOURCES;

interface PageLogoProps {
  page: PageLogoPage;
  size?: number;
  style?: StyleProp<ImageStyle>;
}

export function PageLogo({ page, size = 48, style }: PageLogoProps) {
  const label = page.charAt(0).toUpperCase() + page.slice(1);

  return (
    <Image
      source={SOURCES[page]}
      style={[{ width: size, height: size, borderRadius: 12 }, style]}
      resizeMode="contain"
      accessible
      accessibilityLabel={`${label} page logo`}
    />
  );
}
