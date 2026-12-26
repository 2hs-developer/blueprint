'use client';

import {
  PLAN_WORDS,
  START_COPY,
  entriesOf,
  entryLines,
  isFinished,
  restOf,
  talkOf,
  weekOf,
  type GoalShown,
  type HomePick,
  type PlanRead,
  type TodayClock,
  type TodayEntry,
} from '@blueprint/client';
import { isoWeekday, orderTodayItems, type TodayGroup } from '@blueprint/core';
import { useMemo, type ReactNode, useState } from 'react';
import { OfflineLine } from '../offline-line';
import {
  Card,
  GroupTitle,
  IconButton,
  Lines,
  MainButton,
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

/** A sentence of the older home still says "보드" (`homeHeadline`). */
const sayPlan = (line: string) => line.replace('보드에', '계획에');

/** Also a plan with few items, which is far from 100% of its 73 places. */
const isAllFinished = ({ detail }: PlanRead) => {
  const actions = detail.goals.filter(({ level }) => level === 'action');
  return actions.length > 0 && actions.every(isFinished);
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
  onNew,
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
  onNew(): void;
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
  const talkWith = (done: (entry: TodayEntry) => boolean) =>
    talkOf(plans, entries, done, { clock, platform: 'web' }).map(sayPlan);
  const talk = talkWith(isDone);
  // A line that is there on opening keeps its place and its room. One that a
  // tick brings comes below the list, so nothing moves under the finger.
  const [onTop] = useState(talk.length > 0);
  // Nothing is left in any plan: the next thing to do is another one.
  const complete =
    entries.every(isDone) &&
    (talk[0] === c.allFinished || (plans.length > 0 && plans.every(isAllFinished)));
  // The longest line that one more tick can bring keeps its room.
  const next = [entries.slice(0, 1), entries].map((ticked) =>
    talkWith((entry) => ticked.includes(entry)),
  );
  const reserve = [talk, talkWith(() => false), ...next]
    .filter((lines) => lines.length === 1)
    .map(([line = '']) => line)
    .sort((a, b) => b.length - a.length)[0];
  const rest = restOf(plans);

  const row = (entry: TodayEntry) => {
    const { plan, pick } = entry;
    const done = isDone(entry);
    const week = weekOf(entry, done) ?? undefined;
    return (
      <TodayItem
        key={pick.goal_id}
        title={pick.title}
        small={entryLines(entry, plans.length > 1)}
        done={done}
        onToggle={() => onToggle(plan, pick, !done)}
        onOpen={() => onOpen(plan, { id: pick.goal_id })}
        week={week}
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
      {onTop ? (
        <TalkLine reserve={talk.length > 1 ? undefined : reserve}>
          <Lines lines={talk} />
        </TalkLine>
      ) : (
        <div className="st-no-talk" />
      )}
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
      {onTop ? null : (
        <div role="status">
          {talk.length > 0 ? (
            <Text center top={16}>
              <Lines lines={talk} />
            </Text>
          ) : null}
        </div>
      )}
      {complete ? (
        <MainButton top={16} onClick={onNew}>
          {PLAN_WORDS.newPlan}
        </MainButton>
      ) : null}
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
