'use client';

import {
  START_COPY,
  type GoalShown,
  type HomePick,
  type PlanRead,
  type TodayClock,
} from '@blueprint/client';
import { isoWeekday, orderTodayItems, type TodayGroup } from '@blueprint/core';
import { useMemo, type ReactNode } from 'react';
import {
  entriesOf,
  entryLines,
  restOf,
  talkOf,
  weekOf,
  type TodayEntry,
} from '../../lib/plan-items';
import { OfflineLine } from '../offline-line';
import {
  Card,
  GroupTitle,
  IconButton,
  Lines,
  Screen,
  TalkLine,
  Text,
  TitleRow,
  TodayItem,
} from '../start';

const c = START_COPY.today;
const GROUP_NAMES: Record<TodayGroup, string> = {
  due_soon: c.groups.due,
  morning: c.groups.morning,
  any: c.groups.any,
  evening: c.groups.evening,
};

/** S-start-13: what there is to do today, in all plans that are on. */
export function TodayTab({
  plans,
  clock,
  pending,
  failed,
  onRetry,
  tabs,
  onSettings,
  onToggle,
  onOpen,
}: {
  plans: readonly PlanRead[];
  clock: TodayClock;
  /** Ticks that are still being saved. */
  pending: ReadonlyMap<string, GoalShown>;
  failed: boolean;
  onRetry(): Promise<void>;
  tabs: ReactNode;
  onSettings(): void;
  onToggle(plan: PlanRead, pick: HomePick, done: boolean): void;
  onOpen(plan: PlanRead, goal: { id: string }): void;
}) {
  const day = plans.reduce(
    (latest, { home }) => (home.day > latest ? home.day : latest),
    clock.today,
  );
  const { grouped, groups } = useMemo(() => orderTodayItems(entriesOf(plans), day), [plans, day]);
  const entries = groups.flatMap(({ items }) => items);
  const isDone = ({ pick }: TodayEntry) => pending.get(pick.goal_id)?.done ?? pick.done;
  const talk = talkOf(plans, entries, isDone, clock);
  // The longest line that one more tick can bring keeps its room.
  const next = [entries.slice(0, 1), entries].map((ticked) =>
    talkOf(plans, entries, (entry) => ticked.includes(entry), clock),
  );
  const reserve = [talk, talkOf(plans, entries, () => false, clock), ...next]
    .filter((lines) => lines.length === 1)
    .map(([line = '']) => line)
    .sort((a, b) => b.length - a.length)[0];
  const rest = restOf(plans);

  const row = (entry: TodayEntry) => {
    const { plan, pick } = entry;
    const done = isDone(entry);
    const marks = weekOf(entry, done);
    return (
      <TodayItem
        key={pick.goal_id}
        title={pick.title}
        small={entryLines(entry, plans.length > 1)}
        done={done}
        onToggle={() => onToggle(plan, pick, !done)}
        onOpen={() => onOpen(plan, { id: pick.goal_id })}
        week={
          marks
            ? { marks, name: c.weekName(marks.filter(({ state }) => state === 'done').length) }
            : undefined
        }
      />
    );
  };

  return (
    <Screen tabs={tabs}>
      <TitleRow
        action={<IconButton icon="settings" name={START_COPY.plan.settings} onClick={onSettings} />}
      >
        {c.date(day, isoWeekday(day))}
      </TitleRow>
      <TalkLine reserve={talk.length > 1 ? undefined : reserve}>
        <Lines lines={talk} />
      </TalkLine>
      <div className="st-status">
        <OfflineLine failed={failed} onRetry={onRetry} />
      </div>
      {grouped
        ? groups.map(({ group, items }) => (
            <section key={group}>
              <GroupTitle>{GROUP_NAMES[group]}</GroupTitle>
              <Card>{items.map(row)}</Card>
            </section>
          ))
        : entries.length > 0 && <Card>{entries.map(row)}</Card>}
      {rest.otherDays + rest.inPlan > 0 ? (
        <Text tone="muted" center top={16}>
          <Lines
            lines={[
              ...(rest.otherDays > 0 ? [c.onOtherDays(rest.otherDays)] : []),
              ...(rest.inPlan > 0 ? [c.othersInPlan(rest.inPlan)] : []),
            ]}
          />
        </Text>
      ) : null}
    </Screen>
  );
}
