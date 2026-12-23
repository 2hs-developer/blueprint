'use client';

import type { BoardArea, BoardProjection, BoardSquare } from '@blueprint/client';
import { LEVEL_LABELS } from '@blueprint/client';
import type { CSSProperties } from 'react';
import type { ViewProps } from '../lib/boards';
import { Button, ProgressBar } from './ui';

/** The nine squares of one block, in reading order (index 4 is the centre). */
function blockSquares(projection: BoardProjection, position: number): (BoardSquare | undefined)[] {
  if (position === 4) {
    return Array.from({ length: 9 }, (_, index) =>
      index === 4
        ? projection.core
        : projection.areas.find((area) => area.position_index === index)?.sub,
    );
  }
  const area = projection.areas.find((item) => item.position_index === position);
  return Array.from({ length: 9 }, (_, index) =>
    index === 4 ? area?.sub : area?.actions.find((cell) => cell.position_index === index),
  );
}

const accent = (color: string | null | undefined): CSSProperties =>
  color ? ({ '--goal-color': color } as CSSProperties) : {};

function squareLabel(square: BoardSquare): string {
  if (!square.goal) return `빈 칸, ${LEVEL_LABELS[square.level]} 추가`;
  const state = square.status === 'done' ? '완료' : `${square.progress_pct}%`;
  return `${square.goal.title}, ${LEVEL_LABELS[square.level]}, ${state}`;
}

/** Nine dots hinting which squares of an area are filled or complete. */
function MiniGrid({ squares }: { squares: (BoardSquare | undefined)[] }) {
  return (
    <span className="mini" aria-hidden="true">
      {squares.map((square, index) => (
        <i
          key={index}
          className={
            !square?.goal
              ? ''
              : square.status === 'done'
                ? 'is-done'
                : square.progress_pct > 0
                  ? 'is-doing'
                  : 'is-set'
          }
        />
      ))}
    </span>
  );
}

function AreaTile({
  area,
  projection,
  onFocus,
}: {
  area: BoardArea;
  projection: BoardProjection;
  onFocus(position: number): void;
}) {
  const goal = area.sub.goal;
  return (
    <button
      type="button"
      className={`tile${goal ? '' : ' is-empty'}`}
      style={accent(goal?.color)}
      aria-label={
        goal ? `${goal.title} 영역, ${area.sub.progress_pct}%` : '빈 영역, 세부 목표 추가'
      }
      onClick={() => onFocus(area.position_index)}
    >
      <span className="tile-title">{goal ? goal.title : '＋ 영역 추가'}</span>
      <MiniGrid squares={blockSquares(projection, area.position_index)} />
      {goal ? <small>{area.sub.progress_pct}%</small> : null}
    </button>
  );
}

/** Mandalart, View #1: the whole board (3×3 areas), or one area's 3×3. */
export function MandalartView({ projection, focus, onFocus, onSquare }: ViewProps) {
  if (focus === null) {
    return (
      <section className="stack" aria-label="만다라트 전체 보기">
        <div className="mandala">
          {Array.from({ length: 9 }, (_, index) => {
            if (index === 4) {
              return (
                <button
                  key="core"
                  type="button"
                  className="tile is-core"
                  aria-label={`${projection.core.goal?.title ?? '핵심 목표'}, 핵심 목표, 전체 ${projection.achievement_pct}%`}
                  onClick={() => onFocus(4)}
                >
                  <span className="tile-title">{projection.core.goal?.title}</span>
                  <small>{projection.achievement_pct}%</small>
                </button>
              );
            }
            const area = projection.areas.find((item) => item.position_index === index);
            return area ? (
              <AreaTile key={index} area={area} projection={projection} onFocus={onFocus} />
            ) : null;
          })}
        </div>
        <p className="caption center">영역을 누르면 그 영역을 크게 편집해요.</p>
      </section>
    );
  }

  const squares = blockSquares(projection, focus);
  const centre = squares[4];
  const title = centre?.goal?.title ?? (focus === 4 ? '핵심 목표' : '새 영역');
  const pct = centre?.progress_pct ?? 0;

  return (
    <section className="stack" aria-label={`${title} 영역`}>
      <div className="row">
        <strong className="grow">{title}</strong>
        <span className="small muted">{focus === 4 ? '전체' : '영역'} 달성률</span>
        <strong>{pct}%</strong>
      </div>
      <ProgressBar value={pct} label={`${title} 달성률`} />
      <div className="mandala is-focus">
        {squares.map((square, index) =>
          square ? (
            <button
              key={index}
              type="button"
              className={`square${index === 4 ? ' is-centre' : ''}${
                !square.goal ? ' is-empty' : square.status === 'done' ? ' is-done' : ''
              }${square.goal && square.status === 'in_progress' ? ' is-doing' : ''}`}
              style={accent(square.goal?.color)}
              aria-label={squareLabel(square)}
              onClick={() => onSquare(square)}
            >
              {square.goal ? (
                <>
                  <span className="tile-title">{square.goal.title}</span>
                  <small>{square.status === 'done' ? '✓ 완료' : `${square.progress_pct}%`}</small>
                </>
              ) : (
                <span className="small muted">＋ 목표 추가</span>
              )}
            </button>
          ) : (
            <div key={index} className="square is-empty" />
          ),
        )}
      </div>
      <Button variant="secondary" onClick={() => onFocus(null)}>
        ← 전체 보기
      </Button>
    </section>
  );
}
