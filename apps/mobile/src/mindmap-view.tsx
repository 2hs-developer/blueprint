import { COPY, spacing } from '@blueprint/client';
import type { GoalLike, MindmapArea, MindmapProjection } from '@blueprint/core';
import type { GoalNode } from '@blueprint/shared-types';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useColors } from './account';
import { freeSquare } from './board-parts';
import type { ViewProps } from './boards';
import { CheckIcon, PlusIcon, RightIcon } from './icons';
import { T, layout as box } from './ui';

/** From the core goal down to every area, drawn row by row. */
function Trunk({ first, last }: { first: boolean; last: boolean }) {
  const borderColor = useColors().bullet;
  const top = first ? -spacing.sm : 0;
  return (
    <View style={styles.trunk}>
      <View style={[styles.line, styles.curveDown, { borderColor, left: 7, width: 17, top }]} />
      {last ? null : (
        <View style={[styles.line, styles.upright, { borderColor, left: 7, top, bottom: 0 }]} />
      )}
    </View>
  );
}

/** The lines from the open area to its actions that cross one row. */
function Branch({ row, open, leaves }: { row: number; open: number; leaves: number }) {
  const borderColor = useColors().accent;
  const last = Math.max(leaves - 1, open);
  const leaf = row < leaves;
  const line = (style: ViewStyle) => <View style={[styles.line, { borderColor }, style]} />;
  return (
    <View style={styles.branch}>
      {leaves === 0 || row > last ? null : (
        <>
          {row > 0 && !(row === last && row > open)
            ? line({ ...styles.upright, left: 11, top: 0, bottom: '50%', marginBottom: -1 })
            : null}
          {row < last && !(row === 0 && open > 0)
            ? line({ ...styles.upright, left: 11, top: '50%', marginTop: -1, bottom: 0 })
            : null}
          {row === open ? line({ ...styles.across, width: leaf ? 24 : 13 }) : null}
          {leaf && row !== open
            ? line(
                row < open
                  ? { ...styles.curveUp, left: 11, width: 13 }
                  : { ...styles.curveDown, left: 11, width: 13, top: 0 },
              )
            : null}
        </>
      )}
    </View>
  );
}

interface Item {
  key: string;
  content: ReactNode;
}

/**
 * Core goal, areas, and the actions of the open area. An area and an action
 * share each row, and every line is drawn inside its row, so a long title makes
 * its row taller and the lines follow without measuring anything.
 */
function MindMap({
  root,
  nodes,
  leaves,
  open,
  rowHeight,
}: {
  root: ReactNode;
  nodes: readonly Item[];
  leaves: readonly Item[];
  /** Row of the open area. */
  open: number;
  rowHeight: number;
}) {
  const node = useWindowDimensions().width >= 400 ? 104 : 92;
  return (
    <View>
      {root}
      <View style={{ height: spacing.sm }} />
      {Array.from({ length: Math.max(nodes.length, leaves.length) }, (_, row) => (
        <View key={row} style={[styles.row, { minHeight: rowHeight }]}>
          {nodes[row] ? (
            <Trunk first={row === 0} last={row === nodes.length - 1} />
          ) : (
            <View style={styles.trunk} />
          )}
          <View style={{ width: node }}>{nodes[row]?.content}</View>
          <Branch row={row} open={open} leaves={leaves.length} />
          <View style={box.grow}>{leaves[row]?.content}</View>
        </View>
      ))}
    </View>
  );
}

/** One area. The open one is filled, and leads to its own screen on a board. */
function Node({
  title,
  label,
  open,
  arrow,
  onPress,
}: {
  /** Null: the place for a new area. */
  title: string | null;
  label: string;
  open: boolean;
  arrow?: boolean;
  onPress(): void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: open }}
      onPress={onPress}
      style={({ pressed }) => [styles.node, pressed ? { opacity: 0.6 } : null]}
    >
      <View style={[styles.nodeBox, { backgroundColor: open ? c.accent : c.surface }]}>
        {title === null ? (
          <PlusIcon color={c.textMuted} />
        ) : (
          <T center tone={open ? 'onAccent' : 'text'} style={[styles.tight, { flexShrink: 1 }]}>
            {title}
          </T>
        )}
        {arrow ? <RightIcon small color={c.onAccent} /> : null}
      </View>
    </Pressable>
  );
}

/** The area to show open: the one last pressed, else the projector's choice. */
function openArea<T extends GoalLike>(
  layout: MindmapProjection<T>,
  id: string | null,
): MindmapArea<T> | null {
  return layout.areas.find((area) => area.goal.id === id) ?? layout.open_area;
}

/** 마인드맵 on a board. Pressing the open area again goes to its own screen. */
export function MindmapView({
  layout,
  board,
  openAreaId,
  onOpenArea,
  onFocus,
  onGoal,
  onEmpty,
  habits,
  pending,
}: ViewProps<MindmapProjection<GoalNode>>) {
  const c = useColors();
  const open = openArea(layout, openAreaId);
  const core = board.core.goal;
  const newArea = freeSquare(board);
  const free = open ? freeSquare(board, open.position_index) : undefined;
  return (
    <View style={styles.middle}>
      <MindMap
        rowHeight={48}
        root={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={COPY.board.openCore(layout.achievement_pct)}
            onPress={() => (core ? onGoal(core) : onEmpty(board.core))}
            style={({ pressed }) => [
              styles.root,
              { backgroundColor: c.accentSoft, minHeight: 48 },
              pressed ? { opacity: 0.6 } : null,
            ]}
          >
            <T>{COPY.newPlan.previewCore}</T>
            <T size="caption" tone="muted">
              {layout.achievement_pct}%
            </T>
          </Pressable>
        }
        nodes={[
          ...layout.areas.map((area) => {
            const isOpen = area === open;
            const { id, title } = area.goal;
            const label = isOpen ? COPY.board.openArea : COPY.board.unfoldArea;
            return {
              key: id,
              content: (
                <Node
                  title={title}
                  open={isOpen}
                  // It is open already: what a press does now is go to its screen.
                  arrow={isOpen}
                  label={label(title, area.progress_pct)}
                  onPress={() => (isOpen ? onFocus(area.position_index) : onOpenArea(id))}
                />
              ),
            };
          }),
          ...(newArea
            ? [
                {
                  key: 'add',
                  content: (
                    <Node
                      title={null}
                      open={false}
                      label={COPY.board.addArea}
                      onPress={() => onEmpty(newArea)}
                    />
                  ),
                },
              ]
            : []),
        ]}
        leaves={[
          ...(open?.actions ?? []).map((item) => {
            const { id, title } = item.goal;
            const habit = habits.get(id);
            const done = pending.get(id) ?? (habit ? habit.checked : item.status === 'done');
            const state = !done
              ? `${item.progress_pct}%`
              : habit
                ? COPY.board.checkedToday
                : COPY.board.finished;
            return {
              key: id,
              content: (
                <Pressable
                  accessibilityRole="button"
                  // Read between the areas, so it says which one it belongs to.
                  accessibilityLabel={`${open?.goal.title}, ${COPY.row.open(title)}, ${state}`}
                  onPress={() => onGoal(item.goal)}
                  style={({ pressed }) => [styles.leaf, pressed ? { opacity: 0.6 } : null]}
                >
                  <T tone={done ? 'muted' : 'text'} style={[styles.tight, box.grow]}>
                    {title}
                  </T>
                  {done ? (
                    <CheckIcon color={c.accent} />
                  ) : (
                    <T size="caption" tone="muted">
                      {state}
                    </T>
                  )}
                  <RightIcon small color={c.textMuted} />
                </Pressable>
              ),
            };
          }),
          ...(free
            ? [
                {
                  key: 'add',
                  content: (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={COPY.board.addGoal}
                      onPress={() => onEmpty(free)}
                      style={({ pressed }) => [styles.leaf, pressed ? { opacity: 0.6 } : null]}
                    >
                      <PlusIcon color={c.textMuted} />
                      <T tone="muted" style={box.grow}>
                        {COPY.board.addGoal}
                      </T>
                    </Pressable>
                  ),
                },
              ]
            : []),
        ]}
        open={open ? layout.areas.indexOf(open) : 0}
      />
    </View>
  );
}

/** 마인드맵 of a draft: areas unfold, the actions are only to read. */
export function MindmapPreview({ layout }: { layout: MindmapProjection<GoalLike> }) {
  const c = useColors();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openArea(layout, openId);
  return (
    <MindMap
      rowHeight={44}
      root={
        <View style={[styles.root, { backgroundColor: c.accentSoft, minHeight: 40 }]}>
          <T>{COPY.newPlan.previewCore}</T>
        </View>
      }
      nodes={layout.areas.map((area) => ({
        key: area.goal.id,
        content: (
          <Node
            title={area.goal.title}
            open={area === open}
            label={COPY.newPlan.openArea(area.goal.title, area.actions.length)}
            onPress={() => setOpenId(area.goal.id)}
          />
        ),
      }))}
      leaves={(open?.actions ?? []).map((item) => ({
        key: item.goal.id,
        content: (
          <View style={styles.leaf}>
            <T
              style={[styles.tight, box.grow]}
              accessibilityLabel={`${open?.goal.title}, ${item.goal.title}`}
            >
              {item.goal.title}
            </T>
          </View>
        ),
      }))}
      open={open ? layout.areas.indexOf(open) : 0}
    />
  );
}

const styles = StyleSheet.create({
  middle: { flexGrow: 1, justifyContent: 'center' },
  row: { flexDirection: 'row' },
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    borderRadius: 16,
  },
  trunk: { width: 24 },
  branch: { width: 32 },
  line: { position: 'absolute' },
  upright: { borderLeftWidth: 2 },
  across: { left: 0, top: '50%', marginTop: -1, borderTopWidth: 2 },
  curveDown: {
    bottom: '50%',
    marginBottom: -1,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderBottomLeftRadius: 8,
  },
  curveUp: {
    top: '50%',
    marginTop: -1,
    bottom: 0,
    borderLeftWidth: 2,
    borderTopWidth: 2,
    borderTopLeftRadius: 8,
  },
  node: { flexGrow: 1, justifyContent: 'center', paddingVertical: 4 },
  nodeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    paddingVertical: 4,
    paddingHorizontal: 3,
    borderRadius: 12,
  },
  leaf: {
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 4,
  },
  tight: { lineHeight: 22 },
});
