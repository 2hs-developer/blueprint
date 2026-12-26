import {
  PROVIDER_LOOKS,
  PROVIDER_MARKS,
  PROVIDER_MARK_SIZE,
  PROVIDER_RADIUS,
  START_COPY,
  button,
  radius,
  spacing,
  spacingFine,
  touchTarget,
  touchTargetSmall,
  type SocialProvider,
  type StartIconName,
  type WeekMark,
} from '@blueprint/client';
import { useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useAccount, useColors } from '../account';
import { useReducedMotion } from '../ui';
import { Icon } from './icon';
import { CircleText, Text, useGrown, useLargeText, type Spaced, type TextTone } from './text';

export interface Press {
  onPress?: () => void;
  disabled?: boolean;
  /** Said instead of the words that are seen. */
  name?: string;
}

const faded = ({ pressed }: { pressed: boolean }) => (pressed ? styles.pressed : null);

/** The main button of a screen or sheet. While busy, give it the words for that. */
export function MainButton({
  children,
  busy,
  disabled,
  name,
  why,
  top,
  onPress,
}: Press &
  Spaced & {
    children: string;
    busy?: boolean;
    /** Read out while it cannot be pressed. */ why?: string;
  }) {
  const c = useColors();
  const off = !!(disabled || busy);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityHint={off ? why : undefined}
      accessibilityState={{ disabled: off, busy: !!busy }}
      disabled={off}
      onPress={onPress}
      style={(state) => [
        styles.main,
        { marginTop: top, backgroundColor: off ? c.disabled : c.accent },
        faded(state),
      ]}
    >
      <Text tone={off ? 'small' : 'onAccent'} medium center>
        {children}
      </Text>
    </Pressable>
  );
}

/** Blue: the next thing to do. `quiet`: another way. `start`: at the left, as wide as its words. */
export function TextButton({
  children,
  quiet,
  start,
  top = spacingFine.xs,
  name,
  disabled,
  onPress,
}: Press & Spaced & { children: string; quiet?: boolean; start?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.textButton,
        start ? styles.textStart : null,
        { marginTop: top },
        faded(state),
      ]}
    >
      <Text tone={quiet ? 'small' : 'accent'} center={!start}>
        {children}
      </Text>
    </Pressable>
  );
}

/** Words in the top row, in a title row or beside a line. */
export function SmallAction({
  children,
  tone = 'muted',
  flush,
  name,
  disabled,
  onPress,
}: Press & {
  children: string;
  tone?: TextTone;
  /** Its words end (or start) exactly at the edge. */
  flush?: 'start' | 'end';
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.tap,
        flush ? { alignItems: `flex-${flush}` } : styles.tapWords,
        faded(state),
      ]}
    >
      <Text tone={tone}>{children}</Text>
    </Pressable>
  );
}

/** The drawn edge of an icon, not its box, ends on the margin. */
const EDGE: Partial<Record<StartIconName, number>> = { close: -10, settings: -6 };

export function IconButton({
  icon,
  name,
  disabled,
  onPress,
}: Press & { icon: StartIconName; name: string }) {
  const large = useLargeText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [styles.tap, faded(state)]}
    >
      {/* Half of it, because the button centres what is in it. */}
      <Icon name={icon} style={large ? null : { left: -(EDGE[icon] ?? 0) / 2 }} />
    </Pressable>
  );
}

/** The name of a shape or another setting; opens a sheet. */
export function PickerButton({ children, onPress, disabled }: Press & { children: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={children}
      accessibilityState={{ expanded: false, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [styles.tap, styles.picker, faded(state)]}
    >
      <Text>{children}</Text>
      <Icon name="down" />
    </Pressable>
  );
}

/** `selected` left out: a chip that does something instead of a choice. */
export function Chip({
  children,
  selected,
  accent,
  tight,
  name,
  disabled,
  onPress,
}: Press & {
  children: string;
  selected?: boolean;
  accent?: boolean;
  /** Set by `Chips` in columns: less space beside the words. */
  tight?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityState={{ selected, disabled: !!disabled }}
      aria-pressed={selected}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.chip,
        tight ? styles.chipTight : null,
        {
          backgroundColor: selected ? c.accentSoft : c.surface,
          borderColor: selected ? c.accent : c.inputBorder,
        },
        // The thicker line grows inwards.
        selected ? { borderWidth: 2, paddingVertical: 6, paddingHorizontal: tight ? 6 : 14 } : null,
        faded(state),
      ]}
    >
      <Text tone={selected || accent ? 'accent' : 'text'} center>
        {children}
      </Text>
    </Pressable>
  );
}

/**
 * Chips in a line that wraps, or side by side in two or three equal columns.
 * Three stand below each other with large text.
 */
export function Chips<Key extends string>({
  columns,
  name,
  top,
  items,
  children,
}: Spaced & {
  columns?: 2 | 3;
  name?: string;
  /** For columns: what `Chip` gets, in reading order. */
  items?: readonly (Press & { key: Key; text: string; selected: boolean })[];
  children?: ReactNode;
}) {
  const large = useLargeText();
  if (!columns || !items) return <View style={[styles.chips, { marginTop: top }]}>{children}</View>;
  const across = large && columns === 3 ? 1 : columns;
  const rows = Array.from({ length: Math.ceil(items.length / across) }, (_, row) =>
    items.slice(row * across, (row + 1) * across),
  );
  return (
    <View accessibilityLabel={name} style={{ gap: spacing.sm, marginTop: top }}>
      {rows.map((row) => (
        <View key={row[0]?.key} style={styles.columns}>
          {row.map(({ key, text, ...chip }, index) => (
            <View key={key} style={{ flex: across === 3 ? [109, 108, 109][index] : 1 }}>
              <Chip {...chip} tight>
                {text}
              </Chip>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Only the square. The row or line around it is the checkbox. */
export function CheckSquare({
  checked,
  style,
}: {
  checked: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const large = useLargeText();
  const side = useGrown()(24);
  return (
    <View
      style={[
        styles.square,
        { width: side, height: side, borderRadius: large ? 10 : radius.check },
        checked
          ? { backgroundColor: c.accent, borderWidth: 0 }
          : { borderColor: c.outline, borderWidth: 2 },
        style,
      ]}
    >
      {checked ? <Icon name="check" /> : null}
    </View>
  );
}

/** A line to agree to, with something to press at its right. */
export function CheckLine({
  checked,
  onChange,
  small,
  action,
  lined,
  children,
}: {
  checked: boolean;
  onChange(checked: boolean): void;
  small?: string;
  action?: ReactNode;
  /** A line below: this one answers for all that follow. */
  lined?: boolean;
  children: string;
}) {
  const c = useColors();
  const large = useLargeText();
  return (
    <View
      style={[styles.checkLine, lined ? { borderBottomWidth: 1, borderColor: c.border } : null]}
    >
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        aria-checked={checked}
        accessibilityLabel={[children, small?.replace('\n', ' ')].filter(Boolean).join(', ')}
        onPress={() => onChange(!checked)}
        style={[styles.checkPress, lined ? { minHeight: 47, paddingBottom: 11 } : null]}
      >
        <CheckSquare checked={checked} style={large ? { marginTop: 6 } : null} />
        <View style={styles.grow}>
          <Text>{children}</Text>
          {small ? <Text small>{small}</Text> : null}
        </View>
      </Pressable>
      {action ? <View style={large ? { marginTop: spacingFine.snug } : null}>{action}</View> : null}
    </View>
  );
}

/** The circle that says a thing is done today. Pressing it again takes that back. */
export function TickCircle({
  item,
  done,
  onToggle,
}: {
  item: string;
  done: boolean;
  onToggle(): void;
}) {
  const c = useColors();
  const still = useReducedMotion();
  const side = useGrown()(28);
  const [opacity] = useState(() => new Animated.Value(1));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={START_COPY.today.tickName(item, done)}
      accessibilityState={{ selected: done }}
      aria-pressed={done}
      onPress={() => {
        if (!still) {
          opacity.setValue(0.3);
          Animated.timing(opacity, {
            toValue: 1,
            duration: 280,
            easing: Easing.out(Easing.ease),
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        }
        onToggle();
      }}
      style={styles.tick}
    >
      <Animated.View
        style={[
          styles.middle,
          { width: side, height: side, borderRadius: side / 2, opacity },
          done ? { backgroundColor: c.accent } : { borderWidth: 1.5, borderColor: c.outline },
        ]}
      >
        <Icon name="check" color={done ? 'onAccent' : 'bullet'} />
      </Animated.View>
    </Pressable>
  );
}

/** done: filled. open: a day or a time still to come, or passed. today: due now. off: no circle. */
export type MarkState = 'done' | 'open' | 'today' | 'off';
/** The week of one item, read out as one sentence. */
export function WeekMarks({ marks, name }: { marks: readonly WeekMark[]; name: string }) {
  const c = useColors();
  const large = useLargeText();
  const side = large ? 56 : 32;
  const looks = {
    done: { backgroundColor: c.accent },
    open: { borderWidth: 1, borderColor: c.bullet },
    today: { borderWidth: 2, borderColor: c.text },
    off: null,
  };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={name}
      style={[styles.marks, large ? styles.wrap : null]}
    >
      {marks.map(({ text, state }) => (
        <View
          key={text}
          style={[
            styles.middle,
            // A narrow phone makes them smaller: a week is one line. Large text needs two.
            large ? { width: side } : { flexBasis: side, flexShrink: 1, maxWidth: side },
            { aspectRatio: 1, borderRadius: side / 2 },
            looks[state],
          ]}
        >
          <CircleText
            most={26}
            tone={state === 'done' ? 'onAccent' : state === 'today' ? 'text' : 'small'}
            weight={state === 'done' ? 'medium' : state === 'today' ? 'bold' : 'regular'}
          >
            {text}
          </CircleText>
        </View>
      ))}
    </View>
  );
}

/** Seven circles of 44 with 34 between them, and 24 at both sides of a sheet. */
const SEVEN = 342;
const SHEET_SIDES = 48;

/**
 * Weekdays (several) or a number of times (one), in 44px circles on one line.
 * On a narrow phone the circles are smaller and what is pressed stays 44 high.
 */
export function CircleButtons({
  options,
  isOn,
  onPress,
  unit,
  name,
}: {
  options: readonly { value: number; text: string; name?: string }[];
  isOn(value: number): boolean;
  onPress(value: number): void;
  /** Said after the last one. */
  unit?: string;
  name: string;
}) {
  const c = useColors();
  const narrow = useWindowDimensions().width - SHEET_SIDES < SEVEN;
  return (
    <View accessibilityLabel={name} style={[styles.circles, narrow ? { gap: 2 } : null]}>
      {options.map((option, index) => {
        const on = isOn(option.value);
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.name ?? option.text}
            accessibilityState={{ selected: on }}
            aria-pressed={on}
            onPress={() => onPress(option.value)}
            style={(state) => [
              styles.circlePress,
              narrow
                ? styles.circleNarrow
                : {
                    width: touchTargetSmall,
                    // 34 are left between seven circles: whole ones each.
                    marginLeft: index === 0 ? 0 : index === 1 || index === 6 ? 5 : 6,
                  },
              faded(state),
            ]}
          >
            <View
              style={[
                styles.circle,
                on ? { backgroundColor: c.accent } : { borderWidth: 1, borderColor: c.inputBorder },
              ]}
            >
              <CircleText most={21} tone={on ? 'onAccent' : 'text'}>
                {option.text}
              </CircleText>
            </View>
          </Pressable>
        );
      })}
      {unit ? (
        <Text accessible={false} importantForAccessibility="no" style={styles.unit}>
          {unit}
        </Text>
      ) : null}
    </View>
  );
}

/** Another company's account, with its logo in its own colours. */
export function ProviderButton({
  provider,
  children,
  disabled,
  onPress,
}: Press & { provider: SocialProvider; children: string }) {
  const { themeName } = useAccount();
  const look = PROVIDER_LOOKS[provider][themeName];
  const large = useLargeText();
  const grown = useGrown();
  const side = grown(32);
  const mark = grown(PROVIDER_MARK_SIZE);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={children}
      disabled={disabled}
      onPress={onPress}
      style={(state) => [
        styles.provider,
        { backgroundColor: look.background, borderColor: look.border ?? look.background },
        faded(state),
      ]}
    >
      <View style={[styles.middle, { width: side, height: side }]}>
        <Image
          source={{ uri: PROVIDER_MARKS[provider] }}
          accessible={false}
          style={{ width: mark, height: mark }}
        />
      </View>
      <Text medium center style={[styles.grow, { color: look.text }]}>
        {children}
      </Text>
      {large ? null : <View style={{ width: side }} />}
    </Pressable>
  );
}

/** Stands 16 under the last `ProviderButton`, which has 8 of it. */
export function OrLine({ children }: { children: string }) {
  const c = useColors();
  const line = <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />;
  return (
    <View style={styles.or}>
      {line}
      <Text small>{children}</Text>
      {line}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  grow: { flex: 1, minWidth: 0 },
  middle: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  main: {
    minHeight: button.minHeight,
    paddingHorizontal: button.paddingHorizontal,
    paddingVertical: spacingFine.snug,
    borderRadius: button.radius,
    justifyContent: 'center',
  },
  textButton: { minHeight: touchTarget, padding: spacing.sm, justifyContent: 'center' },
  textStart: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  tap: {
    minWidth: touchTarget,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  tapWords: { paddingHorizontal: spacingFine.snug },
  picker: { flexDirection: 'row', gap: spacingFine.xs, alignSelf: 'flex-start' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  columns: { flexDirection: 'row', gap: spacing.sm },
  chip: {
    minHeight: touchTargetSmall,
    maxWidth: '100%',
    paddingVertical: 7,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderRadius: radius.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipTight: { flexGrow: 1, paddingHorizontal: 7 },
  square: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  checkLine: { flexDirection: 'row', alignItems: 'flex-start' },
  checkPress: {
    flex: 1,
    flexDirection: 'row',
    gap: spacingFine.snug,
    minHeight: touchTarget,
    paddingVertical: spacingFine.snug,
  },
  tick: {
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  marks: { flexDirection: 'row', gap: spacingFine.xs },
  wrap: { flexWrap: 'wrap' },
  circles: { flexDirection: 'row', marginTop: spacingFine.snug },
  circlePress: { minHeight: touchTargetSmall, alignItems: 'center', justifyContent: 'center' },
  circleNarrow: { flex: 1, minWidth: 0, maxWidth: touchTargetSmall + 6 },
  circle: {
    width: '100%',
    maxWidth: touchTargetSmall,
    aspectRatio: 1,
    borderRadius: touchTargetSmall / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unit: { marginLeft: spacing.sm, alignSelf: 'center' },
  provider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 0,
    minHeight: button.minHeight,
    marginBottom: spacing.sm,
    paddingVertical: 7,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderRadius: PROVIDER_RADIUS,
  },
  or: { flexDirection: 'row', alignItems: 'center', gap: spacingFine.snug, marginTop: spacing.sm },
});
