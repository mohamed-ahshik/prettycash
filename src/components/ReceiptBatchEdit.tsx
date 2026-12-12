import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useCategories } from '../context/CategoriesContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import type { BatchItem } from '../services/receiptBatch/types';
import { scanDateTime } from '../services/receiptBatch/draft';
import { useBatchPhotoUri } from '../services/receiptBatch/useBatchPhotoUri';
import { selectInitialCategoryId } from '../utils/categorySelection';
import { fonts, radii, text } from '../theme';
import type { ThemeColors } from '../theme';
import { Icon } from './Icon';
import { TransactionForm } from './TransactionForm';
import type { Transaction } from '../types';

interface ReceiptBatchEditProps {
  item: BatchItem;
  onSave: (input: Omit<Transaction, 'id'>, useReceiptTime: boolean) => Promise<void>;
  onCancel: () => void;
  onRemove: () => Promise<void>;
  onRetake: () => Promise<void>;
}

function normalizedTime(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return value.trim();
  let hours = Number(match[1]);
  const minutes = match[2];
  if (Number.isNaN(hours) || hours > 23) return value.trim();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  if (hours === 0) hours = 12;
  return `${hours}:${minutes} ${ampm}`;
}

export function ReceiptBatchEdit({
  item,
  onSave,
  onCancel,
  onRemove,
  onRetake,
}: ReceiptBatchEditProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const { expenseCategories } = useCategories();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const initials = selectInitialCategoryId(item.draft, expenseCategories);
  const localUri = useBatchPhotoUri(item.ownerId, item.localFileName);
  const scan = scanDateTime(item);
  const receiptDate = item.draft?.date;
  const receiptTime = item.draft?.time;
  const initialDate =
    item.useReceiptTime && receiptDate ? receiptDate : item.transactionDate ?? scan.date;
  const initialTime =
    item.useReceiptTime && receiptTime ? receiptTime : item.transactionTime ?? scan.time;

  const handleSave = async (
    input: Omit<Transaction, 'id'>,
    useReceiptTime: boolean,
  ) => {
    setBusy(true);
    setError(null);
    try {
      await onSave(input, useReceiptTime);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this receipt.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = () => {
    Alert.alert('Remove this receipt?', 'The local draft and photo will be deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setError(null);
            try {
              await onRemove();
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Could not remove this receipt.');
            }
          })();
        },
      },
    ]);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Back to receipts"
          style={styles.iconButton}
        >
          <Icon name="chevron-left" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={[text.subhead, styles.title]}>Edit receipt</Text>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel="Close edit"
          style={styles.iconButton}
        >
          <Icon name="close" size={20} color={colors.mutedForeground} />
        </Pressable>
      </View>

      <View style={styles.toolbar}>
        {localUri ? (
          <Image source={{ uri: localUri }} style={styles.preview} />
        ) : (
          <View style={[styles.preview, styles.emptyPreview]}>
            <Icon name="image-off-outline" size={22} color={colors.mutedForeground} />
          </View>
        )}
        <Pressable
          onPress={() => {
            void (async () => {
              setError(null);
              try {
                await onRetake();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not retake this receipt.');
              }
            })();
          }}
          accessibilityRole="button"
          accessibilityLabel="Retake photo"
          style={styles.secondary}
        >
          <Text style={styles.secondaryText}>Retake photo</Text>
        </Pressable>
        <Pressable
          onPress={handleRemove}
          accessibilityRole="button"
          accessibilityLabel="Remove receipt"
          style={styles.secondary}
        >
          <Text style={[styles.secondaryText, styles.danger]}>Remove</Text>
        </Pressable>
      </View>

      <View style={styles.form}>
        <TransactionForm
          initial={item.draft}
          initialCategoryId={initials}
          initialDate={initialDate}
          initialTime={initialTime}
          receiptDate={receiptDate}
          receiptTime={receiptTime}
          title={item.draft?.merchant?.trim() || 'Receipt details'}
          submitLabel={busy ? 'Saving…' : 'Save & ready'}
          error={error ?? undefined}
          lockType
          onSubmit={(input) => {
            const normalizedReceiptTime = normalizedTime(receiptTime);
            const useReceiptTime = Boolean(
              (receiptDate || normalizedReceiptTime) &&
                (!receiptDate || input.date === receiptDate) &&
                (!normalizedReceiptTime ||
                  normalizedTime(input.time) === normalizedReceiptTime),
            );
            void handleSave(input, useReceiptTime);
          }}
          onCancel={onCancel}
        />
      </View>
    </View>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  wrap: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  title: {
    color: colors.foreground,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  preview: {
    width: 56,
    height: 56,
    borderRadius: radii.sm,
    backgroundColor: colors.muted,
  },
  emptyPreview: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondary: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: colors.foreground,
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  danger: {
    color: colors.expenseText,
  },
  form: {
    flex: 1,
  },
});
