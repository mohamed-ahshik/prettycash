import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useThemedStyles } from '../context/ThemeContext';
import type { ThemeColors } from '../theme';

export function WebFrame({ children }: { children: React.ReactNode }) {
  const styles = useThemedStyles(makeStyles);

  if (Platform.OS !== 'web') return <>{children}</>;

  return (
    <View style={styles.webOuter}>
      <View style={styles.phoneFrame}>{children}</View>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    webOuter: {
      flex: 1,
      backgroundColor: colors.canvas,
      alignItems: 'center',
      justifyContent: 'center',
    },
    phoneFrame: {
      flex: 1,
      width: '100%',
      maxWidth: 430,
      backgroundColor: colors.background,
      boxShadow: [{ offsetX: 0, offsetY: 4, blurRadius: 24, color: 'rgba(0,0,0,0.1)' }],
    },
  });
