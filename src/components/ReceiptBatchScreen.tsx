import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useReceiptBatch } from '../context/ReceiptBatchContext';
import { useTheme, useThemedStyles } from '../context/ThemeContext';
import { fonts, radii, text } from '../theme';
import type { ThemeColors } from '../theme';
import { EmptyState } from './EmptyState';
import { Icon } from './Icon';
import { ReceiptBatchEdit } from './ReceiptBatchEdit';
import { ReceiptBatchRow } from './ReceiptBatchRow';

interface ReceiptBatchScreenProps {
  visible: boolean;
  onClose: () => void;
}

export function ReceiptBatchScreen({ visible, onClose }: ReceiptBatchScreenProps) {
  const styles = useThemedStyles(makeStyles);
  const { colors } = useTheme();
  const {
    items,
    readyCount,
    confirm,
    confirmAll,
    retry,
    remove,
    retake,
    updateDraft,
    discardAll,
    reviewTarget,
  } = useReceiptBatch();
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    if (visible && reviewTarget) setEditingId(reviewTarget);
  }, [reviewTarget, visible]);

  const editing = editingId
    ? items.find((item) => item.captureId === editingId) ?? null
    : null;

  useEffect(() => {
    if (editingId && !editing) setEditingId(null);
  }, [editing, editingId]);

  useEffect(() => {
    if (visible && items.length === 0 && !editingId) onClose();
  }, [editingId, items.length, onClose, visible]);

  const run = async (action: () => Promise<void>, message: string) => {
    try {
      await action();
    } catch (error) {
      Alert.alert('Could not confirm', error instanceof Error ? error.message : message);
    }
  };

  const confirmDiscardAll = () => {
    Alert.alert('Discard all receipts?', 'Every local draft and photo will be deleted.', [
      { text: 'Keep them', style: 'cancel' },
      {
        text: 'Discard all',
        style: 'destructive',
        onPress: () => {
          void discardAll();
        },
      },
    ]);
  };

  const close = () => {
    if (editingId) {
      setEditingId(null);
      return;
    }
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={close}
      statusBarTranslucent
    >
      <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
        {editing ? (
          <View style={styles.content}>
            <ReceiptBatchEdit
              item={editing}
              onSave={async (input, useReceiptTime) => {
                await updateDraft(editing.captureId, input, useReceiptTime);
                setEditingId(null);
              }}
              onCancel={() => setEditingId(null)}
              onRemove={async () => {
                await remove(editing.captureId);
                setEditingId(null);
              }}
              onRetake={async () => {
                await retake(editing.captureId);
                setEditingId(null);
              }}
            />
          </View>
        ) : (
          <View style={styles.content}>
            <View style={styles.header}>
              <View style={styles.headerTitle}>
                <Text style={[text.heading, styles.title]}>Receipts</Text>
                <View style={styles.chip}>
                  <Text style={styles.chipText}>{items.length}</Text>
                </View>
              </View>
              <View style={styles.headerActions}>
                {items.length > 0 ? (
                  <Pressable
                    onPress={confirmDiscardAll}
                    accessibilityRole="button"
                    accessibilityLabel="Discard all receipts"
                    style={styles.headerAction}
                  >
                    <Text style={[styles.headerActionText, styles.danger]}>Discard all</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close receipts"
                  style={styles.iconButton}
                >
                  <Icon name="close" size={20} color={colors.mutedForeground} />
                </Pressable>
              </View>
            </View>

            {items.length === 0 ? (
              <View style={styles.empty}>
                <EmptyState
                  icon="receipt"
                  title="No receipts waiting."
                  subtitle="Scan a receipt and it will wait here for review."
                />
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  accessibilityLabel="Close receipts"
                  style={styles.primary}
                >
                  <Text style={styles.primaryText}>Close</Text>
                </Pressable>
              </View>
            ) : (
              <>
                {readyCount > 0 ? (
                  <Pressable
                    onPress={() => {
                      void run(confirmAll, 'Try confirming again.');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Confirm all ${readyCount} ready receipts`}
                    style={styles.primary}
                  >
                    <Text style={styles.primaryText}>Confirm all ({readyCount})</Text>
                  </Pressable>
                ) : null}

                <ScrollView
                  contentContainerStyle={styles.list}
                  showsVerticalScrollIndicator={false}
                >
                  {items.map((item) => (
                    <ReceiptBatchRow
                      key={item.captureId}
                      item={item}
                      ownerId={item.ownerId}
                      onConfirm={() => {
                        void run(() => confirm(item.captureId), 'Try confirming again.');
                      }}
                      onRetry={() => {
                        void run(() => retry(item.captureId), 'Try again.');
                      }}
                      onEdit={() => setEditingId(item.captureId)}
                      onCancel={() => {
                        void run(() => remove(item.captureId), 'Try removing it again.');
                      }}
                    />
                  ))}
                </ScrollView>
              </>
            )}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: 430,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  header: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: colors.foreground,
  },
  chip: {
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: {
    color: colors.secondaryForeground,
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerAction: {
    minHeight: 44,
    paddingHorizontal: 6,
    justifyContent: 'center',
  },
  headerActionText: {
    fontFamily: fonts.semibold,
    fontSize: 12,
  },
  danger: {
    color: colors.expenseText,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    minHeight: 48,
    borderRadius: radii.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 10,
  },
  primaryText: {
    color: colors.primaryForeground,
    fontFamily: fonts.bold,
    fontSize: 14,
  },
  list: {
    paddingBottom: 32,
  },
  empty: {
    flex: 1,
    justifyContent: 'center',
    paddingBottom: 60,
  },
});
