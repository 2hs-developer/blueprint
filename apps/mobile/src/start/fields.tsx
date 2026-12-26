import { START_COPY, radius, spacing, spacingFine, touchTarget } from '@blueprint/client';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from '../account';
import { Input } from '../ui';
import { Icon } from './icon';
import { Sheet } from './sheet';
import { Row } from './row';
import { ErrorText, MAX_SCALE, Text, useLargeText, type Spaced } from './text';

type InputProps = Omit<
  ComponentProps<typeof Input>,
  'onChange' | 'onChangeText' | 'invalid' | 'onSheet' | 'style'
>;

interface Shared extends InputProps {
  value: string;
  onChange(value: string): void;
  error?: string | null;
  hint?: string;
}

/** The bare field: blue with the focus, red with an error. */
function Bare({
  onChange,
  error,
  hint,
  height = 56,
  end,
  onFocus,
  onBlur,
  ...rest
}: Shared & { height?: number; end?: boolean }) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  // The thicker line grows inwards, so the text stays where it is.
  const line = focused ? 2 : 1;
  return (
    <Input
      maxFontSizeMultiplier={MAX_SCALE}
      placeholderTextColor={c.placeholder}
      accessibilityHint={error ?? hint}
      aria-invalid={!!error}
      {...rest}
      onChangeText={onChange}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[
        styles.field,
        {
          minHeight: height,
          padding: 16 - line,
          paddingVertical: 16 - line,
          paddingHorizontal: 16 - line,
          borderWidth: line,
          borderColor: focused ? c.accent : error ? c.danger : c.outline,
        },
        end ? { paddingRight: 80 } : null,
      ]}
    />
  );
}

/** Under a field: what went wrong, or else what helps. */
function Below({ error, hint }: { error?: string | null; hint?: string }) {
  if (error) return <ErrorText>{error}</ErrorText>;
  return hint ? (
    <Text small top={spacing.sm}>
      {hint}
    </Text>
  ) : null;
}

type LineProps = Shared & { label: string };

function LineField({ label, end, ...rest }: LineProps & { end?: ReactNode }) {
  return (
    <View style={{ marginTop: spacing.lg }}>
      <Text small>{label}</Text>
      <View style={{ marginTop: spacing.sm, justifyContent: 'center' }}>
        <Bare accessibilityLabel={label} {...rest} end={!!end} />
        {end}
      </View>
      <Below error={rest.error} hint={rest.hint} />
    </View>
  );
}

export const TextField = (props: LineProps) => <LineField {...props} />;

export function PasswordField(props: LineProps) {
  const [shown, setShown] = useState(false);
  const { show, hide } = START_COPY.mailJoin;
  return (
    <LineField
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
      secureTextEntry={!shown}
      end={
        <Pressable accessibilityRole="button" onPress={() => setShown(!shown)} style={styles.show}>
          <Text tone="muted">{shown ? hide : show}</Text>
        </Pressable>
      }
    />
  );
}

/** Grows with its text and never scrolls inside. */
export function MultilineField({
  name,
  count,
  minHeight = 82,
  onEnter,
  onChange,
  top,
  ...rest
}: Shared &
  Spaced & {
    /** What a screen reader calls it; there is no label to see. */
    name: string;
    /** How much is used, at the right under the field ("164 / 200"). */
    count?: string | null;
    /** 82 is two lines, 56 one. */
    minHeight?: number;
    /** One paragraph: Enter does this instead of starting a new line. */
    onEnter?: () => void;
  }) {
  return (
    <View style={{ marginTop: top }}>
      <Bare
        accessibilityLabel={name}
        multiline
        scrollEnabled={false}
        {...rest}
        {...(onEnter
          ? {
              submitBehavior: 'submit' as const,
              blurOnSubmit: true,
              returnKeyType: 'done' as const,
              onSubmitEditing: onEnter,
            }
          : {})}
        onChange={(text) => onChange(onEnter ? text.replace(/\s*[\r\n]+\s*/g, ' ') : text)}
        height={minHeight}
      />
      {count ? (
        <Text small top={spacingFine.xs} style={styles.count}>
          {count}
        </Text>
      ) : null}
      <Below error={rest.error} hint={rest.hint} />
    </View>
  );
}

const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

/** Month and day. Each opens a list; the year follows from the plan. */
export function DateSelects({
  month,
  day,
  daysInMonth,
  onChange,
  top,
}: Spaced & {
  month: number;
  day: number;
  daysInMonth: number;
  /** The day may not exist in the new month: the owner decides what then. */
  onChange(month: number, day: number): void;
}) {
  const large = useLargeText();
  const { edit } = START_COPY;
  return (
    <View style={[styles.dates, large ? styles.stacked : null, { marginTop: top }]}>
      <Select
        name={edit.month}
        value={month}
        options={range(12)}
        text={edit.monthOption}
        onChange={(value) => onChange(value, day)}
      />
      <Select
        name={edit.day}
        value={day}
        options={range(daysInMonth)}
        text={edit.dayOption}
        onChange={(value) => onChange(month, value)}
      />
    </View>
  );
}

function Select({
  name,
  value,
  options,
  text,
  onChange,
}: {
  name: string;
  value: number;
  options: readonly number[];
  text(value: number): string;
  onChange(value: number): void;
}) {
  const c = useColors();
  const large = useLargeText();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        accessibilityRole="combobox"
        accessibilityLabel={name}
        accessibilityValue={{ text: text(value) }}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(true)}
        style={[
          styles.select,
          large ? null : styles.half,
          { backgroundColor: c.surface, borderColor: c.outline },
        ]}
      >
        <Text style={styles.half}>{text(value)}</Text>
        <Icon name="down" />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={name}>
        {options.map((option, index) => (
          <Row
            key={option}
            first={index === 0}
            inSheet
            size="tight"
            chosen={option === value}
            onPress={() => {
              onChange(option);
              setOpen(false);
            }}
          >
            {text(option)}
          </Row>
        ))}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  field: { lineHeight: 24 },
  show: {
    position: 'absolute',
    right: spacingFine.xs,
    minHeight: touchTarget,
    paddingHorizontal: 15,
    justifyContent: 'center',
  },
  count: { textAlign: 'right' },
  dates: { flexDirection: 'row', gap: spacing.sm },
  stacked: { flexDirection: 'column' },
  half: { flex: 1, minWidth: 0 },
  select: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 15,
    borderWidth: 1,
    borderRadius: radius.md,
  },
});
