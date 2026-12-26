import {
  START_COPY,
  clockOfPlan,
  deviceClock,
  type HabitWeek,
  type HomeModel,
  type HomePick,
  type OpenedHome,
} from '@blueprint/client';
import {
  addDays,
  habitDay,
  habitPeriod,
  isScheduledOn,
  isoWeekday,
  itemState,
  localDateOf,
  ruleOn,
  summarizeHabits,
  weekDates,
  type HabitDay,
  type StartWord,
} from '@blueprint/core';
import type { Board } from '@blueprint/shared-types';
import type { WeekMark } from '../start/controls';

// What the Today and Plan tabs say about days, without any drawing.
// Nothing here is about a phone: it could move to packages/client as it is.

type Rules = HabitWeek['rules'];
type Checks = readonly Pick<HabitWeek['checks'][number], 'goal_node_id' | 'check_date'>[];

/** The day a changed repeat holds from: today, or the first day of a plan still ahead. */
export function repeatFrom(board: { period_start?: string | null }): string {
  const { today } = clockOfPlan(deviceClock(), board);
  const start = board.period_start;
  return start && start > today ? start : today;
}

/** Today's state of every repeating goal. A plan still ahead can be done early. */
export function habitDaysOf(
  board: Board,
  week: Pick<HabitWeek, 'rules' | 'checks'>,
  day: string,
): Map<string, HabitDay> {
  const clock = clockOfPlan(deviceClock(), board);
  const madeOn = localDateOf(board.created_at, clock.dayOffsetMinutes ?? clock.utcOffsetMinutes);
  return summarizeHabits(week.rules, week.checks, board, day, madeOn);
}

export interface WeekShown {
  marks: WeekMark[];
  name: string;
}

/**
 * The circles under a repeating item: Monday to Sunday, or 1, 2, 3 for so many
 * times a week. Before the plan starts it is the week of the first day.
 */
export function weekOf(
  goalId: string,
  rules: Rules,
  checks: Checks,
  board: Board,
  day: string,
): WeekShown | null {
  const own = rules.filter((rule) => rule.goal_node_id === goalId);
  const period = habitPeriod(own, board);
  if (!period) return null;
  const seen = day < period.start ? period.start : day;
  const rule = ruleOn(own, seen);
  if (!rule) return null;
  const done = new Set(
    checks.filter((check) => check.goal_node_id === goalId).map((check) => check.check_date),
  );
  const week = weekDates(seen);
  const count = week.filter((date) => done.has(date)).length;
  const name = START_COPY.today.weekName(count);
  if (rule.kind === 'weekly_count') {
    const { week_target } = habitDay(own, period, done, seen);
    const marks = Array.from({ length: Math.max(week_target ?? 0, count) }, (_, index) => ({
      text: `${index + 1}`,
      state: index < count ? ('done' as const) : ('open' as const),
    }));
    return { marks, name };
  }
  const marks = week.map((date, index): WeekMark => {
    const state = done.has(date)
      ? 'done'
      : !isScheduledOn(own, period, date)
        ? 'off'
        : date === day
          ? 'today'
          : 'open';
    return { text: '월화수목금토일'.charAt(index), state };
  });
  return { marks, name };
}

/** The same week with today's mark as it is on the screen before it is saved. */
export function withTick(
  checks: Checks,
  picks: readonly Pick<HomePick, 'goal_id' | 'kind' | 'done'>[],
  day: string,
): Checks {
  const shown = new Map(
    picks.filter((pick) => pick.kind === 'habit').map((pick) => [pick.goal_id, pick.done]),
  );
  const kept = checks.filter(
    (check) => check.check_date !== day || shown.get(check.goal_node_id) !== false,
  );
  const have = new Set(
    kept.filter((check) => check.check_date === day).map((check) => check.goal_node_id),
  );
  const added = [...shown]
    .filter(([goalId, done]) => done && !have.has(goalId))
    .map(([goal_node_id]) => ({ goal_node_id, check_date: day }));
  return [...kept, ...added];
}

/**
 * How the start of a plan is called today; null once it has begun. After
 * midnight a plan made just then counts as begun, but nobody has slept yet.
 */
export function startWordOf(
  model: Pick<HomeModel, 'day' | 'starts_on'>,
  deviceDay: string,
): StartWord | null {
  if (model.starts_on === null) return deviceDay < model.day ? 'after_sleep' : null;
  if (model.starts_on === addDays(model.day, 1)) return 'tomorrow';
  return model.starts_on.endsWith('-01-01') ? 'january' : null;
}

/** On a plan with stages an item without one was just written: it is being done. */
const isDoing = (goal: Parameters<typeof itemState>[0]) => {
  const state = itemState(goal);
  return state === 'doing' || state === null;
};

/** One line of Today: an item and the plan it belongs to. */
export interface TodayEntry extends Pick<HomePick, 'repeat' | 'time_of_day' | 'due_date'> {
  home: OpenedHome;
  pick: HomePick;
}

/** What the plan is for, in its own words. */
export const wishOf = ({ detail }: Pick<OpenedHome, 'detail'>): string =>
  detail.goals.find((goal) => goal.level === 'core' && goal.parent_goal_id === null)?.title ??
  detail.board.title;

const actionsOf = ({ detail }: OpenedHome) =>
  detail.goals.filter((goal) => goal.level === 'action');

/** What has its day on another day, and what waits in the plans. */
export function elsewhere(plans: readonly OpenedHome[]) {
  let otherDays = 0;
  let later = 0;
  for (const home of plans) {
    const listed = new Set(home.model.picks.map((pick) => pick.goal_id));
    const hidden = actionsOf(home).filter(
      (goal) => !listed.has(goal.id) && itemState(goal) !== 'done' && goal.progress_pct < 100,
    );
    const doing = home.model.chosen ? hidden.filter(isDoing).length : 0;
    otherDays += doing;
    later += hidden.length - doing;
  }
  return { otherDays, later };
}

/** Something was done before today: then this is not the first day. */
function markedBefore({ model, detail, week, logs }: OpenedHome): boolean {
  const clock = clockOfPlan(deviceClock(), detail.board);
  const offset = clock.dayOffsetMinutes ?? clock.utcOffsetMinutes;
  return (
    week.checks.some((check) => check.check_date < model.day) ||
    logs.some(
      (log) =>
        log.is_undo !== true &&
        (log.habit_checked === true || log.new_pct > log.previous_pct) &&
        localDateOf(log.logged_at, offset) < model.day,
    )
  );
}

/** The first later day with something to do, and what. */
function nextDue(plans: readonly OpenedHome[]): { weekday: number; title: string } | null {
  for (let ahead = 1; ahead <= 8; ahead += 1) {
    for (const home of plans) {
      const date = addDays(home.model.day, ahead);
      const sameWeek = weekDates(home.model.day).includes(date);
      const goal = actionsOf(home).find((item) => {
        if (!isDoing(item)) return false;
        const own = home.week.rules.filter((rule) => rule.goal_node_id === item.id);
        const period = habitPeriod(own, home.detail.board);
        if (!period || !isScheduledOn(own, period, date)) return false;
        // This week's times are done, or it would be in today's list.
        return !(sameWeek && ruleOn(own, date)?.kind === 'weekly_count');
      });
      if (goal) return { weekday: isoWeekday(date), title: goal.title };
    }
  }
  return null;
}

/**
 * The one line under the date (docs/screens/S-start-13): the first that fits.
 * `entries` are in the order shown, `done` says what is ticked on the screen,
 * `words` how the start of each plan is called while it is ahead.
 */
export function talkOf(
  plans: readonly OpenedHome[],
  words: readonly (StartWord | null)[],
  entries: readonly TodayEntry[],
  done: (entry: TodayEntry) => boolean,
): string | null {
  const { today } = START_COPY;
  const ahead = words.find((word) => word !== null) ?? null;
  if (ahead && words.every((word) => word !== null)) return today.before(ahead);
  if (entries.length > 0 && entries.every(done)) return today.allDone;
  const chosen = plans.filter((home) => home.model.chosen);
  if (entries.length === 0) {
    const actions = plans.flatMap(actionsOf);
    if (!actions.some(isDoing)) {
      const finished = actions.some((goal) => itemState(goal) === 'done');
      return finished ? today.allFinished : today.nothingChosen;
    }
    const next = nextDue(plans);
    return next ? today.restDay(next.weekday, next.title) : null;
  }
  if (ahead === 'tomorrow') return today.newPlanSoon;
  // Only a plan made here has a first day worth saying something about.
  if (chosen.length < plans.length || plans.some(markedBefore)) return null;
  if (entries.some(done)) return today.firstDayBegun;
  const first = entries.find(({ repeat }) => repeat?.kind === 'daily') ?? entries[0];
  return first ? today.justOne(first.pick.title) : null;
}

/** Whether something repeats on the first day, and that day is near enough to plan. */
export function canRemindOnFirstDay(
  model: Pick<HomeModel, 'day' | 'starts_on' | 'picks'>,
  before: StartWord | null,
): boolean {
  if (!before || !model.picks.some((pick) => pick.kind === 'habit')) return false;
  // The phone keeps a plan of seven days, today included.
  return model.starts_on === null || model.starts_on <= addDays(model.day, 6);
}
