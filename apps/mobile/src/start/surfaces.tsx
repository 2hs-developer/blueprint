import {
  START_COPY,
  radius,
  spacing,
  spacingFine,
  touchTargetSmall,
  type WeekMark,
} from '@blueprint/client';
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useColors } from '../account';
import { useReducedMotion } from '../ui';
import { TickCircle, WeekMarks, type Press } from './controls';
import { Icon } from './icon';
import { RowLine } from './row';
import { ColorDot, Text, joinLines, useGrown, useLargeText, type Spaced } from './text';

export function Card({ top, children }: Spaced & { children: ReactNode }) {
  const c = useColors();
  return (
    <View style={[styles.card, { marginTop: top, backgroundColor: c.surface }]}>{children}</View>
  );
}

/** What the person wrote, shown in full. */
export function WrittenBox({ children, top = spacingFine.roomy }: { children: string } & Spaced) {
  const c = useColors();
  return (
    <View style={[styles.written, { marginTop: top, backgroundColor: c.surfaceAlt }]}>
      <Text>{children}</Text>
    </View>
  );
}

/** What the plan is for, in one sentence that can be changed. */
export function WishLine({
  children,
  pencil = true,
  color,
  name,
  onPress,
}: Press & { children: string; pencil?: boolean; color?: string | null }) {
  const large = useLargeText();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name ? `${children}, ${name}` : children}
      onPress={onPress}
      style={({ pressed }) => [styles.wish, pressed ? styles.pressed : null]}
    >
      {color ? (
        <View style={{ marginTop: large ? 15 : 7 }}>
          <ColorDot color={color} />
        </View>
      ) : null}
      <Text tone="small" style={styles.shrink}>
        {children}
      </Text>
      {pencil ? <Icon name="pencil" style={{ marginTop: large ? 9 : 2 }} /> : null}
    </Pressable>
  );
}

/** A quiet question with what to do about it in blue; all of it is pressed. */
export function AskLine({
  children,
  action,
  onPress,
}: Press & { children: string; action: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${children} ${action}`}
      onPress={onPress}
      style={({ pressed }) => [styles.ask, pressed ? styles.pressed : null]}
    >
      <Text tone="small">{children}</Text>
      <Text tone="accent">{action}</Text>
    </Pressable>
  );
}

/** `name` left out: the percent is written beside it, so the bar is not read. */
export function ProgressBar({ value, name, top }: Spaced & { value: number; name?: string }) {
  const c = useColors();
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <View
      {...(name
        ? {
            accessible: true,
            accessibilityRole: 'progressbar',
            accessibilityLabel: name,
            accessibilityValue: { min: 0, max: 100, now: percent },
          }
        : { accessible: false, importantForAccessibility: 'no-hide-descendants' })}
      style={[styles.bar, { marginTop: top, backgroundColor: c.border }]}
    >
      <View style={[styles.bar, { width: `${percent}%`, backgroundColor: c.accent }]} />
    </View>
  );
}

/** One thing being done: `percent`, or `done` with the words for that. */
export function ProgressItem({
  area,
  title,
  times,
  percent,
  done,
  color,
  name,
  first,
}: {
  area: string;
  title: string;
  times?: string | null;
  percent?: number;
  done?: string;
  color?: string | null;
  /** For a screen reader, when the words on the screen are not all. */
  name?: string;
  /** No line over it. */
  first?: boolean;
}) {
  const large = useLargeText();
  return (
    <View
      accessible
      accessibilityLabel={name}
      style={[styles.progressItem, first ? null : styles.belowLine]}
    >
      {first ? null : <RowLine start={0} end={0} />}
      <Text small>{area}</Text>
      <View style={[styles.progressLine, large ? styles.wrap : null]}>
        <View style={[styles.progressName, large ? styles.whole : styles.grow]}>
          <ColorDot color={color} />
          <Text style={styles.shrink}>{title}</Text>
        </View>
        <View style={styles.progressEnd}>
          {times ? <Text small>{times}</Text> : null}
          <Text medium tone={percent === 0 ? 'small' : 'accent'}>
            {done ?? START_COPY.common.percent(percent ?? 0)}
          </Text>
        </View>
      </View>
      {percent === undefined ? null : <ProgressBar value={percent} top={10} />}
    </View>
  );
}

export interface NineCell {
  title: string;
  /** Under the name: how many items, or how far. */
  value?: string;
  /** Nothing done yet: the value is grey. */
  zero?: boolean;
  color?: string | null;
  /** What a screen reader says for the box. */
  name?: string;
  onPress?: () => void;
}

type Look = 'plan' | 'start' | 'making' | 'example';
const BOX = {
  plan: { minHeight: 88, padding: spacing.sm },
  start: { minHeight: 72, padding: spacingFine.xs },
  making: { minHeight: 72, padding: spacingFine.xs },
  example: { minHeight: 44, padding: spacingFine.xs },
};

/**
 * Eight areas around the whole. A missing cell stays an empty box. When large
 * text leaves no room (`fitsNineBoxes`), show a list instead.
 */
export function NineBoxes({
  cells,
  centre,
  look = 'plan',
}: {
  cells: readonly (NineCell | null)[];
  centre?: NineCell | null;
  /** plan: 88dp boxes. start: 72. making: 72, empty ones wait. example: small, for reading. */
  look?: Look;
}) {
  const large = useLargeText();
  const [heights, setHeights] = useState<Record<number, number>>({});
  const nine = Array.from({ length: 9 }, (_, index) =>
    index === 4 ? (centre ?? null) : (cells[index < 4 ? index : index - 1] ?? null),
  );
  const { minHeight, padding } = BOX[look];
  // One that needs more room makes all of them higher.
  const height = Math.max(
    minHeight,
    ...nine.map((cell, index) => (cell ? Math.ceil(heights[index] ?? 0) + padding * 2 : 0)),
  );
  const gap = large ? spacingFine.xs : spacing.sm;
  return (
    <View style={{ gap, marginVertical: look === 'example' ? spacingFine.snug : 0 }}>
      {[0, 3, 6].map((start) => (
        <View key={start} style={{ flexDirection: 'row', gap }}>
          {[0, 1, 2].map((column) => {
            const index = start + column;
            return (
              <View
                key={column}
                style={{ flex: look !== 'example' && column === 1 ? 108 : 109, height }}
              >
                <Box
                  cell={nine[index] ?? null}
                  look={look}
                  middle={index === 4}
                  onHeight={(found) =>
                    setHeights((old) => (old[index] === found ? old : { ...old, [index]: found }))
                  }
                />
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

function Box({
  cell,
  look,
  middle,
  onHeight,
}: {
  cell: NineCell | null;
  look: Look;
  middle: boolean;
  onHeight(height: number): void;
}) {
  const c = useColors();
  const large = useLargeText();
  const small = look === 'example';
  const waiting = look === 'making' && !cell && !middle;
  const opacity = useBoxMotion(look === 'making' && !middle, waiting);
  const back = middle
    ? small
      ? c.exampleTileCenter
      : c.accentSoft
    : small
      ? c.exampleTile
      : waiting
        ? c.border
        : c.surface;
  const box = [
    styles.box,
    {
      backgroundColor: back,
      borderRadius: large ? 12 : small ? radius.sm : radius.md,
      paddingHorizontal: large ? 2 : small ? spacingFine.xs : spacing.sm,
    },
  ];
  const content = cell ? (
    <View style={styles.boxText} onLayout={(event) => onHeight(event.nativeEvent.layout.height)}>
      {cell.color ? (
        <View style={styles.boxDot}>
          <ColorDot color={cell.color} />
        </View>
      ) : null}
      <Text
        center
        small={small}
        tone="text"
        maxFontSizeMultiplier={1.75}
        style={small ? styles.exampleText : null}
      >
        {cell.title}
      </Text>
      {cell.value ? (
        <Text
          center
          medium={!cell.zero}
          tone={cell.zero ? 'small' : 'accent'}
          maxFontSizeMultiplier={1.75}
        >
          {cell.value}
        </Text>
      ) : null}
    </View>
  ) : null;
  if (cell?.onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={cell.name}
        onPress={cell.onPress}
        style={({ pressed }) => [...box, pressed ? { backgroundColor: c.surfaceAlt } : null]}
      >
        {content}
      </Pressable>
    );
  }
  return <Animated.View style={[...box, { opacity }]}>{content}</Animated.View>;
}

/** Empty boxes breathe while the plan is made; a filled one appears. */
function useBoxMotion(active: boolean, waiting: boolean) {
  const still = useReducedMotion();
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (!active || still) return;
    const to = (toValue: number, duration: number, easing: (value: number) => number) =>
      Animated.timing(opacity, {
        toValue,
        duration,
        easing,
        useNativeDriver: Platform.OS !== 'web',
      });
    const soft = Easing.inOut(Easing.ease);
    if (!waiting) opacity.setValue(0);
    const motion = waiting
      ? Animated.loop(Animated.sequence([to(0.55, 800, soft), to(1, 800, soft)]))
      : to(1, 300, Easing.out(Easing.ease));
    motion.start();
    return () => {
      motion.stop();
      opacity.setValue(1);
    };
  }, [active, waiting, still, opacity]);
  return opacity;
}

/** Someone's finished plan, small. Nothing in it can be pressed. */
export function ExampleBox({
  tag,
  title,
  areas,
  centre,
  listTitle,
  items,
  top,
}: Spaced & {
  tag: string;
  title: string;
  areas: readonly string[];
  centre: string;
  listTitle: string;
  items: readonly string[];
}) {
  const c = useColors();
  return (
    <View style={[styles.example, { marginTop: top, backgroundColor: c.surfaceAlt }]}>
      <View style={styles.exampleTitle}>
        <View style={[styles.tag, { backgroundColor: c.text }]}>
          <Text small style={{ color: c.canvas }}>
            {tag}
          </Text>
        </View>
        <Text style={styles.shrink}>{title}</Text>
      </View>
      <NineBoxes
        look="example"
        cells={areas.map((area) => ({ title: area }))}
        centre={{ title: centre }}
      />
      <Text small>{listTitle}</Text>
      <View style={{ marginTop: spacingFine.xs }}>
        {items.map((item) => (
          <View key={item} style={styles.exampleItem}>
            <View style={[styles.dot, { backgroundColor: c.bullet }]} />
            <Text style={styles.shrink}>{item}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** One thing to do today: the circle, its name and rule, and its week. */
export function TodayItem({
  title,
  small,
  done,
  onToggle,
  onOpen,
  week,
  first,
}: {
  title: string;
  /** The rule, and a line more when there is one. */
  small: readonly string[];
  done: boolean;
  onToggle(): void;
  onOpen(): void;
  /** Left out for something done once. */
  week?: { marks: readonly WeekMark[]; name: string };
  /** No line over it. */
  first?: boolean;
}) {
  const large = useLargeText();
  const rule = joinLines(small);
  return (
    <View style={styles.today}>
      {first ? null : <RowLine start={56} />}
      <View style={{ marginTop: large ? 0 : -spacingFine.snug }}>
        <TickCircle item={title} done={done} onToggle={onToggle} />
      </View>
      <View style={styles.todayText}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title}, ${rule.name}`}
          onPress={onOpen}
          style={({ pressed }) => [styles.todayOpen, pressed ? styles.pressed : null]}
        >
          <View style={styles.grow}>
            <Text>{title}</Text>
            <Text small>{rule.text}</Text>
          </View>
          <Icon name="next" style={large ? { marginTop: 9, marginRight: 3 } : styles.todayNext} />
        </Pressable>
        {week ? (
          <View style={{ marginTop: spacingFine.snug, marginRight: spacingFine.snug }}>
            <WeekMarks {...week} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * The one line under the date. `reserve` is the longest line that may come next:
 * its height is kept, so the cards below do not move.
 */
export function TalkLine({ children, reserve }: { children?: string; reserve?: string }) {
  return (
    <View style={styles.talk}>
      {reserve ? (
        <Text accessible={false} importantForAccessibility="no" aria-hidden style={styles.hidden}>
          {reserve}
        </Text>
      ) : null}
      <Text accessibilityLiveRegion="polite" style={reserve ? styles.over : null}>
        {children ?? ''}
      </Text>
    </View>
  );
}

/** The picture over a screen that tells one thing. */
export function RoundPicture({ icon }: { icon: 'mail' | 'finished' }) {
  const c = useColors();
  const side = useGrown()(72);
  return (
    <View
      style={[
        styles.picture,
        { width: side, height: side, borderRadius: side / 2, backgroundColor: c.accentSoft },
      ]}
    >
      <Icon name={icon} />
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  grow: { flex: 1, minWidth: 0 },
  whole: { maxWidth: '100%' },
  shrink: { flexShrink: 1, minWidth: 0 },
  wrap: { flexWrap: 'wrap' },
  card: { borderRadius: radius.md, overflow: 'hidden' },
  written: {
    paddingVertical: spacingFine.snug,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  // 44 to press, 24 of space on the screen.
  wish: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacingFine.xs,
    marginVertical: -10,
    paddingVertical: 10,
  },
  ask: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    alignItems: 'center',
    columnGap: spacing.sm,
    minHeight: touchTargetSmall,
  },
  bar: { height: 6, borderRadius: 3 },
  progressItem: { paddingTop: 14, paddingBottom: spacing.md, paddingHorizontal: spacing.md },
  belowLine: { paddingTop: 15 },
  progressLine: { flexDirection: 'row', columnGap: spacingFine.snug },
  progressName: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  progressEnd: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm, flexShrink: 0 },
  box: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  boxText: { maxWidth: '100%' },
  boxDot: { alignItems: 'center', marginBottom: spacingFine.xs },
  exampleText: { lineHeight: 18 },
  example: { padding: spacing.md, borderRadius: radius.lg },
  exampleTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tag: { paddingVertical: 2, paddingHorizontal: spacing.sm, borderRadius: radius.sm },
  exampleItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 26 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  today: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: spacing.md,
    paddingHorizontal: spacingFine.xs,
  },
  todayText: { flex: 1, minWidth: 0, paddingLeft: spacingFine.xs },
  todayOpen: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacingFine.xs,
    minHeight: touchTargetSmall,
  },
  todayNext: { marginTop: 2, marginRight: 6 },
  talk: { minHeight: 24, marginTop: spacingFine.xs, marginBottom: spacingFine.roomy },
  hidden: { opacity: 0 },
  over: { position: 'absolute', top: 0, left: 0, right: 0 },
  picture: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
  },
});
