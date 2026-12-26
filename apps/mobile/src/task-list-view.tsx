import { COPY, spacing } from '@blueprint/client';
import type { GoalLike, TaskListProjection } from '@blueprint/core';
import type { GoalNode } from '@blueprint/shared-types';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from './account';
import { ActionCard, AddCard, Cards, ColorDot, freeSquare } from './board-parts';
import type { ViewProps } from './boards';
import { RightIcon } from './icons';
import { Bullets, T } from './ui';

function Heading({
  title,
  pct,
  color,
  label,
  onPress,
}: {
  title: string;
  pct: number;
  color: string | null | undefined;
  label: string;
  onPress(): void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.heading, pressed ? { opacity: 0.6 } : null]}
    >
      <ColorDot color={color} />
      <T size="heading" style={{ flexShrink: 1 }}>
        {title}
      </T>
      <T tone="muted">{pct}%</T>
      <RightIcon small color={c.textMuted} />
    </Pressable>
  );
}

/** 할 일 목록 on a board: every goal is a card to check or open (3-A). */
export function TaskListView({
  layout,
  board,
  onFocus,
  onGoal,
  onEmpty,
  ...props
}: ViewProps<TaskListProjection<GoalNode>>) {
  const newArea = freeSquare(board);
  const core = board.core.goal;
  return (
    <View style={styles.list}>
      <Heading
        title={COPY.newPlan.previewCore}
        pct={board.achievement_pct}
        color={core?.color}
        label={COPY.board.openCore(board.achievement_pct)}
        onPress={() => (core ? onGoal(core) : onEmpty(board.core))}
      />
      {layout.areas.map((area) => {
        const free = freeSquare(board, area.position_index);
        return (
          <View key={area.goal.id}>
            <Heading
              title={area.goal.title}
              pct={area.progress_pct}
              color={area.goal.color}
              label={COPY.board.openArea(area.goal.title, area.progress_pct)}
              onPress={() => onFocus(area.position_index)}
            />
            <Cards>
              {area.actions.map((item) => (
                <ActionCard key={item.goal.id} item={item} onGoal={onGoal} {...props} />
              ))}
              {free ? <AddCard label={COPY.board.addGoal} onPress={() => onEmpty(free)} /> : null}
            </Cards>
          </View>
        );
      })}
      {newArea ? <AddCard label={COPY.board.addArea} onPress={() => onEmpty(newArea)} /> : null}
    </View>
  );
}

/** 할 일 목록 of a draft: lines to read, nothing to press. */
export function TaskListPreview({ layout }: { layout: TaskListProjection<GoalLike> }) {
  return (
    <View style={styles.list}>
      {layout.areas.map((area) => (
        <View key={area.goal.id}>
          <T size="heading" accessibilityRole="header">
            {area.goal.title}
          </T>
          <Bullets lines={area.actions.map(({ goal }) => ({ key: goal.id, text: goal.title }))} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xl },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
});
