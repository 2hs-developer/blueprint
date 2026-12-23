import { button, fontSize, radius, spacing, touchTarget } from '@blueprint/client';
import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from './account';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

/** Full screen: safe area, scrolls when the content or keyboard needs it. */
export function Screen({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <SafeAreaView style={[styles.flex, { backgroundColor: c.canvas }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.screen}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type Tone = 'text' | 'muted' | 'accent' | 'danger';
type Size = 'hero' | 'title' | 'body' | 'small' | 'caption' | 'section';

interface TProps extends TextProps {
  tone?: Tone;
  size?: Size;
  bold?: boolean;
  center?: boolean;
}

const SIZES: Record<Size, { fontSize: number; lineHeight: number; fontWeight?: '700' | '800' }> = {
  hero: { fontSize: fontSize.hero, lineHeight: 36, fontWeight: '800' },
  title: { fontSize: fontSize.title, lineHeight: 30, fontWeight: '800' },
  body: { fontSize: fontSize.body, lineHeight: 22 },
  small: { fontSize: fontSize.label, lineHeight: 19 },
  caption: { fontSize: fontSize.caption, lineHeight: 17 },
  section: { fontSize: fontSize.label, lineHeight: 19, fontWeight: '800' },
};

/** Themed text. Scales with the system font size. */
export function T({ tone, size = 'body', bold, center, style, ...rest }: TProps) {
  const c = useColors();
  const resolved: Tone = tone ?? (size === 'caption' || size === 'section' ? 'muted' : 'text');
  const color = { text: c.text, muted: c.textMuted, accent: c.accent, danger: c.danger }[resolved];
  return (
    <Text
      {...rest}
      style={[
        { color },
        SIZES[size],
        bold ? styles.bold : null,
        center ? styles.center : null,
        style,
      ]}
    />
  );
}

interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  busy?: boolean;
  /** Fit the content instead of the full width. */
  inline?: boolean;
  accessibilityLabel?: string;
}

/** The one button spec (44px high, 16px padding, 14px radius, 13px/800). */
export function AppButton({
  label,
  onPress,
  variant = 'primary',
  disabled,
  busy,
  inline,
  accessibilityLabel,
}: AppButtonProps) {
  const c = useColors();
  const palette = {
    primary: { background: c.accent, text: c.onAccent, border: c.accent },
    secondary: { background: c.surface, text: c.text, border: c.border },
    danger: { background: c.danger, text: c.onDanger, border: c.danger },
    ghost: { background: 'transparent', text: c.textMuted, border: 'transparent' },
  }[variant];
  const blocked = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!blocked, busy: !!busy }}
      disabled={blocked}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: palette.background, borderColor: palette.border },
        inline ? styles.inline : null,
        blocked ? styles.disabled : pressed ? styles.pressed : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={palette.text} />
      ) : (
        <Text style={[styles.buttonLabel, { color: palette.text }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function LinkText({
  label,
  onPress,
  strong,
  disabled,
}: {
  label: string;
  onPress: () => void;
  strong?: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="link"
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={styles.link}
    >
      <Text style={[styles.linkLabel, { color: strong ? c.accent : c.textMuted }]}>{label}</Text>
    </Pressable>
  );
}

interface FieldProps extends TextInputProps {
  label: string;
  error?: string | null;
  hint?: string;
}

export function Field({ label, error, hint, ...rest }: FieldProps) {
  const c = useColors();
  return (
    <View style={styles.gapSm}>
      <T size="small" bold>
        {label}
      </T>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.textMuted}
        {...rest}
        style={[
          styles.input,
          { backgroundColor: c.surface, color: c.text, borderColor: error ? c.danger : c.border },
        ]}
      />
      {error ? (
        <T size="small" tone="danger" accessibilityRole="alert">
          {error}
        </T>
      ) : hint ? (
        <T size="caption">{hint}</T>
      ) : null}
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      {children}
    </View>
  );
}

export function List({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.list, { backgroundColor: c.surface, borderColor: c.border }]}>
      {children}
    </View>
  );
}

export function ListRow({
  children,
  onPress,
  first,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  first?: boolean;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  const style = [styles.listRow, { borderTopColor: c.border, borderTopWidth: first ? 0 : 1 }];
  if (!onPress) return <View style={style}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={style}
    >
      {children}
    </Pressable>
  );
}

export function Badge({ label }: { label: string }) {
  const c = useColors();
  return (
    <View style={[styles.badge, { backgroundColor: c.surfaceAlt }]}>
      <Text style={[styles.badgeLabel, { color: c.textMuted }]}>{label}</Text>
    </View>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const c = useColors();
  return (
    <View
      accessibilityRole="alert"
      style={[styles.banner, { backgroundColor: c.dangerSoft, borderColor: c.dangerSoft }]}
    >
      <Text style={[styles.bannerText, styles.bold, { color: c.danger }]}>{message}</Text>
      {onRetry ? (
        <AppButton label="다시 시도" variant="secondary" inline onPress={onRetry} />
      ) : null}
    </View>
  );
}

export function InfoBanner({ message }: { message: string }) {
  const c = useColors();
  return (
    <View style={[styles.banner, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}>
      <Text style={[styles.bannerText, { color: c.text }]}>{message}</Text>
    </View>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const c = useColors();
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: pct }}
      style={[styles.progress, { backgroundColor: c.border }]}
    >
      <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: c.accent }]} />
    </View>
  );
}

export function Header({
  title,
  onBack,
  right,
}: {
  title: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  const c = useColors();
  return (
    <View style={styles.header}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="뒤로"
          onPress={onBack}
          style={styles.iconButton}
        >
          <Text style={[styles.icon, { color: c.text }]}>‹</Text>
        </Pressable>
      ) : null}
      <Text accessibilityRole="header" style={[styles.headerTitle, { color: c.text }]}>
        {title}
      </Text>
      {right}
    </View>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
}: {
  icon: string;
  label: string;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.iconButton}
    >
      <Text style={[styles.icon, { color: c.text }]}>{icon}</Text>
    </Pressable>
  );
}

export function Brand() {
  const c = useColors();
  return (
    <View style={styles.rowSm}>
      {/* eslint-disable-next-line @typescript-eslint/no-require-imports */}
      <Image source={require('../assets/logo-mark.png')} style={styles.logo} accessible={false} />
      <Text style={[styles.brand, { color: c.text }]}>Blueprint</Text>
    </View>
  );
}

export function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} 수정`}
      onPress={onPress}
      hitSlop={4}
      style={[styles.chip, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}
    >
      <Text numberOfLines={1} style={[styles.chipLabel, { color: c.text }]}>
        {label} ✎
      </Text>
    </Pressable>
  );
}

export function OptionCard({
  label,
  description,
  selected,
  onPress,
}: {
  label: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[
        styles.option,
        {
          backgroundColor: selected ? c.accentSoft : c.surface,
          borderColor: selected ? c.accent : c.border,
        },
      ]}
    >
      <View style={styles.grow}>
        <T bold>{label}</T>
        {description ? (
          <T size="small" tone="muted">
            {description}
          </T>
        ) : null}
      </View>
      <Text style={{ color: c.textMuted }}>›</Text>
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
  onChange: (value: V) => void;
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
        const selected = option === value;
        return (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(option)}
            style={[
              styles.segment,
              selected ? { backgroundColor: c.surface, borderColor: c.border } : null,
            ]}
          >
            <Text style={[styles.buttonLabel, { color: selected ? c.accent : c.textMuted }]}>
              {text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Check({
  label,
  checked,
  onChange,
  bold,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  bold?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      style={styles.check}
    >
      <View
        style={[
          styles.checkBox,
          {
            borderColor: checked ? c.accent : c.border,
            backgroundColor: checked ? c.accent : c.surface,
          },
        ]}
      >
        {checked ? <Text style={[styles.checkMark, { color: c.onAccent }]}>✓</Text> : null}
      </View>
      <T style={styles.grow} bold={bold}>
        {label}
      </T>
    </Pressable>
  );
}

/** Bottom sheet. A tap on the dimmed background or the back button closes it. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  overlay,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** Drawn above the sheet, e.g. a toast (a modal covers the screen's own). */
  overlay?: ReactNode;
}) {
  const c = useColors();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable
          accessibilityLabel="닫기"
          accessibilityRole="button"
          onPress={onClose}
          style={[styles.flex, { backgroundColor: c.overlay }]}
        />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.surface }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.gapXl}>
            <T size="title" accessibilityRole="header">
              {title}
            </T>
            {children}
          </ScrollView>
        </View>
        {overlay}
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Two-step confirmation for destructive actions. */
export function ConfirmSheet({
  open,
  title,
  message,
  confirmLabel,
  danger,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <T tone="muted">{message}</T>
      {error ? <ErrorBanner message={error} /> : null}
      <View style={styles.gapMd}>
        <AppButton
          label={confirmLabel}
          variant={danger ? 'danger' : 'primary'}
          busy={busy}
          onPress={onConfirm}
        />
        <AppButton label="취소" variant="ghost" onPress={onClose} />
      </View>
    </Sheet>
  );
}

/** Short feedback for save, copy and similar (about 1.4 seconds). */
export function useToast() {
  const c = useColors();
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 1400);
    return () => clearTimeout(timer);
  }, [message]);
  const toast = message ? (
    <View pointerEvents="none" style={styles.toastWrap}>
      <View accessibilityLiveRegion="polite" style={[styles.toast, { backgroundColor: c.text }]}>
        <Text style={[styles.bannerText, styles.bold, { color: c.canvas }]}>{message}</Text>
      </View>
    </View>
  ) : null;
  return { toast, show: setMessage };
}

export function LoadingScreen() {
  const c = useColors();
  return (
    <View
      accessibilityLabel="불러오는 중"
      style={[styles.flex, styles.middle, { backgroundColor: c.canvas }]}
    >
      <ActivityIndicator color={c.accent} />
    </View>
  );
}

export function SetupNeeded() {
  return (
    <Screen>
      <Brand />
      <ErrorBanner message="서버 연결 설정이 없어요. 저장소 루트의 .env에 Supabase 주소와 공개 키를 넣고 다시 실행해 주세요." />
    </Screen>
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
  gapXl: { gap: spacing.xl },
  bottom: { marginTop: 'auto', gap: spacing.md },
  centerItems: { alignItems: 'center', gap: spacing.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

const styles = StyleSheet.create({
  flex: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  middle: { alignItems: 'center', justifyContent: 'center' },
  screen: {
    flexGrow: 1,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  bold: { fontWeight: '700' },
  center: { textAlign: 'center' },
  gapSm: { gap: 6 },
  gapMd: { gap: spacing.md },
  gapXl: { gap: spacing.xl },
  rowSm: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  button: {
    minHeight: button.minHeight,
    paddingHorizontal: button.paddingHorizontal,
    borderRadius: button.radius,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  inline: { alignSelf: 'auto' },
  buttonLabel: {
    fontSize: button.fontSize,
    fontWeight: button.fontWeight,
    lineHeight: Math.round(button.fontSize * button.lineHeight),
  },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  link: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: spacing.xs },
  linkLabel: { fontSize: fontSize.label, fontWeight: '700', textDecorationLine: 'underline' },
  input: {
    minHeight: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderRadius: radius.md,
    fontSize: 16,
  },
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.lg, gap: spacing.md },
  list: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: spacing.lg,
  },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill },
  badgeLabel: { fontSize: fontSize.caption, fontWeight: '700' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  bannerText: { flex: 1, fontSize: fontSize.label, lineHeight: 19 },
  progress: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: radius.pill },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: touchTarget },
  headerTitle: { flex: 1, fontSize: 17, fontWeight: '800' },
  iconButton: {
    width: touchTarget,
    height: touchTarget,
    marginHorizontal: -10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { fontSize: 22 },
  logo: { width: 28, height: 28, borderRadius: radius.sm },
  brand: { fontSize: 17, fontWeight: '800' },
  chip: {
    minHeight: 36,
    maxWidth: '100%',
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipLabel: { fontSize: fontSize.label, fontWeight: '700' },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  segmented: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.md },
  segment: {
    flex: 1,
    minHeight: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: touchTarget },
  checkBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMark: { fontSize: 14, fontWeight: '800' },
  sheet: {
    maxHeight: '88%',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xxl,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 32, alignItems: 'center' },
  toast: { paddingHorizontal: spacing.lg, paddingVertical: 10, borderRadius: radius.pill },
});
