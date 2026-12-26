import {
  START_COPY,
  homeHeadline,
  itemRuleText,
  pickMeta,
  startDayLetter,
  startOfLocalDay,
  type HomePick,
  type PlanRead,
  type TodayClock,
} from '@blueprint/client';
import {
  addDays,
  habitPeriod,
  isScheduledOn,
  isoWeekday,
  itemState,
  localDateOf,
  weekDates,
  type StartWord,
} from '@blueprint/core';
import type { GoalNode, GoalRepeatRule, RepeatRuleInput } from '@blueprint/shared-types';

// What the two tabs show, as data. Nothing here reads the clock or the page.

const actionsOf = ({ detail }: PlanRead) => detail.goals.filter((goal) => goal.level === 'action');
const isDone = (goal: GoalNode) => goal.status === 'done';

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

/** Being done or finished. On a plan nobody chose on: whatever was touched. */
export function isDoing(plan: PlanRead, goal: GoalNode): boolean {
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

/** When a plan that has not begun starts; null once it has. */
export function startWordOf({ home, detail }: PlanRead, clock: TodayClock): StartWord | null {
  const start = detail.board.period_start;
  if (home.starts_on) {
    if (home.starts_on === addDays(home.day, 1)) return 'tomorrow';
    return home.starts_on.endsWith('-01-01') ? 'january' : null;
  }
  // Made after midnight: it has its start day already, the morning has not come.
  const night = clock.today < localDateOf(clock.now, clock.utcOffsetMinutes);
  return night && start === home.day ? 'after_sleep' : null;
}

export interface TodayEntry {
  plan: PlanRead;
  pick: HomePick;
  repeat: HomePick['repeat'];
  time_of_day: HomePick['time_of_day'];
  due_date: string | null;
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

/** The small lines under an item. They stay the same when it is ticked. */
export function entryLines({ plan, pick }: TodayEntry, withPlan: boolean): string[] {
  const rule = itemRuleText({ ...pick, repeat: ruleInput(pick.repeat) });
  // A plan from before says what it always said: how far, or how many days are left.
  const old =
    plan.home.chosen || pick.repeat ? null : (pickMeta({ ...pick, done: false })?.text ?? null);
  return [
    old ?? rule,
    ...(pick.week_note ? [pick.week_note] : []),
    ...(withPlan ? [wishOf(plan)] : []),
  ];
}

type Mark = { text: string; state: 'done' | 'open' | 'today' | 'off' };

/**
 * The week of something that repeats: its days, or how many times. `done` is
 * what the screen shows for today, also before it is saved. Null for a thing
 * done once.
 */
export function weekOf({ plan, pick }: TodayEntry, done: boolean): Mark[] | null {
  if (!pick.repeat) return null;
  const { home, habits, detail } = plan;
  if (pick.habit_week) {
    const { target } = pick.habit_week;
    const count = pick.habit_week.done + (done === pick.done ? 0 : done ? 1 : -1);
    return Array.from({ length: target }, (_, index) => ({
      text: `${index + 1}`,
      state: index < count ? 'done' : 'open',
    }));
  }
  const rules = habits.rules.filter((rule) => rule.goal_node_id === pick.goal_id);
  const period = habitPeriod(rules, detail.board);
  const checked = new Set(
    habits.checks
      .filter((check) => check.goal_node_id === pick.goal_id && check.check_date !== home.day)
      .map((check) => check.check_date),
  );
  if (done) checked.add(home.day);
  return weekDates(home.starts_on ?? home.day).map((date): Mark => {
    const text = startDayLetter(isoWeekday(date));
    if (checked.has(date)) return { text, state: 'done' };
    if (!period || !isScheduledOn(rules, period, date)) return { text, state: 'off' };
    return { text, state: date === home.day ? 'today' : 'open' };
  });
}

/** The first later day with something to do, and what. */
function nextDue(plans: readonly PlanRead[]): { weekday: number; title: string } | null {
  for (let ahead = 1; ahead <= 8; ahead += 1) {
    for (const plan of plans) {
      const date = addDays(plan.home.day, ahead);
      const sameWeek = weekDates(plan.home.day).includes(date);
      const goal = actionsOf(plan).find((item) => {
        if (!isDoing(plan, item) || isDone(item)) return false;
        const rules = plan.habits.rules.filter((rule) => rule.goal_node_id === item.id);
        const period = habitPeriod(rules, plan.detail.board);
        if (!period || !isScheduledOn(rules, period, date)) return false;
        // This week's times are done, or it would be in today's list.
        return !(sameWeek && rules.at(-1)?.kind === 'weekly_count');
      });
      if (goal) return { weekday: isoWeekday(date), title: goal.title };
    }
  }
  return null;
}

/** Something was done before today: then this is not the first day. */
const markedBefore = (plan: PlanRead, clock: TodayClock) => {
  const dayStart = Date.parse(startOfLocalDay({ ...clock, today: plan.home.day }));
  return plan.logs.some(
    (log) =>
      Date.parse(log.logged_at) < dayStart &&
      !log.is_undo &&
      (log.habit_checked === true || log.new_pct > log.previous_pct),
  );
};

/**
 * The one line under the date (S-start-13): the first of the table that fits.
 * `done` says what is ticked on screen; `entries` are in the order shown.
 */
export function talkOf(
  plans: readonly PlanRead[],
  entries: readonly TodayEntry[],
  done: (entry: TodayEntry) => boolean,
  clock: TodayClock,
): readonly string[] {
  const c = START_COPY.today;
  const words = plans.map((plan) => startWordOf(plan, clock));
  const begun = plans.filter((_, index) => words[index] === null);
  const when = words.find((word) => word !== null) ?? null;
  if (when && begun.length === 0) {
    // "Tomorrow morning" is not when a plan for January begins.
    return when === 'january' ? [c.before(when)] : [c.before(when), c.comeBack];
  }
  if (entries.length > 0 && entries.every(done)) return [c.allDone];
  const single = plans.length === 1 ? plans[0] : undefined;
  if (single && !single.home.chosen && entries.length === 0) {
    const { kind, title, help } = homeHeadline(single.home);
    if (kind === 'empty' || kind === 'complete') return help ? [title, help] : [title];
  }
  const doing = plans.flatMap((plan) => actionsOf(plan).filter((goal) => isDoing(plan, goal)));
  if (doing.length === 0 && entries.length === 0) return [c.nothingChosen];
  if (entries.length === 0) {
    if (doing.every(isDone)) return [c.allFinished];
    const next = nextDue(plans);
    return next ? [c.restDay(next.weekday, next.title)] : [];
  }
  if (when === 'tomorrow') return [c.newPlanSoon];
  if (plans.some((plan) => markedBefore(plan, clock))) return [];
  // An older plan may have been under way for long: only its percents tell.
  if (entries.some(done)) return plans.every((plan) => plan.home.chosen) ? [c.firstDayBegun] : [];
  if (doing.some((goal) => goal.progress_pct > 0)) return [];
  const first = entries.find(({ repeat }) => repeat?.kind === 'daily') ?? entries[0];
  return first ? [c.justOne(first.pick.title)] : [];
}

/** How many of the chosen things come on another day, and how many wait in the plan. */
export function restOf(plans: readonly PlanRead[]): { otherDays: number; inPlan: number } {
  let otherDays = 0;
  let inPlan = 0;
  for (const plan of plans) {
    const shown = new Set(plan.home.picks.map((pick) => pick.goal_id));
    const hidden = actionsOf(plan).filter((goal) => !isDone(goal) && !shown.has(goal.id));
    if (!plan.home.chosen) inPlan += hidden.length;
    else {
      otherDays += hidden.filter((goal) => itemState(goal) !== 'later').length;
      inPlan += hidden.filter((goal) => itemState(goal) === 'later').length;
    }
  }
  return { otherDays, inPlan };
}
