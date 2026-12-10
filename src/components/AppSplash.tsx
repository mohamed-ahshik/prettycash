import React from 'react';
import { ActivityIndicator, Image, Platform, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { brand } from '../theme';

const splash =
  Platform.OS === 'ios'
    ? { source: require('../../assets/splash-icon.png'), width: 220, height: 268 }
    : { source: require('../../assets/splash-icon-android.png'), width: 160, height: 192 };

export function AppSplash() {
  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <Image
        source={splash.source}
        style={{ width: splash.width, height: splash.height }}
        resizeMode="contain"
        accessible
        accessibilityLabel="PrettyCash"
      />
      <ActivityIndicator size="small" color={brand.white} style={styles.spinner} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brand.green,
  },
  spinner: {
    position: 'absolute',
    top: '50%',
    marginTop: splash.height / 2 + 20,
  },
});
