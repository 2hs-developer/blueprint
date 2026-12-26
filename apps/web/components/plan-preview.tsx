'use client';

import { COPY, PLAN_FORMATS, projectDraft } from '@blueprint/client';
import type { GoalLike, MandalartArea, MandalartProjection } from '@blueprint/core';
import type { BoardDraft, PlanFormat } from '@blueprint/shared-types';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MindmapPreview } from './mindmap-view';
import { TaskListPreview } from './task-list-view';
import { Sheet } from './ui';

/**
 * 2-C: the nine squares a plan will become, below the input. The middle one
 * takes the text as it is typed. Text that does not fit whole is never cut:
 * the square then keeps its plain name.
 */
export function LivePreview({ text }: { text: string }) {
  const goal = text.trim();
  const square = useRef<HTMLDivElement>(null);
  const measure = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(false);

  useLayoutEffect(() => {
    const update = () => {
      if (!square.current || !measure.current) return;
      setFits(measure.current.offsetHeight <= square.current.clientHeight - 16);
    };
    update();
    // A narrower window, or the web font arriving, changes the line breaks.
    const observer = new ResizeObserver(update);
    if (square.current) observer.observe(square.current);
    if (measure.current) observer.observe(measure.current);
    return () => observer.disconnect();
  }, [goal]);

  return (
    <div className={`preview${goal ? ' is-filled' : ''}`} aria-hidden="true">
      {Array.from({ length: 9 }, (_, index) =>
        index === 4 ? (
          <div key="core" ref={square} className="is-core">
            <span ref={measure} className="preview-measure">
              {goal}
            </span>
            {goal && fits ? goal : COPY.newPlan.core}
          </div>
        ) : (
          <div key={index} />
        ),
      )}
    </div>
  );
}

/**
 * A plan to look at, not to change: the nine squares, and a tap on an area
 * lists what is in it as plain lines (3-A: what cannot be pressed is no card).
 */
export function ReadOnlyBoard({ projection }: { projection: MandalartProjection<GoalLike> }) {
  /** The last area stays while the sheet closes, so it never empties on screen. */
  const [area, setArea] = useState<MandalartArea<GoalLike> | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="tiles">
        {Array.from({ length: 9 }, (_, index) => {
          if (index === 4) {
            return (
              <div key="core" className="tile is-core is-label">
                {COPY.newPlan.previewCore}
              </div>
            );
          }
          const item = projection.areas.find((candidate) => candidate.position_index === index);
          const title = item?.sub.goal?.title;
          return item && title ? (
            <button
              key={index}
              type="button"
              className="tile"
              aria-label={COPY.newPlan.openArea(
                title,
                item.actions.filter((cell) => cell.goal).length,
              )}
              onClick={() => {
                setArea(item);
                setOpen(true);
              }}
            >
              {title}
            </button>
          ) : (
            <div key={index} className="tile" />
          );
        })}
      </div>
      <Sheet open={open} onClose={() => setOpen(false)} title={area?.sub.goal?.title ?? ''}>
        <ul className="bullets">
          {area?.actions.map((cell) =>
            cell.goal ? <li key={cell.goal.id}>{cell.goal.title}</li> : null,
          )}
        </ul>
      </Sheet>
    </>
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
}: {
  draft: BoardDraft;
  format: PlanFormat;
  onChoose(format: PlanFormat): void;
}) {
  const plan = useMemo(() => projectDraft(draft, format), [draft, format]);
  const from = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className="plan-preview"
      onPointerDown={(event) => {
        from.current =
          event.pointerType === 'touch' && event.isPrimary
            ? { x: event.clientX, y: event.clientY }
            : null;
      }}
      onPointerCancel={() => {
        from.current = null;
      }}
      onPointerUp={(event) => {
        if (!from.current) return;
        const dx = event.clientX - from.current.x;
        const dy = event.clientY - from.current.y;
        from.current = null;
        if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return;
        const index = PLAN_FORMATS.findIndex((item) => item.format === format);
        const next = PLAN_FORMATS[index + (dx < 0 ? 1 : -1)];
        if (next) onChoose(next.format);
      }}
    >
      {plan.format === 'mandalart' ? (
        <ReadOnlyBoard projection={plan.projection} />
      ) : plan.format === 'task_list' ? (
        <TaskListPreview layout={plan.projection} />
      ) : (
        <MindmapPreview layout={plan.projection} />
      )}
    </div>
  );
}
