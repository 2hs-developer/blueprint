'use client';

import {
  COPY,
  POSITION_NAMES,
  boardSummary,
  type BoardArea,
  type BoardProjection,
  type BoardSquare,
} from '@blueprint/client';
import type { ViewProps } from '../lib/boards';
import { CheckButton } from './check-button';
import { PlusIcon, RightIcon } from './icons';

/** The colour the user gave a goal, as a small dot; nothing without one. */
export function ColorDot({ color }: { color: string | null | undefined }) {
  return color ? (
    <span className="color-dot" style={{ background: color }} aria-hidden="true" />
  ) : null;
}

/** The one card under a whole board, the same in every format. */
export function SummaryCard({ projection }: { projection: BoardProjection }) {
  const actions = projection.areas.flatMap((area) => area.actions).filter((cell) => cell.goal);
  const finished = actions.filter((cell) => cell.status === 'done').length;
  const summary = boardSummary(finished, actions.length);
  return (
    <section className="card">
      <p>{summary.title}</p>
      <p className="caption">{summary.help}</p>
    </section>
  );
}

/** A dashed-off place: press it to write a goal, or an area, there. */
export function AddCard({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <li className="goal-card is-empty">
      <button type="button" className="goal-main" onClick={onClick}>
        <PlusIcon />
        {label}
      </button>
    </li>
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
  const { goal, progress_pct: pct } = item;
  if (!goal) return null;
  const habit = habits.get(goal.id);
  const saved = habit ? habit.checked : item.status === 'done';
  const done = pending.get(goal.id) ?? saved;
  return (
    <li className={`goal-card${done ? ' is-done' : ''}`}>
      <CheckButton
        goalId={goal.id}
        title={goal.title}
        done={done}
        onToggle={(next) => onToggle(goal, next)}
      />
      <button
        type="button"
        className="goal-main"
        aria-label={COPY.row.open(goal.title)}
        onClick={() => onGoal(goal)}
      >
        <ColorDot color={goal.color} />
        <span className="goal-title">{goal.title}</span>
        {pct > 0 && (habit || !done) ? <span className="caption">{pct}%</span> : null}
        <RightIcon small />
      </button>
    </li>
  );
}

/** One area with its eight places. Every format leads here. */
export function AreaScreen({
  area,
  ...props
}: { area: BoardArea } & Omit<ViewProps, 'layout' | 'board'>) {
  return (
    <>
      <div className="lead is-split">
        <h1 className="title area-title">
          {area.sub.goal?.title}
          <small>{area.achievement_pct}%</small>
        </h1>
        <span
          className="position-map"
          role="img"
          aria-label={COPY.board.position(POSITION_NAMES[area.position_index]!)}
        >
          {Array.from({ length: 9 }, (_, index) => (
            <i key={index} className={index === area.position_index ? 'is-here' : ''} />
          ))}
        </span>
      </div>
      <ul className="goal-cards">
        {area.actions.map((square) =>
          square.goal ? (
            <ActionCard key={square.position_index} item={square} {...props} />
          ) : (
            <AddCard
              key={square.position_index}
              label={COPY.board.addGoal}
              onClick={() => props.onEmpty(square)}
            />
          ),
        )}
      </ul>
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
