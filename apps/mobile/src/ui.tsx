import {
  button,
  fontSize,
  lineHeight,
  radius,
  spacing,
  touchTarget,
  type ThemeColors,
} from '@blueprint/client';
import { Children, useEffect, useState, type ReactNode, type Ref, type ComponentRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type DimensionValue,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useColors } from './account';
import { CheckIcon, RightIcon } from './icons';
import { FONT } from './lib/fonts';
import { keepWords } from './lib/keep-words';

// --- Text --------------------------------------------------------------------

/** Text follows the phone's font size up to here; every screen has room for it. */
export const MAX_FONT_SCALE = 1.3;

export type Tone = 'text' | 'muted' | 'accent' | 'danger' | 'onAccent' | 'onDanger' | 'canvas';
type Size = 'caption' | 'body' | 'heading' | 'title';

const TONES: Record<Tone, keyof ThemeColors> = {
  text: 'text',
  muted: 'textMuted',
  accent: 'accent',
  danger: 'danger',
  onAccent: 'onAccent',
  onDanger: 'onDanger',
  canvas: 'canvas',
};

/** Bold only from 20px (taste rule T-9). */
const SIZES: Record<Size, TextStyle> = {
  caption: {
    fontSize: fontSize.caption,
    lineHeight: Math.round(fontSize.caption * lineHeight.body),
    fontFamily: FONT.regular,
  },
  body: {
    fontSize: fontSize.body,
    lineHeight: fontSize.body * lineHeight.body,
    fontFamily: FONT.regular,
  },
  heading: {
    fontSize: fontSize.heading,
    lineHeight: fontSize.heading * lineHeight.heading,
    fontFamily: FONT.bold,
  },
  title: {
    fontSize: fontSize.title,
    lineHeight: Math.round(fontSize.title * lineHeight.title),
    fontFamily: FONT.bold,
  },
};

/** Breaks lines between words, as on the web. Not part of React Native's own styles. */
const WEB_TEXT = (
  Platform.OS === 'web' ? { wordBreak: 'keep-all', overflowWrap: 'anywhere' } : null
) as TextStyle | null;

/** Lines of about the same length; Android does it with `textBreakStrategy`. */
const BALANCED = (Platform.OS === 'web' ? { textWrap: 'balance' } : null) as TextStyle | null;

interface TProps extends TextProps {
  tone?: Tone;
  size?: Size;
  medium?: boolean;
  center?: boolean;
  underline?: boolean;
}

/** Themed text. It is never cut: it wraps, and what holds it grows. */
export function T({
  tone = 'text',
  size = 'body',
  medium,
  center,
  underline,
  style,
  children,
  ...rest
}: TProps) {
  const c = useColors();
  let content = children;
  let label = rest.accessibilityLabel;
  if (Platform.OS === 'android') {
    const parts = Children.toArray(children);
    if (parts.every((part) => typeof part === 'string' || typeof part === 'number')) {
      const text = parts.join('');
      content = keepWords(text);
      if (content !== text) label ??= text;
    }
  }
  return (
    <Text
      lineBreakStrategyIOS="hangul-word"
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...rest}
      accessibilityLabel={label}
      style={[
        styles.text,
        { color: c[TONES[tone]] },
        SIZES[size],
        medium ? { fontFamily: FONT.medium } : null,
        center ? styles.textCenter : null,
        underline ? styles.underline : null,
        WEB_TEXT,
        style,
      ]}
    >
      {content}
    </Text>
  );
}

/** The one sentence of a screen, with its help line right below. */
export function Lead({
  title,
  help,
  right,
}: {
  title: ReactNode;
  help?: string | null;
  right?: ReactNode;
}) {
  return (
    <View style={[styles.lead, layout.row, { gap: spacing.lg }]}>
      <View style={[layout.grow, { gap: spacing.sm }]}>
        {typeof title === 'string' ? (
          <T size="title" accessibilityRole="header">
            {title}
          </T>
        ) : (
          title
        )}
        {help ? <T tone="muted">{help}</T> : null}
      </View>
      {right}
    </View>
  );
}

/** A screen that only tells one thing: everything in the middle, buttons below. */
export function Message({
  title,
  help,
  children,
}: {
  title: string;
  help?: string | null;
  /** What stands above the sentence (mascot, small board). */
  children?: ReactNode;
}) {
  return (
    <View style={styles.message} accessibilityLiveRegion="polite">
      {children}
      <T size="title" center textBreakStrategy="balanced" accessibilityRole="header">
        {title}
      </T>
      {help ? (
        <T tone="muted" center textBreakStrategy="balanced" style={[styles.messageHelp, BALANCED]}>
          {help}
        </T>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children }: { children: string }) {
  return (
    <T size="caption" tone="muted" accessibilityRole="header">
      {children}
    </T>
  );
}

// --- Buttons -----------------------------------------------------------------

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

interface AppButtonProps {
  label: string;
  onPress(): void;
  variant?: Variant;
  disabled?: boolean;
  /** Looks unavailable but can be pressed, to say what is missing. */
  dimmed?: boolean;
  /** Shows a waiting label and blocks double submits. */
  busy?: boolean;
  /** Next to other content: fits its text, a little lower. */
  inline?: boolean;
}

/** The one button spec (packages/client `button`): 56px high, 16px radius, 16px medium. */
export function AppButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  dimmed,
  busy,
  inline,
}: AppButtonProps) {
  const c = useColors();
  const blocked = !!(disabled || busy);
  const off = blocked || dimmed;
  const background = off
    ? variant === 'ghost'
      ? 'transparent'
      : c.border
    : { primary: c.accent, secondary: c.surfaceAlt, danger: c.danger, ghost: 'transparent' }[
        variant
      ];
  const tone: Tone = off
    ? 'muted'
    : variant === 'primary'
      ? 'onAccent'
      : variant === 'danger'
        ? 'onDanger'
        : 'text';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background },
        inline || variant === 'ghost' ? styles.buttonLow : null,
        inline ? null : styles.buttonBlock,
        pressed ? styles.pressed : null,
      ]}
    >
      <T tone={tone} medium center>
        {busy ? '잠시만요…' : label}
      </T>
    </Pressable>
  );
}

export function IconButton({
  label,
  onPress,
  end,
  disabled,
  children,
}: {
  label: string;
  onPress(): void;
  /** At the right edge: the icon lines up with the side of the screen. */
  end?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        end ? styles.iconEnd : null,
        pressed ? styles.pressed : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

export function LinkText({
  label,
  onPress,
  strong,
  small,
  disabled,
}: {
  label: string;
  onPress(): void;
  strong?: boolean;
  small?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.link, pressed ? styles.pressed : null]}
    >
      <T tone={strong ? 'accent' : 'muted'} size={small ? 'caption' : 'body'} underline center>
        {label}
      </T>
    </Pressable>
  );
}

// --- Fields ------------------------------------------------------------------

/** Not in React Native's styles: a browser needs it to let a field grow. */
const GROWS = (Platform.OS === 'web' ? { fieldSizing: 'content' } : null) as TextStyle | null;

interface InputProps extends TextInputProps {
  invalid?: boolean;
  onSheet?: boolean;
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

/** The bare field. On a sheet it has the canvas colour, elsewhere the surface. */
export function Input({ invalid, onSheet, multiline, style, ...rest }: InputProps) {
  const c = useColors();
  return (
    <TextInput
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={c.textMuted}
      selectionColor={c.accent}
      multiline={multiline}
      {...(multiline ? { textAlignVertical: 'top' } : {})}
      {...rest}
      style={[
        styles.input,
        multiline ? styles.multiline : null,
        multiline ? GROWS : null,
        {
          color: c.text,
          backgroundColor: onSheet ? c.canvas : c.surface,
          borderColor: invalid ? c.danger : c.inputBorder,
        },
        style,
      ]}
    />
  );
}

interface FieldProps extends Omit<InputProps, 'invalid'> {
  label: string;
  error?: string | null;
  hint?: string;
}

export function Field({ label, error, hint, ...rest }: FieldProps) {
  return (
    <View style={{ gap: spacing.sm }}>
      <T size="caption" tone="muted">
        {label}
      </T>
      <Input accessibilityLabel={label} accessibilityHint={hint} invalid={!!error} {...rest} />
      {error ? (
        <FieldError>{error}</FieldError>
      ) : hint ? (
        <T size="caption" tone="muted">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

/**
 * A title to write: one paragraph that grows to as many lines as it needs, so
 * a long one is seen whole. The keyboard's "done" saves, as in a one-line field.
 */
export function TitleField({
  onChange,
  onSubmit,
  ...rest
}: Omit<FieldProps, 'onChange' | 'onChangeText'> & {
  onChange(value: string): void;
  onSubmit(): void;
}) {
  return (
    <Field
      {...rest}
      autoFocus
      onSheet
      multiline
      submitBehavior="submit"
      // The same for the browser, which does not know submitBehavior.
      blurOnSubmit
      returnKeyType="done"
      onChangeText={(text) => onChange(text.replace(/\s*[\r\n]+\s*/g, ' '))}
      onSubmitEditing={onSubmit}
      style={styles.titleInput}
    />
  );
}

export function FieldError({ children, right }: { children: string; right?: boolean }) {
  return (
    <T
      size="caption"
      tone="danger"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={right ? { textAlign: 'right' } : null}
    >
      {children}
    </T>
  );
}

export function Check({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={styles.check}
    >
      <View
        style={[
          styles.checkBox,
          {
            borderColor: checked ? c.accent : c.outline,
            backgroundColor: checked ? c.accent : 'transparent',
          },
        ]}
      >
        {checked ? <CheckIcon small thick color={c.onAccent} /> : null}
      </View>
      <T style={layout.grow}>{label}</T>
    </Pressable>
  );
}

// --- Choices -----------------------------------------------------------------

export function Chip({
  label,
  onPress,
  selected,
  disabled,
  accessibilityLabel = label,
}: {
  label: string;
  onPress(): void;
  /** Given: one of a few choices. Left out: a button. */
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const choice = selected !== undefined;
  return (
    <Pressable
      accessibilityRole={choice ? 'radio' : 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled, ...(choice ? { checked: selected } : {}) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: selected ? c.accentSoft : c.surfaceAlt,
          borderColor: selected ? c.accent : 'transparent',
        },
        pressed ? styles.pressed : null,
      ]}
    >
      <T tone={selected ? 'accent' : 'text'}>{label}</T>
    </Pressable>
  );
}

/** Something to press is a card of its own (taste rule T-4). */
export function OptionCard({
  label,
  description,
  selected,
  onPress,
}: {
  label: string;
  description?: string;
  selected: boolean;
  onPress(): void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={description ? `${label}, ${description}` : label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.option,
        styles.raised,
        {
          backgroundColor: selected || pressed ? c.accentSoft : c.surface,
          borderColor: selected ? c.accent : 'transparent',
        },
      ]}
    >
      <View style={layout.grow}>
        <T tone={selected ? 'accent' : 'text'}>{label}</T>
        {description ? (
          <T size="caption" tone="muted">
            {description}
          </T>
        ) : null}
      </View>
      <RightIcon small color={c.textMuted} />
    </Pressable>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly (readonly [V, string])[];
  value: V;
  onChange(value: V): void;
  label: string;
}) {
  const c = useColors();
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.segmented, { backgroundColor: c.surfaceAlt }]}
    >
      {options.map(([option, text]) => {
        const checked = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={text}
            accessibilityState={{ checked }}
            onPress={() => onChange(option)}
            style={[styles.segment, checked ? { backgroundColor: c.surface } : null]}
          >
            <T tone={checked ? 'accent' : 'muted'} center>
              {text}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

// --- Surfaces ----------------------------------------------------------------

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.surface }, style]}>{children}</View>;
}

export function List({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.list, { backgroundColor: c.surface }]}>{children}</View>;
}

/** A line of a list or a sheet; with `onPress` it opens something. */
export function Row({
  children,
  onPress,
  label,
  disabled,
  minHeight = 64,
}: {
  children: ReactNode;
  onPress?: () => void;
  /** What a screen reader says for the whole line. */
  label?: string;
  disabled?: boolean;
  minHeight?: number;
}) {
  if (!onPress) return <View style={[styles.row, { minHeight }]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { minHeight }, pressed ? styles.pressed : null]}
    >
      {children}
    </Pressable>
  );
}

export function Badge({ label }: { label: string }) {
  const c = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: c.surfaceAlt }]}>
      <T size="caption" tone="muted">
        {label}
      </T>
    </View>
  );
}

/** Read-only text: dots and lines, never cards. */
export function Bullets({ lines }: { lines: readonly { key: string; text: string }[] }) {
  const c = useColors();
  return (
    <View>
      {lines.map(({ key, text }) => (
        <View key={key} style={styles.bulletRow}>
          <View style={[styles.bullet, { backgroundColor: c.bullet }]} />
          <T style={layout.grow}>{text}</T>
        </View>
      ))}
    </View>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const c = useColors();
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={[styles.progress, { backgroundColor: c.surfaceAlt }]}
    >
      <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: c.accent }]} />
    </View>
  );
}

/** Inline error with what to do next. Errors never rely on a toast alone. */
export function ErrorBanner({
  message,
  onRetry,
  busy,
}: {
  message: string;
  onRetry?: () => void;
  busy?: boolean;
}) {
  const c = useColors();
  return (
    <View style={[styles.banner, { backgroundColor: c.dangerSoft }]}>
      <T
        tone="danger"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={styles.bannerText}
      >
        {message}
      </T>
      {onRetry ? (
        <AppButton label="다시 시도" variant="secondary" inline busy={busy} onPress={onRetry} />
      ) : null}
    </View>
  );
}

export function InfoBanner({ message }: { message: string }) {
  const c = useColors();
  return (
    <View style={[styles.banner, { backgroundColor: c.surfaceAlt }]}>
      <T accessibilityLiveRegion="polite" style={styles.bannerText}>
        {message}
      </T>
    </View>
  );
}

export function Brand() {
  return (
    <View style={styles.brand}>
      {/* eslint-disable-next-line @typescript-eslint/no-require-imports */}
      <Image source={require('../assets/logo-mark.png')} style={styles.logo} accessible={false} />
      <T>Blueprint</T>
    </View>
  );
}

// --- Waiting -----------------------------------------------------------------

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced, () => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => subscription?.remove();
  }, []);
  return reduced;
}

export function Skeleton({
  width = '100%',
  height,
  round = radius.sm,
  delay = 0,
}: {
  width?: DimensionValue;
  height: number;
  round?: number;
  delay?: number;
}) {
  const c = useColors();
  const still = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (still) return;
    const to = (toValue: number) =>
      Animated.timing(opacity, {
        toValue,
        duration: 800,
        useNativeDriver: Platform.OS !== 'web',
      });
    const pulse = Animated.sequence([
      Animated.delay(delay),
      Animated.loop(Animated.sequence([to(0.45), to(1)])),
    ]);
    pulse.start();
    return () => {
      pulse.stop();
      opacity.setValue(1);
    };
  }, [opacity, still, delay]);
  return (
    <Animated.View
      style={{ width, height, borderRadius: round, backgroundColor: c.surfaceAlt, opacity }}
    />
  );
}

/** A load that ends within 0.3s shows no placeholders at all. */
export function Late({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View
      accessible
      accessibilityLabel="불러오는 중"
      accessibilityState={{ busy: true }}
      style={[style, { opacity: shown ? 1 : 0 }]}
    >
      {children}
    </View>
  );
}

export const layout = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  spread: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  grow: { flex: 1, minWidth: 0 },
  gapSm: { gap: spacing.sm },
  gapMd: { gap: spacing.md },
  gapLg: { gap: spacing.lg },
  /** The rest of a screen's content, at its lower end. */
  bottom: { marginTop: 'auto', gap: spacing.md },
  centerItems: { alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

const styles = StyleSheet.create({
  text: { includeFontPadding: false },
  textCenter: { textAlign: 'center' },
  underline: { textDecorationLine: 'underline' },
  lead: { paddingTop: spacing.lg, paddingBottom: spacing.md },
  message: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.xxl,
  },
  /** Narrower than the screen, so no single word is left on a line of its own. */
  messageHelp: { maxWidth: 256 },
  pressed: { opacity: 0.7 },
  button: {
    minHeight: button.minHeight,
    paddingHorizontal: button.paddingHorizontal,
    paddingVertical: spacing.sm,
    borderRadius: button.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLow: { minHeight: touchTarget },
  buttonBlock: { alignSelf: 'stretch' },
  iconButton: { width: touchTarget, height: touchTarget, justifyContent: 'center' },
  iconEnd: { alignItems: 'flex-end' },
  link: { minWidth: touchTarget, minHeight: touchTarget, justifyContent: 'center' },
  input: {
    minHeight: 56,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    fontFamily: FONT.regular,
    fontSize: fontSize.body,
  },
  multiline: { paddingVertical: spacing.md, lineHeight: fontSize.body * lineHeight.body },
  titleInput: { paddingVertical: 15 },
  check: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget },
  checkBox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chip: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    maxWidth: '100%',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: radius.lg,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderWidth: 2,
    borderRadius: radius.md,
  },
  raised: { boxShadow: '0px 1px 3px rgba(15, 17, 21, 0.08)' },
  segmented: {
    flexDirection: 'row',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.lg,
  },
  segment: {
    flex: 1,
    minHeight: touchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: { padding: spacing.lg, borderRadius: radius.lg },
  list: { paddingVertical: spacing.sm, paddingHorizontal: spacing.lg, borderRadius: radius.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.sm },
  bulletRow: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm },
  bullet: { width: 8, height: 8, marginTop: 8, borderRadius: 4 },
  progress: { height: 8, borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
  },
  bannerText: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56 },
  logo: { width: 32, height: 32, borderRadius: radius.sm },
});
