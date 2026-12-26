'use client';

import { checkLabel } from '@blueprint/client';
import { CheckIcon } from './icons';

/** The round check at the left of a goal: one tap completes or takes back. */
export function CheckButton({
  title,
  done,
  onToggle,
}: {
  title: string;
  done: boolean;
  onToggle(done: boolean): void;
}) {
  return (
    <button
      type="button"
      className="goal-check"
      aria-pressed={done}
      aria-label={checkLabel(title, done)}
      onClick={() => onToggle(!done)}
    >
      <span className="ring">
        <CheckIcon />
      </span>
    </button>
  );
}
