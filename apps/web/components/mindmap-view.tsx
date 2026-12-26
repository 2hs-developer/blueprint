'use client';

import { COPY } from '@blueprint/client';
import type { GoalLike, MindmapArea, MindmapProjection } from '@blueprint/core';
import type { GoalNode } from '@blueprint/shared-types';
import { useState, type ReactNode } from 'react';
import type { ViewProps } from '../lib/boards';
import { freeSquare } from './board-parts';
import { CheckIcon, PlusIcon, RightIcon } from './icons';

/** The lines from the open area to its actions that cross one row. */
function Branch({ row, open, leaves }: { row: number; open: number; leaves: number }) {
  const last = Math.max(leaves - 1, open);
  if (leaves === 0 || row > last) return null;
  const leaf = row < leaves;
  return (
    <span className="mind-branch" style={{ gridRow: row + 2 }}>
      {row > 0 && !(row === last && row > open) ? <i className="is-up" /> : null}
      {row < last && !(row === 0 && open > 0) ? <i className="is-down" /> : null}
      {row === open ? <i className={leaf ? 'is-through' : 'is-out'} /> : null}
      {leaf && row !== open ? <i className={row < open ? 'is-first' : 'is-last'} /> : null}
    </span>
  );
}

/**
 * Core goal, areas, and the actions of the open area. Areas and actions share
 * grid rows, and every line is drawn inside its row, so a long title makes its
 * row taller and the lines follow without measuring anything.
 */
function MindMap({
  root,
  nodes,
  leaves,
  open,
  leavesLabel,
  board = false,
}: {
  root: ReactNode;
  nodes: readonly { key: string; content: ReactNode }[];
  leaves: readonly { key: string; content: ReactNode }[];
  /** Row of the open area. */
  open: number;
  leavesLabel: string;
  board?: boolean;
}) {
  return (
    <div className={`mind${board ? ' is-board' : ''}`}>
      <div className="mind-root">{root}</div>
      <div className="mind-lines" aria-hidden="true">
        {nodes.map(({ key }, row) => (
          <span
            key={key}
            className={`mind-trunk${row === nodes.length - 1 ? ' is-last' : ''}`}
            style={{ gridRow: row + 2 }}
          />
        ))}
        {Array.from({ length: Math.max(nodes.length, leaves.length) }, (_, row) => (
          <Branch key={row} row={row} open={open} leaves={leaves.length} />
        ))}
      </div>
      <ul className="mind-nodes">
        {nodes.map(({ key, content }, row) => (
          <li key={key} style={{ gridRow: row + 2 }}>
            {content}
          </li>
        ))}
      </ul>
      <ul className="mind-leaves" aria-label={leavesLabel}>
        {leaves.map(({ key, content }, row) => (
          <li key={key} style={{ gridRow: row + 2 }}>
            {content}
          </li>
        ))}
      </ul>
    </div>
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
  const open = openArea(layout, openAreaId);
  const core = board.core.goal;
  const newArea = freeSquare(board);
  const free = open ? freeSquare(board, open.position_index) : undefined;
  return (
    <div className="board-middle">
      <MindMap
        board
        root={
          <button
            type="button"
            aria-label={COPY.board.openCore(layout.achievement_pct)}
            onClick={() => (core ? onGoal(core) : onEmpty(board.core))}
          >
            {COPY.newPlan.previewCore}
            <span className="caption">{layout.achievement_pct}%</span>
          </button>
        }
        nodes={[
          ...layout.areas.map((area) => {
            const isOpen = area === open;
            const { id, title } = area.goal;
            const label = isOpen ? COPY.board.openArea : COPY.board.unfoldArea;
            return {
              key: id,
              content: (
                <button
                  type="button"
                  className="mind-node"
                  aria-pressed={isOpen}
                  aria-label={label(title, area.progress_pct)}
                  onClick={() => (isOpen ? onFocus(area.position_index) : onOpenArea(id))}
                >
                  <span>
                    {title}
                    {/* It is open already: what a press does now is go to its screen. */}
                    {isOpen ? <RightIcon small /> : null}
                  </span>
                </button>
              ),
            };
          }),
          ...(newArea
            ? [
                {
                  key: 'add',
                  content: (
                    <button
                      type="button"
                      className="mind-node is-empty"
                      aria-label={COPY.board.addArea}
                      onClick={() => onEmpty(newArea)}
                    >
                      <span>
                        <PlusIcon />
                      </span>
                    </button>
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
                <button
                  type="button"
                  className={`mind-leaf${done ? ' is-done' : ''}`}
                  data-goal={id}
                  aria-label={`${COPY.row.open(title)}, ${state}`}
                  onClick={() => onGoal(item.goal)}
                >
                  <span className="grow">{title}</span>
                  {done ? <CheckIcon /> : <span className="caption">{state}</span>}
                  <RightIcon small />
                </button>
              ),
            };
          }),
          ...(free
            ? [
                {
                  key: 'add',
                  content: (
                    <button
                      type="button"
                      className="mind-leaf is-empty"
                      onClick={() => onEmpty(free)}
                    >
                      <PlusIcon />
                      {COPY.board.addGoal}
                    </button>
                  ),
                },
              ]
            : []),
        ]}
        open={open ? layout.areas.indexOf(open) : 0}
        leavesLabel={open?.goal.title ?? ''}
      />
    </div>
  );
}

/** 마인드맵 of a draft: areas unfold, the actions are only to read. */
export function MindmapPreview({ layout }: { layout: MindmapProjection<GoalLike> }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openArea(layout, openId);
  return (
    <MindMap
      root={COPY.newPlan.previewCore}
      nodes={layout.areas.map((area) => ({
        key: area.goal.id,
        content: (
          <button
            type="button"
            className="mind-node"
            aria-pressed={area === open}
            aria-label={COPY.newPlan.openArea(area.goal.title, area.actions.length)}
            onClick={() => setOpenId(area.goal.id)}
          >
            <span>{area.goal.title}</span>
          </button>
        ),
      }))}
      leaves={(open?.actions ?? []).map((item) => ({
        key: item.goal.id,
        content: <span className="mind-leaf">{item.goal.title}</span>,
      }))}
      open={open ? layout.areas.indexOf(open) : 0}
      leavesLabel={open?.goal.title ?? ''}
    />
  );
}
