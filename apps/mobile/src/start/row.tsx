import { spacing, spacingFine, type StartIconName } from '@blueprint/client';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from '../account';
import { CheckSquare, type Press } from './controls';
import { Icon } from './icon';
import { ColorDot, Text, useLargeText } from './text';

/** The line over every row but the first. It leaves 16 free at both ends, none in a sheet. */
export function RowLine({ start = 16, end = 16 }: { start?: number; end?: number }) {
  const c = useColors();
  return (
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: start,
        right: end,
        height: 1,
        backgroundColor: c.border,
      }}
    />
  );
}

/**
 * A line of a card or a sheet; all of it is pressed. By default it opens
 * something (arrow). `checked`: a checkbox. `chosen`: one of a few, with a tick.
 */
export function Row({
  children,
  small,
  smallTone = 'small',
  size = 'normal',
  icon,
  value,
  color,
  checked,
  chosen,
  first,
  inSheet,
  name,
  disabled,
  onPress,
}: Press & {
  children: string;
  small?: string | null;
  smallTone?: 'small' | 'accent';
  /** normal 64, snug 56, tight 52 with the small text beside the name. */
  size?: 'normal' | 'snug' | 'tight';
  icon?: StartIconName;
  /** Blue words before the arrow. */
  value?: string | null;
  /** Its own colour: say its name in `name`. */
  color?: string | null;
  checked?: boolean;
  chosen?: boolean;
  /** No line over it. */
  first?: boolean;
  /** No space at the sides: the sheet has it. */
  inSheet?: boolean;
}) {
  const c = useColors();
  const large = useLargeText();
  const beside = size === 'tight' && !large;
  let end: ReactNode = <Icon name="next" style={{ marginRight: inSheet ? -6 : -2 }} />;
  if (checked !== undefined) {
    end = <CheckSquare checked={checked} style={{ marginRight: inSheet ? 0 : spacingFine.xs }} />;
  } else if (chosen !== undefined) {
    end = chosen ? <Icon name="chosen" style={{ marginRight: -4 }} /> : null;
  }
  return (
    <Pressable
      accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
      accessibilityLabel={name ?? [children, small, value].filter(Boolean).join(', ')}
      accessibilityState={{ checked, selected: chosen, disabled: !!disabled }}
      aria-checked={checked}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { minHeight: { normal: 64, snug: 56, tight: 52 }[size] },
        size === 'snug' && !inSheet ? styles.snug : null,
        inSheet ? styles.inSheet : null,
        pressed ? { backgroundColor: c.surfaceAlt } : null,
      ]}
    >
      {first ? null : <RowLine {...(inSheet ? { start: 0, end: 0 } : {})} />}
      {icon ? <Icon name={icon} style={{ marginRight: spacingFine.xs }} /> : null}
      <ColorDot color={color} />
      <View style={styles.grow}>
        {beside ? (
          <Text>
            {children}
            {small ? (
              <Text small tone={smallTone}>
                {/* Text inside text has no margin: spaces of about 8. */}
                {`\u2002\u200a${small}`}
              </Text>
            ) : null}
          </Text>
        ) : (
          <>
            <Text>{children}</Text>
            {small ? (
              <Text small tone={smallTone}>
                {small}
              </Text>
            ) : null}
          </>
        )}
      </View>
      {value ? (
        <Text tone="accent" style={styles.fixed}>
          {value}
        </Text>
      ) : null}
      {end}
    </Pressable>
  );
}

export function AddRow({
  children,
  low,
  inSheet,
  disabled,
  onPress,
}: Press & {
  children: string;
  /** 48 instead of 56. */
  low?: boolean;
  inSheet?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={children}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.add,
        { minHeight: low ? 48 : 56 },
        pressed ? { backgroundColor: c.surfaceAlt } : null,
      ]}
    >
      <RowLine {...(inSheet ? { start: 0, end: 0 } : {})} />
      <Icon name="plus" />
      <Text tone="accent">{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacingFine.snug,
  },
  snug: { paddingVertical: 6 },
  inSheet: { paddingLeft: 0, paddingRight: 0 },
  grow: { flex: 1, minWidth: 0 },
  fixed: { flexShrink: 0 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
});
