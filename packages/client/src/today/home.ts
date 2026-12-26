import type { BoardSummary } from '../boards/api.js';
import { COPY } from '../copy.js';
import type { HomeModel, HomePick } from './model.js';

/** Today's list never has more rows than this (screen-spec S-01). */
export const HOME_PICK_LIMIT = 4;

/** What the home of a board shows above (or instead of) the list. */
export interface HomeHeadline {
  /**
   * `list`: rows below. The others are one centred message: `done` for today,
   * `empty` without actions, `complete` at 100%.
   */
  kind: 'list' | 'done' | 'empty' | 'complete';
  title: string;
  help: string | null;
}

export function homeHeadline(
  model: Pick<HomeModel, 'state' | 'progress_pct'> & { picks: readonly Pick<HomePick, 'done'>[] },
): HomeHeadline {
  if (model.state === 'no_actions') {
    return {
      kind: 'empty',
      title: '아직 할 것이 없어요',
      help: '보드에 목표를 적으면 오늘 할 것을 골라 드려요.',
    };
  }
  const left = model.picks.filter((pick) => !pick.done).length;
  if (left === 0) {
    return model.progress_pct >= 100
      ? {
          kind: 'complete',
          title: '계획을 모두 해냈어요',
          help: '적은 목표를 전부 끝냈어요. 정말 수고했어요.',
        }
      : {
          kind: 'done',
          title: '오늘 할 것을 다 했어요',
          help: '내일 아침에 새로 골라 드려요.',
        };
  }
  if (model.state === 'first_steps' && left === model.picks.length) {
    return { kind: 'list', title: `오늘은 ${left}개만 시작해 봐요`, help: null };
  }
  return { kind: 'list', title: `오늘 할 것이 ${left}개 남았어요`, help: null };
}

/** The one quiet line under a row's title. A finished row has none. */
export function pickMeta(
  pick: Pick<
    HomePick,
    | 'kind'
    | 'done'
    | 'days_left'
    | 'days_untouched'
    | 'progress_pct'
    | 'reason'
    | 'habit_week'
    | 'area_title'
  > &
    Partial<Pick<HomePick, 'week_note'>>,
): { text: string; urgent: boolean } | null {
  if (pick.done) return null;
  const calm = (text: string) => ({ text, urgent: false });
  if ((pick.reason === 'overdue' || pick.reason === 'due_soon') && pick.days_left !== null) {
    if (pick.days_left < 0) return { text: `${-pick.days_left}일 지남`, urgent: true };
    if (pick.days_left === 0) return { text: '오늘까지', urgent: true };
    return calm(`${pick.days_left}일 남음`);
  }
  if (pick.kind === 'habit') {
    // Explains a target below the title's; after the first check the count says more.
    if (pick.week_note && pick.habit_week?.done === 0) return calm(pick.week_note);
    return calm(
      pick.habit_week
        ? `이번 주 ${pick.habit_week.target}번 중 ${pick.habit_week.done}번`
        : '오늘 하는 날',
    );
  }
  if (pick.reason === 'stale' && pick.days_untouched !== null) {
    return calm(`${pick.days_untouched}일째 그대로`);
  }
  if (pick.progress_pct > 0) return calm(`${pick.progress_pct}%`);
  return pick.area_title ? calm(pick.area_title) : null;
}

/** The latest progress change of the user: on which board, and when. */
export interface LastWork {
  board_id: string;
  logged_at: string;
}

/**
 * The board the home opens: the one asked for, else the later of the one
 * worked on last and the one created last, so a new plan opens until another
 * one is worked on. Archived boards are never opened here.
 */
export function chooseHomeBoard(
  boards: readonly BoardSummary[],
  wanted: string | null,
  lastWork: LastWork | null,
): BoardSummary | null {
  const active = boards.filter((item) => !item.board.is_archived);
  const byId = (id: string | null | undefined) => active.find((item) => item.board.id === id);
  const newest = [...active].sort(
    (a, b) => Date.parse(b.board.created_at) - Date.parse(a.board.created_at),
  )[0];
  const worked = byId(lastWork?.board_id);
  const createdLater =
    lastWork !== null &&
    newest !== undefined &&
    Date.parse(newest.board.created_at) > Date.parse(lastWork.logged_at);
  return byId(wanted) ?? (createdLater ? newest : worked) ?? newest ?? null;
}

/** Label of the round check button of a row. */
export function checkLabel(title: string, done: boolean): string {
  return done ? COPY.row.uncomplete(title) : COPY.row.complete(title);
}
