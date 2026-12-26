import {
  COPY,
  POSITION_NAMES,
  boardSummary,
  checkLabel,
  radius,
  spacing,
  type BoardArea,
  type BoardProjection,
  type BoardSquare,
} from '@blueprint/client';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from './account';
import type { ViewProps } from './boards';
import { CheckIcon, PlusIcon, RightIcon } from './icons';
import { Card, Lead, T, layout } from './ui';

/** The colour the user gave a goal, as a small dot; nothing without one. */
export function ColorDot({ color }: { color: string | null | undefined }) {
  return color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null;
}

/** The round check at the left of a goal: one tap completes or takes back. */
export function CheckButton({
  title,
  done,
  onToggle,
  inset,
}: {
  title: string;
  done: boolean;
  onToggle(done: boolean): void;
  /** Space to the left of the ring; all of it can be pressed. */
  inset: number;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={checkLabel(title, done)}
      accessibilityState={{ selected: done }}
      onPress={() => onToggle(!done)}
      style={({ pressed }) => [
        styles.check,
        { paddingLeft: inset },
        pressed ? { opacity: 0.6 } : null,
      ]}
    >
      <View
        style={[
          styles.ring,
          done ? { borderColor: c.accent, backgroundColor: c.accent } : { borderColor: c.outline },
        ]}
      >
        {done ? <CheckIcon small thick color={c.onAccent} /> : null}
      </View>
    </Pressable>
  );
}

/** The one card under a whole board, the same in every format. */
export function SummaryCard({ projection }: { projection: BoardProjection }) {
  const actions = projection.areas.flatMap((area) => area.actions).filter((cell) => cell.goal);
  const finished = actions.filter((cell) => cell.status === 'done').length;
  const summary = boardSummary(finished, actions.length);
  return (
    <Card>
      <T>{summary.title}</T>
      <T size="caption" tone="muted">
        {summary.help}
      </T>
    </Card>
  );
}

/** A dashed-off place: press it to write a goal, or an area, there. */
export function AddCard({ label, onPress }: { label: string; onPress(): void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        styles.add,
        { backgroundColor: pressed ? c.accentSoft : c.surface },
      ]}
    >
      <PlusIcon color={c.textMuted} />
      <T tone="muted" style={layout.grow}>
        {label}
      </T>
    </Pressable>
  );
}

/** One goal to do: check it, or open it. The title is always in full. */
export function ActionCard({
  item,
  habits,
  pending,
  onToggle,
  onGoal,
}: { item: Pick<BoardSquare, 'goal' | 'progress_pct' | 'status'> } & Pick<
  ViewProps,
  'habits' | 'pending' | 'onToggle' | 'onGoal'
>) {
  const c = useColors();
  const { goal, progress_pct: pct } = item;
  if (!goal) return null;
  const habit = habits.get(goal.id);
  const saved = habit ? habit.checked : item.status === 'done';
  const done = pending.get(goal.id) ?? saved;
  const showPct = pct > 0 && (habit || !done);
  return (
    <View style={[styles.card, { backgroundColor: c.surface }]}>
      <CheckButton
        title={goal.title}
        done={done}
        inset={spacing.md}
        onToggle={(next) => onToggle(goal, next)}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          showPct ? `${COPY.row.open(goal.title)}, ${pct}%` : COPY.row.open(goal.title)
        }
        onPress={() => onGoal(goal)}
        style={({ pressed }) => [styles.cardMain, pressed ? { opacity: 0.6 } : null]}
      >
        <ColorDot color={goal.color} />
        <T tone={done ? 'muted' : 'text'} style={layout.grow}>
          {goal.title}
        </T>
        {showPct ? (
          <T size="caption" tone="muted">
            {pct}%
          </T>
        ) : null}
        <RightIcon small color={c.textMuted} />
      </Pressable>
    </View>
  );
}

export const Cards = ({ children }: { children: ReactNode }) => (
  <View style={layout.gapSm}>{children}</View>
);

/** One area with its eight places. Every format leads here. */
export function AreaScreen({
  area,
  ...props
}: { area: BoardArea } & Omit<ViewProps, 'layout' | 'board'>) {
  const c = useColors();
  return (
    <>
      <Lead
        title={
          <T size="title" accessibilityRole="header">
            {area.sub.goal?.title}
            <T tone="muted">{`  ${area.achievement_pct}%`}</T>
          </T>
        }
        right={
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={COPY.board.position(POSITION_NAMES[area.position_index]!)}
            style={styles.map}
          >
            {Array.from({ length: 9 }, (_, index) => (
              <View
                key={index}
                style={[
                  styles.mapSquare,
                  index === area.position_index
                    ? { backgroundColor: c.text }
                    : { backgroundColor: c.outline, opacity: 0.5 },
                ]}
              />
            ))}
          </View>
        }
      />
      <Cards>
        {area.actions.map((square) =>
          square.goal ? (
            <ActionCard key={square.position_index} item={square} {...props} />
          ) : (
            <AddCard
              key={square.position_index}
              label={COPY.board.addGoal}
              onPress={() => props.onEmpty(square)}
            />
          ),
        )}
      </Cards>
    </>
  );
}

/** The first free place under an area (or for a new area), if there is one. */
export function freeSquare(board: BoardProjection, areaPosition?: number): BoardSquare | undefined {
  if (areaPosition === undefined) return board.areas.find((area) => !area.sub.goal)?.sub;
  return board.areas
    .find((area) => area.position_index === areaPosition)
    ?.actions.find((square) => !square.goal);
}

/** Nine squares in three rows; a row is as high as its highest square. */
export function NineSquares({ square }: { square(index: number): ReactNode }) {
  return (
    <View style={layout.gapSm}>
      {[0, 3, 6].map((start) => (
        <View key={start} style={styles.tileRow}>
          {[start, start + 1, start + 2].map((index) => (
            <View key={index} style={styles.tileCell}>
              {square(index)}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** One of the nine squares; with `onPress` it is a button. */
export function Tile({
  children,
  label,
  core,
  onPress,
}: {
  children?: ReactNode;
  label?: string;
  core?: boolean;
  onPress?: () => void;
}) {
  const c = useColors();
  const background = core ? c.accentSoft : c.surface;
  if (!onPress) {
    return <View style={[styles.tile, { backgroundColor: background }]}>{children}</View>;
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: background },
        pressed ? { opacity: 0.6 } : null,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
  check: { justifyContent: 'center', paddingRight: spacing.md },
  ring: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    flexDirection: 'row',
    minHeight: 64,
    borderRadius: radius.md,
    boxShadow: '0px 1px 3px rgba(15, 17, 21, 0.08)',
  },
  add: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  cardMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingRight: spacing.md,
  },
  map: { width: 40, flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  mapSquare: { width: 8, height: 8, borderRadius: 2 },
  tileRow: { flexDirection: 'row', gap: spacing.sm },
  tileCell: { flex: 1, minWidth: 0 },
  tile: {
    flexGrow: 1,
    minHeight: 104,
    padding: spacing.sm,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
