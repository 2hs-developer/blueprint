import { LARGE_TEXT_FROM, spacing, spacingFine, type ThemeColors } from '@blueprint/client';
import type { ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions, type TextProps } from 'react-native';
import { useColors } from '../account';
import { FONT } from '../lib/fonts';
import { T } from '../ui';

/** These screens were drawn up to double size (docs/screens/common.md §7). */
export const MAX_SCALE = 2;

/** The phone's text is large: the parts then change their layout. */
export const useLargeText = () => useWindowDimensions().fontScale > LARGE_TEXT_FROM;

/** Icons and circles are half as large again with large text. */
export const useGrown = () => {
  const large = useLargeText();
  return (size: number) => (large ? size * 1.5 : size);
};

/** Space above, in dp. Parts have no outer space of their own. */
export interface Spaced {
  top?: number;
}

export type TextTone = 'text' | 'muted' | 'small' | 'accent' | 'danger' | 'onAccent';
export const TONES: Record<TextTone, keyof ThemeColors> = {
  text: 'text',
  muted: 'textMuted',
  small: 'textSmall',
  accent: 'accent',
  danger: 'danger',
  onAccent: 'onAccent',
};

export interface StartTextProps extends TextProps, Spaced {
  small?: boolean;
  tone?: TextTone;
  medium?: boolean;
  center?: boolean;
}

export function Text({
  small,
  tone = small ? 'small' : 'text',
  top,
  style,
  ...rest
}: StartTextProps) {
  const c = useColors();
  return (
    <T
      maxFontSizeMultiplier={MAX_SCALE}
      size={small ? 'caption' : 'body'}
      {...rest}
      style={[{ color: c[TONES[tone]], marginTop: top }, style]}
    />
  );
}

/** The colour a goal was given. Whoever draws it also says its name. */
export function ColorDot({ color }: { color: string | null | undefined }) {
  return color ? (
    <View
      style={{ width: 10, height: 10, borderRadius: 5, flexShrink: 0, backgroundColor: color }}
    />
  ) : null;
}

/** An error where it happened. It is read out at once. */
export function ErrorText({ children, top = spacing.sm }: { children: string } & Spaced) {
  return (
    <Text
      small
      tone="danger"
      top={top}
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
    >
      {children}
    </Text>
  );
}

/** Lines that read as one sentence. */
export const joinLines = (lines: string | readonly string[]) =>
  typeof lines === 'string'
    ? { text: lines, name: lines }
    : { text: lines.join('\n'), name: lines.join(' ') };

export function Title({ children, help }: { children: string | readonly string[]; help?: string }) {
  const { text, name } = joinLines(children);
  return (
    <>
      <T
        size="title"
        maxFontSizeMultiplier={MAX_SCALE}
        accessibilityRole="header"
        accessibilityLabel={name}
      >
        {text}
      </T>
      {help ? (
        <Text tone="muted" top={spacingFine.xs}>
          {help}
        </Text>
      ) : null}
    </>
  );
}

/** The title of screens without a top row, with what stands at its right. */
export function TitleRow({
  children,
  action,
  tall = false,
}: {
  children: string | readonly string[];
  action?: ReactNode;
  /** Two lines of title: the action stays beside the first. */
  tall?: boolean;
}) {
  const large = useLargeText();
  return (
    <View style={[styles.row, tall ? (large ? styles.above : styles.tall) : null]}>
      <View style={[large && tall ? null : styles.grow, tall ? styles.lower : null]}>
        <Title>{children}</Title>
      </View>
      {action ? (
        <View style={[styles.action, large && tall ? styles.end : null]}>{action}</View>
      ) : null}
    </View>
  );
}

export function Heading({ children, top }: { children: string } & Spaced) {
  return (
    <T
      size="heading"
      maxFontSizeMultiplier={MAX_SCALE}
      accessibilityRole="header"
      style={{ marginTop: top }}
    >
      {children}
    </T>
  );
}

/** The small name over a group of rows. */
export function GroupTitle({ children }: { children: string }) {
  return (
    <Text small accessibilityRole="header" style={styles.group}>
      {children}
    </Text>
  );
}

/** The letter inside a circle; `most` is how far it may grow. */
export function CircleText({
  children,
  tone,
  weight = 'regular',
  most,
}: {
  children: string;
  tone: TextTone;
  weight?: keyof typeof FONT;
  most: number;
}) {
  return (
    <Text
      tone={tone}
      center
      maxFontSizeMultiplier={most / 14}
      style={{ fontSize: 14, lineHeight: 20, fontFamily: FONT[weight] }}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  tall: { alignItems: 'flex-start' },
  above: { flexDirection: 'column-reverse', alignItems: 'stretch' },
  lower: { paddingTop: spacing.sm },
  grow: { flex: 1, minWidth: 0 },
  action: { marginRight: -spacingFine.snug },
  end: { alignItems: 'flex-end' },
  group: { marginTop: spacing.lg, marginBottom: spacing.sm },
});
