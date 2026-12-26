import { fontSize, radius, spacing, touchTarget, type ViewCatalogEntry } from '@blueprint/client';
import type { ViewType } from '@blueprint/shared-types';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from './account';
import { Badge, Sheet, T, layout } from './ui';

/** A selectable pill (year filter, period, view chip). */
export function Pill({
  label,
  selected,
  onPress,
  accessibilityLabel,
  role = 'radio',
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  role?: 'radio' | 'button';
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={role === 'radio' ? { selected: !!selected } : undefined}
      onPress={onPress}
      hitSlop={4}
      style={[
        styles.pill,
        {
          backgroundColor: selected ? c.accentSoft : c.surface,
          borderColor: selected ? c.accent : c.border,
        },
      ]}
    >
      <Text style={[styles.pillLabel, { color: selected ? c.accent : c.text }]}>{label}</Text>
    </Pressable>
  );
}

/** A collapsed section: only the heading shows until it is opened. */
export function Collapsible({
  title,
  children,
  onOpen,
  initiallyOpen = false,
}: {
  title: string;
  children: ReactNode;
  /** Called each time the section is opened (e.g. to load its content). */
  onOpen?: () => void;
  initiallyOpen?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View style={layout.gapSm}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        onPress={() => {
          if (!open) onOpen?.();
          setOpen(!open);
        }}
        style={styles.collapsibleHead}
      >
        <Text style={[styles.collapsibleLabel, { color: c.textMuted }]}>
          {open ? '▾' : '▸'} {title}
        </Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}

/** A tiny static 3×3 picture of a mandalart, for the recommendation card. */
export function MiniMandalart() {
  const c = useColors();
  return (
    <View accessible accessibilityLabel="9칸 표 미리보기" style={styles.preview}>
      {Array.from({ length: 9 }, (_, index) => (
        <View
          key={index}
          style={[
            styles.previewCell,
            index === 4
              ? { backgroundColor: c.accentSoft, borderColor: c.accent }
              : { backgroundColor: c.surfaceAlt, borderColor: c.border },
          ]}
        />
      ))}
    </View>
  );
}

/** A placeholder block shown while content loads. */
export function Skeleton({ height }: { height: number }) {
  const c = useColors();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.skeleton, { height, backgroundColor: c.surfaceAlt }]}
    />
  );
}

/**
 * The list of formats (views). Views without a renderer are shown disabled
 * as "Phase 3 예정"; choosing a view never moves goal data.
 */
export function FormatSheet({
  open,
  onClose,
  title,
  catalog,
  current,
  note,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  catalog: readonly ViewCatalogEntry[];
  current: ViewType;
  note?: string;
  onSelect: (viewType: ViewType) => void;
}) {
  const c = useColors();
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {note ? (
        <T size="small" tone="muted">
          {note}
        </T>
      ) : null}
      <View accessibilityRole="radiogroup" style={layout.gapSm}>
        {catalog.map((entry) => {
          const selected = entry.viewType === current;
          return (
            <Pressable
              key={entry.viewType}
              accessibilityRole="radio"
              accessibilityLabel={
                entry.available
                  ? `${entry.name}${selected ? ', 현재 보기' : ''}`
                  : `${entry.name}, Phase 3 예정`
              }
              accessibilityState={{ selected, disabled: !entry.available }}
              disabled={!entry.available}
              onPress={() => onSelect(entry.viewType)}
              style={[
                styles.format,
                {
                  backgroundColor: selected ? c.accentSoft : c.surface,
                  borderColor: selected ? c.accent : c.border,
                },
                entry.available ? null : styles.unavailable,
              ]}
            >
              <View style={layout.grow}>
                <T bold>{entry.name}</T>
                <T size="small" tone="muted">
                  {entry.description}
                </T>
              </View>
              {selected ? (
                <T size="small" tone="accent" bold>
                  ✓ 현재
                </T>
              ) : entry.available ? null : (
                <Badge label="Phase 3 예정" />
              )}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  pill: {
    minHeight: touchTarget,
    minWidth: touchTarget,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillLabel: { fontSize: fontSize.label, fontWeight: '700' },
  collapsibleHead: { minHeight: touchTarget, justifyContent: 'center' },
  collapsibleLabel: { fontSize: fontSize.label, fontWeight: '800' },
  preview: { width: 84, flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  previewCell: { width: 26, height: 26, borderRadius: 6, borderWidth: 1 },
  skeleton: { borderRadius: radius.md },
  format: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  unavailable: { opacity: 0.55 },
});
