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
import type { Board, GoalNode, GoalRepeatRule, RepeatRuleInput } from '@blueprint/shared-types';
import type { PlanRead } from '../offline/api.js';
import { START_COPY, itemRuleText, startDayLetter } from '../start/copy.js';
import type { OpenedHome } from '../today/api.js';
import { clockOfPlan, dayOffsetOf, deviceClock, type TodayClock } from '../today/clock.js';
import { homeHeadline, pickMeta } from '../today/home.js';
import type { HomeHabits, HomeModel, HomePick } from '../today/model.js';

// What the Today and Plan tabs say, as data (docs/screens/S-start-13 and 14).
// Only a default argument reads the clock.

/** The home of `TodayApi` in the shape of `readPlan`, which everything here takes. */
export const planReadOf = ({ detail, model, week, logs }: OpenedHome): PlanRead => ({
  detail,
  home: model,
  habits: { rules: week.rules, checks: week.checks },
  logs,
});

/** The day a changed or ended repeat holds from: the plan's day, or the first of one ahead. */
export function repeatFrom(
  board: { period_start?: string | null },
  clock: TodayClock = deviceClock(),
): string {
  const { today } = clockOfPlan(clock, board);
  const start = board.period_start;
  return start && start > today ? start : today;
}

/** Today's state of every repeating goal. A plan still ahead can be done early. */
export function habitDaysOf(
  board: Board,
  habits: HomeHabits,
  day: string,
  clock: TodayClock = deviceClock(),
): Map<string, HabitDay> {
  const madeOn = localDateOf(board.created_at, dayOffsetOf(clockOfPlan(clock, board)));
  return summarizeHabits(habits.rules, habits.checks, board, day, madeOn);
}

/** A stored rule in the shape that is shown and sent. */
export function ruleInput(
  rule: Pick<GoalRepeatRule, 'kind' | 'weekdays' | 'times_per_week'> | null,
): RepeatRuleInput | null {
  if (!rule) return null;
  if (rule.kind === 'weekdays') return { kind: 'weekdays', weekdays: rule.weekdays ?? [] };
  if (rule.kind === 'weekly_count') {
    return { kind: 'weekly_count', times_per_week: rule.times_per_week ?? 1 };
  }
  return { kind: 'daily' };
}

const actionsOf = ({ detail }: Pick<PlanRead, 'detail'>) =>
  detail.goals.filter((goal) => goal.level === 'action');

export const isFinished = (goal: Pick<GoalNode, 'status' | 'progress_pct'>): boolean =>
  goal.status === 'done' || goal.progress_pct >= 100;

/**
 * Being done or finished. On a plan with stages an item without one was just
 * written, so it is being done. On a plan nobody chose on: whatever was touched.
 */
export function isDoing(plan: Pick<PlanRead, 'home' | 'habits'>, goal: GoalNode): boolean {
  if (isFinished(goal)) return true;
  if (plan.home.chosen) return itemState(goal) !== 'later';
  return (
    goal.progress_pct > 0 ||
    goal.status !== 'todo' ||
    plan.habits.rules.some((rule) => rule.goal_node_id === goal.id)
  );
}

/** What the plan is for, in its own words. */
export const wishOf = ({ detail }: Pick<PlanRead, 'detail'>): string =>
  detail.goals.find((goal) => goal.level === 'core' && goal.parent_goal_id === null)?.title ??
  detail.board.title;

/**
 * How the start of a plan is called today; null once it has begun. After
 * midnight a plan made just then has begun, but nobody has slept yet.
 * `deviceDay`: `deviceClock().today`.
 */
export function startWordOf(
  home: Pick<HomeModel, 'day' | 'starts_on'>,
  deviceDay: string,
): StartWord | null {
  if (home.starts_on === null) return deviceDay < home.day ? 'after_sleep' : null;
  if (home.starts_on === addDays(home.day, 1)) return 'tomorrow';
  return home.starts_on.endsWith('-01-01') ? 'january' : null;
}

/** One line of Today: an item and the plan it belongs to. For `orderTodayItems`. */
export interface TodayEntry extends Pick<HomePick, 'repeat' | 'time_of_day' | 'due_date'> {
  plan: PlanRead;
  pick: HomePick;
}

export const entriesOf = (plans: readonly PlanRead[]): TodayEntry[] =>
  plans.flatMap((plan) =>
    plan.home.picks.map((pick) => ({
      plan,
      pick,
      repeat: pick.repeat,
      time_of_day: pick.time_of_day,
      due_date: pick.due_date,
    })),
  );

/**
 * The small lines under an item. They stay the same when it is ticked.
 * `withPlan`: there is more than one plan, so say which one it is of.
 */
export function entryLines({ plan, pick }: TodayEntry, withPlan: boolean): string[] {
  // A plan from before says what it always said: how far, or how many days are left.
  const old =
    plan.home.chosen || pick.repeat ? null : (pickMeta({ ...pick, done: false })?.text ?? null);
  return [
    old ?? itemRuleText({ ...pick, repeat: ruleInput(pick.repeat) }),
    ...(pick.week_note ? [pick.week_note] : []),
    ...(withPlan ? [wishOf(plan)] : []),
  ];
}

export interface WeekMark {
  text: string;
  state: 'done' | 'open' | 'today' | 'off';
}

export interface WeekShown {
  marks: WeekMark[];
  /** For a screen reader: the marks are one thing. */
  name: string;
}

/**
 * The circles under a repeating item: Monday to Sunday, or 1, 2, 3 for so many
 * times a week. Before the plan starts it is the week of the first day. `done`
 * is what the screen shows for today, also before it is saved. Null for
 * something done once.
 */
export function weekOf(
  { plan, pick }: Pick<TodayEntry, 'plan' | 'pick'>,
  done: boolean = pick.done,
): WeekShown | null {
  const { home, habits, detail } = plan;
  const own = habits.rules.filter((rule) => rule.goal_node_id === pick.goal_id);
  const period = habitPeriod(own, detail.board);
  if (!period) return null;
  const seen = home.day < period.start ? period.start : home.day;
  const rule = ruleOn(own, seen);
  if (!rule) return null;
  const checked = new Set(
    habits.checks
      .filter((check) => check.goal_node_id === pick.goal_id && check.check_date !== home.day)
      .map((check) => check.check_date),
  );
  if (done) checked.add(home.day);
  const week = weekDates(seen);
  const count = week.filter((date) => checked.has(date)).length;
  const name = START_COPY.today.weekName(count);
  if (rule.kind === 'weekly_count') {
    const { week_target } = habitDay(own, period, checked, seen);
    const marks = Array.from(
      { length: Math.max(week_target ?? 0, count) },
      (_, index): WeekMark => ({ text: `${index + 1}`, state: index < count ? 'done' : 'open' }),
    );
    return { marks, name };
  }
  const marks = week.map((date): WeekMark => {
    const text = startDayLetter(isoWeekday(date));
    if (checked.has(date)) return { text, state: 'done' };
    if (!isScheduledOn(own, period, date)) return { text, state: 'off' };
    return { text, state: date === home.day ? 'today' : 'open' };
  });
  return { marks, name };
}

/** The first later day with something to do, and what. */
function nextDue(plans: readonly PlanRead[]): { weekday: number; title: string } | null {
  for (let ahead = 1; ahead <= 8; ahead += 1) {
    for (const plan of plans) {
      const date = addDays(plan.home.day, ahead);
      const sameWeek = weekDates(plan.home.day).includes(date);
      const goal = actionsOf(plan).find((item) => {
        if (!isDoing(plan, item) || isFinished(item)) return false;
        const own = plan.habits.rules.filter((rule) => rule.goal_node_id === item.id);
        const period = habitPeriod(own, plan.detail.board);
        if (!period || !isScheduledOn(own, period, date)) return false;
        // This week's times are done, or it would be in today's list.
        return !(sameWeek && ruleOn(own, date)?.kind === 'weekly_count');
      });
      if (goal) return { weekday: isoWeekday(date), title: goal.title };
    }
  }
  return null;
}

/** Something was done before today: then this is not the first day. */
function markedBefore({ home, detail, habits, logs }: PlanRead, clock: TodayClock): boolean {
  const offset = dayOffsetOf(clockOfPlan(clock, detail.board));
  return (
    habits.checks.some((check) => check.check_date < home.day) ||
    logs.some(
      (log) =>
        log.is_undo !== true &&
        (log.habit_checked === true || log.new_pct > log.previous_pct) &&
        localDateOf(log.logged_at, offset) < home.day,
    )
  );
}

/**
 * What stands under the date (the table of S-start-13): the first that fits.
 * One line; two only before the start on the web, which cannot remind anyone.
 * Empty: nothing is said, and the place stays. The app's question about the
 * morning comes in place of this. `entries` are in the order shown, `done`
 * says what is ticked on the screen.
 */
export function talkOf(
  plans: readonly PlanRead[],
  entries: readonly TodayEntry[],
  done: (entry: TodayEntry) => boolean,
  { clock, platform }: { clock: TodayClock; platform: 'app' | 'web' },
): readonly string[] {
  const c = START_COPY.today;
  const words = plans.map(({ home }) => startWordOf(home, clock.today));
  const ahead = words.find((word) => word !== null) ?? null;
  if (ahead && words.every((word) => word !== null)) {
    return platform === 'web' ? [c.before(ahead), c.comeBack] : [c.before(ahead)];
  }
  if (entries.length > 0 && entries.every(done)) return [c.allDone];
  if (entries.length === 0) {
    const only = plans.length === 1 ? plans[0] : undefined;
    if (only && !only.home.chosen) {
      // A plan from before says what it always said.
      const { kind, title, help } = homeHeadline(only.home);
      if (kind === 'empty' || kind === 'complete') return help ? [title, help] : [title];
    }
    const doing = plans.flatMap((plan) => actionsOf(plan).filter((goal) => isDoing(plan, goal)));
    if (doing.length === 0) return [c.nothingChosen];
    if (doing.every(isFinished)) return [c.allFinished];
    const next = nextDue(plans);
    return next ? [c.restDay(next.weekday, next.title)] : [];
  }
  if (ahead === 'tomorrow') return [c.newPlanSoon];
  // Only a plan made here has a first day; one from before says nothing more.
  const chosen = plans.filter(({ home }) => home.chosen);
  if (chosen.length === 0 || chosen.some((plan) => markedBefore(plan, clock))) return [];
  if (entries.some((entry) => entry.plan.home.chosen && done(entry))) return [c.firstDayBegun];
  const first = entries.find(({ repeat }) => repeat?.kind === 'daily') ?? entries[0];
  return first ? [c.justOne(first.pick.title)] : [];
}

/** How many of the chosen things come on another day, and how many wait in the plan. */
export function restOf(plans: readonly PlanRead[]): { otherDays: number; inPlan: number } {
  let otherDays = 0;
  let inPlan = 0;
  for (const plan of plans) {
    const shown = new Set(plan.home.picks.map((pick) => pick.goal_id));
    const hidden = actionsOf(plan).filter((goal) => !isFinished(goal) && !shown.has(goal.id));
    const doing = plan.home.chosen ? hidden.filter((goal) => isDoing(plan, goal)).length : 0;
    otherDays += doing;
    inPlan += hidden.length - doing;
  }
  return { otherDays, inPlan };
}

/** Whether something repeats on the first day, and that day is near enough to plan. */
export function canRemindOnFirstDay(
  home: Pick<HomeModel, 'day' | 'starts_on' | 'picks'>,
  before: StartWord | null,
): boolean {
  if (!before || !home.picks.some((pick) => pick.kind === 'habit')) return false;
  // The phone keeps a plan of seven days, today included.
  return home.starts_on === null || home.starts_on <= addDays(home.day, 6);
}
