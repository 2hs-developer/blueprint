import { COPY, PLAN_FORMATS, projectDraft, radius, spacing } from '@blueprint/client';
import type { GoalLike, MandalartArea, MandalartProjection } from '@blueprint/core';
import type { BoardDraft, PlanFormat } from '@blueprint/shared-types';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { useColors } from './account';
import { NineSquares, Tile } from './board-parts';
import { MindmapPreview } from './mindmap-view';
import { Sheet } from './screen';
import { TaskListPreview } from './task-list-view';
import { Bullets, T } from './ui';

/**
 * 2-C: the nine squares a plan will become, below the input. The middle one
 * takes the text as it is typed. Text that does not fit whole is never cut:
 * the square then keeps its plain name.
 */
export function LivePreview({ text }: { text: string }) {
  const c = useColors();
  const goal = text.trim();
  // The same text, laid out unseen, tells whether it fits the square.
  const [room, setRoom] = useState(0);
  const [needed, setNeeded] = useState(Infinity);
  const filled = goal !== '';
  return (
    <View
      style={styles.preview}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <NineSquares
        square={(index) =>
          index === 4 ? (
            <View
              onLayout={(event) => setRoom(event.nativeEvent.layout.height - 18)}
              style={[
                styles.square,
                styles.core,
                filled
                  ? { backgroundColor: c.accent, borderColor: c.accent }
                  : { backgroundColor: c.surface, borderColor: c.outline, borderStyle: 'dashed' },
              ]}
            >
              <View
                style={styles.measure}
                onLayout={(event) => setNeeded(event.nativeEvent.layout.height)}
              >
                <T size="caption" center>
                  {goal}
                </T>
              </View>
              <T size="caption" tone={filled ? 'onAccent' : 'muted'} center>
                {filled && needed <= room ? goal : COPY.newPlan.core}
              </T>
            </View>
          ) : (
            <View
              style={[
                styles.square,
                { backgroundColor: filled ? c.previewTileFilled : c.previewTile },
              ]}
            />
          )
        }
      />
    </View>
  );
}

/** An area of a plan that is only looked at, for `AreaSheet`. */
export type ReadOnlyArea = MandalartArea<GoalLike>;

/**
 * A plan to look at, not to change: the nine squares, and a tap on an area
 * asks for the list of what is in it.
 */
export function ReadOnlyBoard({
  projection,
  onArea,
}: {
  projection: MandalartProjection<GoalLike>;
  onArea(area: ReadOnlyArea): void;
}) {
  return (
    <NineSquares
      square={(index) => {
        if (index === 4) {
          return (
            <Tile core>
              <T size="caption" center>
                {COPY.newPlan.previewCore}
              </T>
            </Tile>
          );
        }
        const item = projection.areas.find((candidate) => candidate.position_index === index);
        const title = item?.sub.goal?.title;
        if (!item || !title) return <Tile />;
        const count = item.actions.filter((cell) => cell.goal).length;
        return (
          <Tile label={COPY.newPlan.openArea(title, count)} onPress={() => onArea(item)}>
            <T center>{title}</T>
          </Tile>
        );
      }}
    />
  );
}

/** Plain lines (3-A: what cannot be pressed is no card). */
export function AreaSheet({ area, onClose }: { area: ReadOnlyArea | null; onClose(): void }) {
  return (
    <Sheet open={area !== null} onClose={onClose} title={area?.sub.goal?.title ?? ''}>
      <Bullets
        lines={(area?.actions ?? []).flatMap(({ goal }) =>
          goal ? [{ key: goal.id, text: goal.title }] : [],
        )}
      />
    </Sheet>
  );
}

/** A finger has to move this far sideways to turn to the next format. */
const SWIPE_PX = 48;

/**
 * A draft in the chosen format, laid out from the draft itself: changing the
 * format asks the AI for nothing. A sideways swipe turns to the next one.
 */
export function PlanPreview({
  draft,
  format,
  onChoose,
  onArea,
}: {
  draft: BoardDraft;
  format: PlanFormat;
  onChoose(format: PlanFormat): void;
  onArea(area: ReadOnlyArea): void;
}) {
  const plan = useMemo(() => projectDraft(draft, format), [draft, format]);
  const swiped = useRef<(dx: number) => void>(() => undefined);
  swiped.current = (dx) => {
    const index = PLAN_FORMATS.findIndex((item) => item.format === format);
    const next = PLAN_FORMATS[index + (dx < 0 ? 1 : -1)];
    if (next) onChoose(next.format);
  };
  const [pan] = useState(() => {
    const sideways = (dx: number, dy: number) =>
      Math.abs(dx) > 16 && Math.abs(dx) > 2 * Math.abs(dy);
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, { dx, dy }) => sideways(dx, dy),
      onPanResponderRelease: (_, { dx, dy }) => {
        if (Math.abs(dx) >= SWIPE_PX && sideways(dx, dy)) swiped.current(dx);
      },
    });
  });
  return (
    <View {...pan.panHandlers}>
      {plan.format === 'mandalart' ? (
        <ReadOnlyBoard projection={plan.projection} onArea={onArea} />
      ) : plan.format === 'task_list' ? (
        <TaskListPreview layout={plan.projection} />
      ) : (
        <MindmapPreview layout={plan.projection} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  preview: { paddingTop: spacing.xl },
  square: {
    minHeight: 80,
    padding: spacing.sm,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  core: { height: 80, borderWidth: 1 },
  measure: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    right: spacing.sm,
    opacity: 0,
  },
});
