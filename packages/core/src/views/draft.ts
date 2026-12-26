import {
  MANDALART_CENTER_POSITION,
  MANDALART_SLOT_POSITIONS,
  type BoardDraft,
  type GoalLevel,
} from '@blueprint/shared-types';
import type { GoalLike } from '../goal-graph/tree.js';

/** Stable id of the n-th draft goal. UUID shaped, so view configs accept it. */
const draftId = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The slot `create_board` gives the n-th child; extras follow and overflow. */
const slotAt = (index: number): number => MANDALART_SLOT_POSITIONS[index] ?? index + 1;

/**
 * Turns an unsaved AI draft (titles only) into the goals every projector
 * takes, so a draft can be shown in any format before it is stored. Goals get
 * the places `create_board` will give them, 0% and temporary ids. The ids stay
 * the same for the same draft; never send them to the server.
 */
export function goalsFromDraft(draft: BoardDraft): GoalLike[] {
  const goals: GoalLike[] = [];
  const add = (
    level: GoalLevel,
    title: string,
    parent_goal_id: string | null,
    position_index: number,
  ): string => {
    const id = draftId(goals.length + 1);
    goals.push({
      id,
      parent_goal_id,
      level,
      title,
      status: 'todo',
      progress_pct: 0,
      position_index,
    });
    return id;
  };

  const coreId = add('core', draft.core_goal, null, MANDALART_CENTER_POSITION);
  (draft.sub_goals ?? []).forEach((sub, s) => {
    const subId = add('sub', sub.title, coreId, slotAt(s));
    (sub.actions ?? []).forEach((title, a) => add('action', title, subId, slotAt(a)));
  });
  return goals;
}
