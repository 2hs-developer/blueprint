import {
  COPY,
  isOnKnob,
  isSliderDrag,
  parseProgressEntry,
  progressAtRatio,
  spacing,
  stepProgress,
} from '@blueprint/client';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { PanResponder, Pressable, StyleSheet, View, type TextInput } from 'react-native';
import { useColors } from './account';
import { useBack } from './lib/use-back';
import { AppButton, FieldError, Input, ProgressBar, T, layout } from './ui';

/** The knob is 24px wide and stays inside the bar, so its centre starts at 12px. */
const KNOB_INSET = 12;
/** Steps of a screen reader are saved once they rest, not one save per step. */
const STEP_SAVE_DELAY = 500;

/** The bar without the knob: progress that is calculated, not set by hand. */
export function ProgressReadOnly({ value, help }: { value: number; help: string }) {
  return (
    <View>
      <View style={styles.head}>
        <T>{COPY.goal.progress}</T>
        <T tone="accent" medium>
          {value}%
        </T>
      </View>
      <ProgressBar value={value} label={COPY.goal.progress} />
      <T size="caption" tone="muted" style={{ marginTop: spacing.sm }}>
        {help}
      </T>
    </View>
  );
}

/**
 * Progress of one goal (S-04, 1-B). Drag the knob or tap the bar: steps of 10.
 * Tap the knob without dragging, or the number, to type an exact value.
 */
export function ProgressSlider({
  value,
  onCommit,
  onEntryChange,
}: {
  value: number;
  /**
   * A new value to save; `value` must follow at once. Not called while the
   * knob is still moving.
   */
  onCommit(value: number): void;
  /** Typing has started or ended; the sheet hides everything else meanwhile. */
  onEntryChange(open: boolean): void;
}) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [moving, setMoving] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [entry, setEntry] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const shown = moving ?? value;

  // --- Screen reader: show at once, save when the steps rest or the sheet closes.
  const stepped = useRef<{ value: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });
  function saveStepped() {
    const waiting = stepped.current;
    if (!waiting) return;
    clearTimeout(waiting.timer);
    stepped.current = null;
    setMoving(null);
    commit.current(waiting.value);
  }
  const saveOnClose = useRef(saveStepped);
  useEffect(() => {
    const save = saveOnClose.current;
    return () => save();
  }, []);
  function step(direction: 1 | -1) {
    if (stepped.current) clearTimeout(stepped.current.timer);
    stepped.current = null;
    const next = stepProgress(shown, direction);
    setMoving(next === value ? null : next);
    if (next !== value) {
      stepped.current = { value: next, timer: setTimeout(saveStepped, STEP_SAVE_DELAY) };
    }
  }

  function finish(next: number) {
    setMoving(null);
    if (next !== value) onCommit(next);
  }

  function openEntry() {
    saveStepped();
    setMoving(null);
    setEntry(String(shown));
    setError(null);
    onEntryChange(true);
  }

  function closeEntry() {
    setEntry(null);
    setError(null);
    onEntryChange(false);
  }
  // The back button leaves the entry, not the whole sheet.
  useBack(entry !== null, closeEntry);

  // --- Touch. The handlers are made once and always see the newest values.
  const length = Math.max(1, width - KNOB_INSET * 2);
  const knobX = KNOB_INSET + (shown / 100) * length;
  const press = useRef({ x: 0, grab: 0, onKnob: false, dragging: false });
  const progressAt = (x: number) => progressAtRatio((x - press.current.grab - KNOB_INSET) / length);
  const live = { knobX, progressAt, finish, openEntry, saveStepped };
  const now = useRef(live);
  useEffect(() => {
    now.current = live;
  });
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (event) => {
        now.current.saveStepped();
        const x = event.nativeEvent.locationX;
        const onKnob = isOnKnob(x, now.current.knobX);
        press.current = {
          x,
          onKnob,
          // Where on the knob it was grabbed, so it does not jump to the finger.
          grab: onKnob ? x - now.current.knobX : 0,
          dragging: false,
        };
      },
      onPanResponderMove: (_, { dx, dy }) => {
        const at = press.current;
        if (!at.dragging) {
          if (!isSliderDrag(dx, dy)) return;
          at.dragging = true;
          setDragging(true);
        }
        setMoving(now.current.progressAt(at.x + dx));
      },
      onPanResponderRelease: (event, { dx }) => {
        // A browser sends a click after the touch; by then the sheet is shorter
        // and it would land beside it, on the background that closes the sheet.
        event.preventDefault();
        const at = press.current;
        setDragging(false);
        if (at.dragging) now.current.finish(now.current.progressAt(at.x + dx));
        else if (at.onKnob) now.current.openEntry();
        else now.current.finish(now.current.progressAt(at.x));
      },
      // Once it moves sideways the finger belongs to the bar; before that the
      // sheet may take it to scroll, and then nothing was chosen.
      onPanResponderTerminationRequest: () => !press.current.dragging,
      onPanResponderTerminate: () => {
        setDragging(false);
        setMoving(null);
      },
    }),
  );

  if (entry !== null) {
    const submit = () => {
      const result = parseProgressEntry(entry);
      if (!result.ok) {
        setError(result.error);
        field.current?.focus();
        return;
      }
      finish(result.value);
      closeEntry();
    };
    return (
      <View style={layout.gapLg}>
        <View style={layout.gapSm}>
          <View style={styles.head}>
            <T>{COPY.goal.progress}</T>
            <View style={styles.entry}>
              <Input
                ref={field}
                onSheet
                autoFocus
                selectTextOnFocus
                accessibilityLabel={COPY.goal.entryLabel}
                inputMode="numeric"
                returnKeyType="done"
                submitBehavior="submit"
                autoComplete="off"
                maxLength={4}
                value={entry}
                invalid={!!error}
                onChangeText={(text) => {
                  setEntry(text);
                  setError(null);
                }}
                onSubmitEditing={submit}
                style={styles.entryInput}
              />
              <T>%</T>
            </View>
          </View>
          {error ? <FieldError right>{error}</FieldError> : null}
        </View>
        <AppButton label={COPY.goal.entryDone} onPress={submit} />
      </View>
    );
  }

  return (
    <View>
      <View style={styles.head}>
        <T>{COPY.goal.progress}</T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={COPY.goal.typeProgress(shown)}
          onPress={openEntry}
          style={({ pressed }) => [styles.value, pressed ? { opacity: 0.6 } : null]}
        >
          <T tone="accent" medium>
            {shown}%
          </T>
        </Pressable>
      </View>
      <View
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={COPY.goal.progress}
        accessibilityValue={{ min: 0, max: 100, now: shown, text: `${shown}%` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={({ nativeEvent: { actionName } }) => {
          if (actionName === 'increment') step(1);
          else if (actionName === 'decrement') step(-1);
          else openEntry();
        }}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        style={styles.slider}
      >
        <View pointerEvents="none" style={[styles.track, { backgroundColor: c.surfaceAlt }]}>
          <View style={[styles.fill, { width: knobX, backgroundColor: c.accent }]} />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.knob,
            {
              left: knobX - KNOB_INSET,
              borderColor: c.accent,
              backgroundColor: dragging ? c.accent : c.surface,
            },
          ]}
        />
      </View>
      <View
        style={styles.scale}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        {(['left', 'center', 'right'] as const).map((textAlign, index) => (
          <T key={textAlign} size="caption" tone="muted" style={{ flex: 1, textAlign }}>
            {index * 50}
          </T>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 48,
  },
  value: { minWidth: 64, minHeight: 48, alignItems: 'flex-end', justifyContent: 'center' },
  slider: { height: 48 },
  track: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 20,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  fill: { height: 8 },
  knob: {
    position: 'absolute',
    top: 12,
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: 12,
    boxShadow: '0px 2px 8px rgba(15, 17, 21, 0.16)',
  },
  scale: { flexDirection: 'row' },
  entry: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  entryInput: { width: 96, textAlign: 'right' },
});
