import {
  COPY,
  PLAN_WORDS,
  START_COPY,
  deviceClock,
  entriesOf,
  entryLines,
  homeHeadline,
  restOf,
  spacing,
  spacingFine,
  talkOf,
  weekOf,
  type HomePick,
  type PlanRead,
  type TodayEntry,
} from '@blueprint/client';
import { isoWeekday, orderTodayItems } from '@blueprint/core';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Card,
  Chip,
  GroupTitle,
  IconButton,
  MainButton,
  Screen,
  TalkLine,
  Text,
  TitleRow,
  TodayItem,
} from '../start';
import { isOver, overText } from './words';

const { today: SAYS, plan: PLAN } = START_COPY;
const GROUP_NAMES = {
  due_soon: SAYS.groups.due,
  morning: SAYS.groups.morning,
  any: SAYS.groups.any,
  evening: SAYS.groups.evening,
};

/** What stands under the name of an item. A date that has passed says so. */
function smallOf(entry: TodayEntry, withPlan: boolean): string[] {
  const lines = entryLines(entry, withPlan);
  const { pick, plan } = entry;
  return isOver(pick, plan.home.day) ? [overText(pick.due_date!), ...lines.slice(1)] : lines;
}

const sayAll = () => true;
const sayNone = () => false;

/**
 * S-start-13: what there is to do today in every plan that is on. The picks of
 * `plans` are as they are on the screen, saved or not.
 */
export function TodayTab({
  plans,
  alarm,
  notice,
  tabs,
  onToggle,
  onOpen,
  onWrite,
  onNew,
  onSettings,
}: {
  plans: readonly PlanRead[];
  /** The question about the morning, or what became of it. */
  alarm: { text: string; onYes?: () => void; onNo?: () => void } | null;
  notice: ReactNode;
  tabs: ReactNode;
  onToggle(plan: PlanRead, pick: HomePick): void;
  onOpen(plan: PlanRead, pick: HomePick): void;
  onWrite(): void;
  onNew(): void;
  onSettings(): void;
}) {
  const clock = deviceClock();
  const day = plans.reduce(
    (latest, { home }) => (home.day > latest ? home.day : latest),
    clock.today,
  );
  const { grouped, groups } = orderTodayItems(entriesOf(plans), day);
  const entries = groups.flatMap((group) => group.items);
  const talk = (done: (entry: TodayEntry) => boolean) =>
    talkOf(plans, entries, done, { clock, platform: 'app' });
  const [line = '', ...more] = talk(({ pick }) => pick.done);
  // The longest line that a tick can bring keeps its room.
  const reserve = [sayNone, (entry: TodayEntry) => entry === entries[0], sayAll]
    .map((done) => talk(done)[0] ?? '')
    .reduce((longest, one) => (one.length > longest.length ? one : longest), line);
  // A line that is there on opening keeps its place and its room. One that a
  // tick brings comes below the list, so nothing moves under the finger.
  const [onTop, setOnTop] = useState(line !== '');
  if (alarm && !onTop) setOnTop(true);
  // Without anything to do, a plan from before also offers what comes next.
  const only = plans.length === 1 && entries.length === 0 ? plans[0] : undefined;
  const next = only && !only.home.chosen ? homeHeadline(only.home).kind : null;
  const rest = restOf(plans);
  const card = (items: readonly TodayEntry[]) => (
    <Card>
      {items.map((entry, index) => {
        const { plan, pick } = entry;
        return (
          <TodayItem
            key={pick.goal_id}
            first={index === 0}
            title={pick.title}
            small={smallOf(entry, plans.length > 1)}
            done={pick.done}
            week={weekOf(entry) ?? undefined}
            onToggle={() => onToggle(plan, pick)}
            onOpen={() => onOpen(plan, pick)}
          />
        );
      })}
    </Card>
  );
  return (
    <Screen
      tabs={tabs}
      buttons={
        next === 'empty' ? (
          <MainButton onPress={onWrite}>{COPY.home.writeGoals}</MainButton>
        ) : next === 'complete' ? (
          <MainButton onPress={onNew}>{PLAN_WORDS.newPlan}</MainButton>
        ) : undefined
      }
    >
      <TitleRow action={<IconButton icon="settings" name={PLAN.settings} onPress={onSettings} />}>
        {SAYS.date(day, isoWeekday(day))}
      </TitleRow>
      {notice}
      {onTop ? (
        <TalkLine reserve={alarm ? undefined : reserve}>{alarm?.text ?? line}</TalkLine>
      ) : (
        <View style={styles.noLine} />
      )}
      {alarm || !onTop
        ? null
        : more.map((text) => (
            <Text key={text} tone="muted">
              {text}
            </Text>
          ))}
      {alarm?.onYes ? (
        <View style={styles.chips}>
          <Chip accent onPress={alarm.onYes}>
            {SAYS.alarmYes}
          </Chip>
          <Chip onPress={alarm.onNo}>{SAYS.alarmNo}</Chip>
        </View>
      ) : null}
      {grouped
        ? groups.map(({ group, items }) => (
            <View key={group}>
              <GroupTitle>{GROUP_NAMES[group]}</GroupTitle>
              {card(items)}
            </View>
          ))
        : entries.length > 0
          ? card(entries)
          : null}
      {onTop ? null : (
        <View accessibilityLiveRegion="polite">
          {[line, ...more].filter(Boolean).map((text, index) => (
            <Text key={text} center top={index === 0 ? spacing.md : 0}>
              {text}
            </Text>
          ))}
        </View>
      )}
      {rest.otherDays > 0 ? (
        <Text center tone="muted" top={spacing.md}>
          {SAYS.onOtherDays(rest.otherDays)}
        </Text>
      ) : null}
      {rest.inPlan > 0 ? (
        <Text center tone="muted" top={rest.otherDays > 0 ? 0 : spacing.md}>
          {SAYS.othersInPlan(rest.inPlan)}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  noLine: { height: spacing.md },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: -spacing.sm,
    marginBottom: spacingFine.roomy,
  },
});
