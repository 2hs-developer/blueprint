'use client';

import { COPY } from '@blueprint/client';
import type { ViewProps } from '../lib/boards';
import { ColorDot } from './board-parts';
import { PlusIcon } from './icons';

/** 9칸 표: the core goal in the middle, one square per area around it. */
export function MandalartView({ board, onFocus, onGoal, onEmpty }: ViewProps) {
  const core = board.core.goal;
  return (
    <div className="board-middle">
      <div className="tiles">
        {Array.from({ length: 9 }, (_, index) => {
          if (index === 4) {
            return (
              <button
                key="core"
                type="button"
                className="tile is-core"
                aria-label={COPY.board.openCore(board.achievement_pct)}
                onClick={() => (core ? onGoal(core) : onEmpty(board.core))}
              >
                <strong>{board.achievement_pct}%</strong>
              </button>
            );
          }
          const area = board.areas.find((item) => item.position_index === index);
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
              aria-label={COPY.board.emptyArea(board.areas.indexOf(area) + 1)}
              onClick={() => onEmpty(area.sub)}
            >
              <PlusIcon />
            </button>
          );
        })}
      </div>
    </div>
  );
}
