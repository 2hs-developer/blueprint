'use client';

import { COPY } from '@blueprint/client';
import type { GoalLike, TaskListProjection } from '@blueprint/core';
import type { GoalNode } from '@blueprint/shared-types';
import type { ViewProps } from '../lib/boards';
import { ActionCard, AddCard, ColorDot, freeSquare } from './board-parts';
import { RightIcon } from './icons';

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
    <div className="task-list">
      <h2 className="sheet-title">
        <button
          type="button"
          className="list-heading"
          aria-label={COPY.board.openCore(board.achievement_pct)}
          onClick={() => (core ? onGoal(core) : onEmpty(board.core))}
        >
          <ColorDot color={core?.color} />
          <span>{COPY.newPlan.previewCore}</span>
          <small>{board.achievement_pct}%</small>
          <RightIcon small />
        </button>
      </h2>
      {layout.areas.map((area) => {
        const free = freeSquare(board, area.position_index);
        return (
          <section key={area.goal.id}>
            <h2 className="sheet-title">
              <button
                type="button"
                className="list-heading"
                aria-label={COPY.board.openArea(area.goal.title, area.progress_pct)}
                onClick={() => onFocus(area.position_index)}
              >
                <ColorDot color={area.goal.color} />
                <span>{area.goal.title}</span>
                <small>{area.progress_pct}%</small>
                <RightIcon small />
              </button>
            </h2>
            <ul className="goal-cards">
              {area.actions.map((item) => (
                <ActionCard key={item.goal.id} item={item} onGoal={onGoal} {...props} />
              ))}
              {free ? <AddCard label={COPY.board.addGoal} onClick={() => onEmpty(free)} /> : null}
            </ul>
          </section>
        );
      })}
      {newArea ? (
        <ul className="goal-cards">
          <AddCard label={COPY.board.addArea} onClick={() => onEmpty(newArea)} />
        </ul>
      ) : null}
    </div>
  );
}

/** 할 일 목록 of a draft: lines to read, nothing to press. */
export function TaskListPreview({ layout }: { layout: TaskListProjection<GoalLike> }) {
  return (
    <div className="task-list">
      {layout.areas.map((area) => (
        <section key={area.goal.id}>
          <h2 className="sheet-title">{area.goal.title}</h2>
          <ul className="bullets">
            {area.actions.map((item) => (
              <li key={item.goal.id}>{item.goal.title}</li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
