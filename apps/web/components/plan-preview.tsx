'use client';

import { COPY } from '@blueprint/client';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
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

export interface PreviewArea {
  /** Square on the board (0-8, never 4). */
  position: number;
  title: string;
  actions: readonly string[];
}

/**
 * A plan to look at, not to change: the nine squares, and a tap on an area
 * lists what is in it as plain lines (3-A: what cannot be pressed is no card).
 */
export function ReadOnlyBoard({
  areas,
  core,
}: {
  areas: readonly PreviewArea[];
  /** What the middle square says. */
  core: ReactNode;
}) {
  const [open, setOpen] = useState<PreviewArea | null>(null);
  return (
    <>
      <div className="tiles">
        {Array.from({ length: 9 }, (_, index) => {
          if (index === 4) {
            return (
              <div key="core" className="tile is-core is-label">
                {core}
              </div>
            );
          }
          const area = areas.find((item) => item.position === index);
          return area ? (
            <button
              key={index}
              type="button"
              className="tile"
              aria-label={COPY.newPlan.openArea(area.title, area.actions.length)}
              onClick={() => setOpen(area)}
            >
              {area.title}
            </button>
          ) : (
            <div key={index} className="tile" />
          );
        })}
      </div>
      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open?.title ?? ''}>
        <ul className="bullets">
          {open?.actions.map((action, index) => (
            <li key={index}>{action}</li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
