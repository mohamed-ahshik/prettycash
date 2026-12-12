import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { hapticSelection } from '../lib/haptics';
import { fonts, radii, shadows } from '../theme';
import type { ThemeColors } from '../theme';
import { Icon } from './Icon';

const HINT_VISIBLE_MS = 6000;
const HINT_STORAGE_KEY = '@prettycash/splitAddHintSeen';

interface SplitAddButtonProps {
  onAdd: () => void;
  onManual: () => void;
}

export function SplitAddButton({ onAdd, onManual }: SplitAddButtonProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const hintVisibleRef = useRef(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [hintVisible, setHintVisible] = useState(false);

  const dismissHint = useCallback(() => {
    if (!hintVisibleRef.current) return;
    hintVisibleRef.current = false;
    setHintVisible(false);
    if (hintTimer.current) {
      clearTimeout(hintTimer.current);
      hintTimer.current = null;
    }
    AsyncStorage.setItem(HINT_STORAGE_KEY, '1').catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(HINT_STORAGE_KEY)
      .then((seen) => {
        if (cancelled || seen === '1') return;
        hintVisibleRef.current = true;
        setHintVisible(true);
        hintTimer.current = setTimeout(() => {
          dismissHint();
        }, HINT_VISIBLE_MS);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (hintTimer.current) {
        clearTimeout(hintTimer.current);
        hintTimer.current = null;
      }
    };
  }, [dismissHint]);

  const handleAdd = () => {
    dismissHint();
    hapticSelection();
    onAdd();
  };

  const handleManual = () => {
    dismissHint();
    onManual();
  };

  return (
    <View style={styles.wrap}>
      {hintVisible ? (
        <View style={styles.hint}>
          <Text style={styles.hintText}>Tap camera to add · Gallery or manual</Text>
          <View style={styles.hintArrow} />
        </View>
      ) : null}

      <View style={styles.pill}>
        <Pressable
          style={({ pressed }) => [styles.half, pressed && styles.halfPressed]}
          onPress={handleManual}
          accessibilityRole="button"
          accessibilityLabel="Enter manually"
        >
          <Icon name="pencil" size={22} color={colors.primaryForeground} />
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          style={({ pressed }) => [styles.half, pressed && styles.halfPressed]}
          onPress={handleAdd}
          accessibilityRole="button"
          accessibilityLabel="Add receipt"
          accessibilityHint="Opens camera, gallery, and manual entry options."
        >
          <Icon name="camera" size={22} color={colors.primaryForeground} />
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: {
    width: 104,
    height: 64,
    marginTop: -32,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    zIndex: 30,
  },
  pill: {
    width: 104,
    height: 60,
    borderRadius: 30,
    padding: 3,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderWidth: 4,
    borderColor: colors.background,
    ...shadows.e2,
  },
  half: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  halfPressed: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    transform: [{ scale: 0.94 }],
  },
  divider: {
    width: 1,
    height: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  hint: {
    position: 'absolute',
    bottom: 68,
    right: -2,
    width: 204,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radii.sm,
    backgroundColor: colors.foreground,
    zIndex: 40,
    elevation: 12,
    pointerEvents: 'none',
    ...shadows.e2,
  },
  hintText: {
    color: colors.background,
    fontSize: 11,
    lineHeight: 15,
    fontFamily: fonts.semibold,
  },
  hintArrow: {
    position: 'absolute',
    right: 30,
    bottom: -4,
    width: 8,
    height: 8,
    backgroundColor: colors.foreground,
    transform: [{ rotate: '45deg' }],
  },
});
