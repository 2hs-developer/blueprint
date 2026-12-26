'use client';

import {
  COPY,
  POSITION_NAMES,
  boardSummary,
  type BoardArea,
  type BoardSquare,
} from '@blueprint/client';
import type { ViewProps } from '../lib/boards';
import { CheckButton } from './check-button';
import { PlusIcon, RightIcon } from './icons';

/** The colour the user gave a goal, as a small dot; nothing without one. */
function ColorDot({ color }: { color: string | null | undefined }) {
  return color ? (
    <span className="color-dot" style={{ background: color }} aria-hidden="true" />
  ) : null;
}

/** The whole board: nine squares and one card that sums it up. */
function Overview({ projection, onFocus, onSquare }: ViewProps) {
  const actions = projection.areas.flatMap((area) => area.actions).filter((cell) => cell.goal);
  const finished = actions.filter((cell) => cell.status === 'done').length;
  const summary = boardSummary(finished, actions.length);
  const empty = projection.areas.every((area) => !area.sub.goal);

  return (
    <>
      <div className="lead">
        <h1 className="title">{projection.core.goal?.title}</h1>
        {empty ? <p>{COPY.board.emptyHelp}</p> : null}
      </div>
      <div className="board-middle">
        <div className="tiles">
          {Array.from({ length: 9 }, (_, index) => {
            if (index === 4) {
              return (
                <button
                  key="core"
                  type="button"
                  className="tile is-core"
                  aria-label={COPY.board.openCore(projection.achievement_pct)}
                  onClick={() => onSquare(projection.core)}
                >
                  <strong>{projection.achievement_pct}%</strong>
                </button>
              );
            }
            const area = projection.areas.find((item) => item.position_index === index);
            if (!area) return <div key={index} className="tile" />;
            const { goal } = area.sub;
            return goal ? (
              <button
                key={index}
                type="button"
                className="tile"
                aria-label={COPY.board.openArea(goal.title, area.achievement_pct)}
                onClick={() => onFocus(index)}
              >
                <ColorDot color={goal.color} />
                <span>{goal.title}</span>
                <span className="caption">{area.achievement_pct}%</span>
              </button>
            ) : (
              <button
                key={index}
                type="button"
                className="tile is-empty"
                aria-label={COPY.board.emptyArea(projection.areas.indexOf(area) + 1)}
                onClick={() => onSquare(area.sub)}
              >
                <PlusIcon />
              </button>
            );
          })}
        </div>
      </div>
      {empty ? null : (
        <div className="bottom">
          <section className="card">
            <p>{summary.title}</p>
            <p className="caption">{summary.help}</p>
          </section>
        </div>
      )}
    </>
  );
}

function ActionCard({
  square,
  habits,
  pending,
  onToggle,
  onSquare,
}: { square: BoardSquare } & Pick<ViewProps, 'habits' | 'pending' | 'onToggle' | 'onSquare'>) {
  const { goal } = square;
  if (!goal) {
    return (
      <li className="goal-card is-empty">
        <button type="button" className="goal-main" onClick={() => onSquare(square)}>
          <PlusIcon />
          {COPY.board.addGoal}
        </button>
      </li>
    );
  }
  const habit = habits.get(goal.id);
  const saved = habit ? habit.checked : square.status === 'done';
  const done = pending.get(goal.id) ?? saved;
  const pct = square.progress_pct;
  return (
    <li className={`goal-card${done ? ' is-done' : ''}`}>
      <CheckButton title={goal.title} done={done} onToggle={(next) => onToggle(square, next)} />
      <button
        type="button"
        className="goal-main"
        aria-label={COPY.row.open(goal.title)}
        onClick={() => onSquare(square)}
      >
        <ColorDot color={goal.color} />
        <span className="goal-title">{goal.title}</span>
        {pct > 0 && (habit || !done) ? <span className="caption">{pct}%</span> : null}
        <RightIcon small />
      </button>
    </li>
  );
}

/** One area: its eight actions as separate cards, titles always in full. */
function Area({ area, ...props }: ViewProps & { area: BoardArea }) {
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
        {area.actions.map((square) => (
          <ActionCard key={square.position_index} square={square} {...props} />
        ))}
      </ul>
    </>
  );
}

/** Mandalart, View #1: the whole board (3×3 areas), or one area's actions. */
export function MandalartView(props: ViewProps) {
  const area = props.projection.areas.find((item) => item.position_index === props.focus);
  return area?.sub.goal ? <Area {...props} area={area} /> : <Overview {...props} />;
}
