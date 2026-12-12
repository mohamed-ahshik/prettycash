import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { fonts, radii, text } from '../theme';
import type { ThemeColors } from '../theme';
import { BottomSheet } from './BottomSheet';
import { Icon } from './Icon';

interface AddActionSheetProps {
  visible: boolean;
  onClose: () => void;
  onTakePhoto: () => void;
  onChoosePhotos: () => void;
  onManual: () => void;
}

interface ActionRowProps {
  icon: string;
  label: string;
  description: string;
  onPress: () => void;
  showDivider?: boolean;
}

function ActionRow({ icon, label, description, onPress, showDivider }: ActionRowProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.row,
        showDivider && styles.divider,
        pressed && styles.pressed,
      ]}
    >
      <View style={styles.iconWrap}>
        <Icon name={icon} size={21} color={colors.primary} />
      </View>
      <View style={styles.copy}>
        <Text style={[text.bodyLg, styles.label]}>{label}</Text>
        <Text style={[text.caption, styles.description]}>{description}</Text>
      </View>
      <Icon name="chevron-right" size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

export function AddActionSheet({
  visible,
  onClose,
  onTakePhoto,
  onChoosePhotos,
  onManual,
}: AddActionSheetProps) {
  const styles = useThemedStyles(makeStyles);

  return (
    <BottomSheet visible={visible} onClose={onClose} maxHeight={0.62}>
      <View style={styles.header}>
        <Text style={[text.overline, styles.eyebrow]}>Add transaction</Text>
        <Text style={[text.heading, styles.title]}>What are you adding?</Text>
      </View>

      <View style={styles.actions}>
        <ActionRow
          icon="camera"
          label="Take photo"
          description="Use the camera, then review the receipt."
          onPress={onTakePhoto}
        />
        <ActionRow
          icon="image-multiple"
          label="Choose photos"
          description="Pick up to 10 receipts from your library."
          onPress={onChoosePhotos}
          showDivider
        />
        <ActionRow
          icon="pencil"
          label="Enter manually"
          description="Type the transaction yourself."
          onPress={onManual}
          showDivider
        />
      </View>
    </BottomSheet>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  header: {
    paddingTop: 2,
    paddingBottom: 12,
  },
  eyebrow: {
    color: colors.primary,
  },
  title: {
    color: colors.foreground,
    marginTop: 3,
  },
  actions: {
    borderRadius: radii.md,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  pressed: {
    backgroundColor: colors.secondary,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    minWidth: 0,
  },
  label: {
    color: colors.foreground,
    fontFamily: fonts.semibold,
  },
  description: {
    color: colors.mutedForeground,
    marginTop: 1,
  },
});
