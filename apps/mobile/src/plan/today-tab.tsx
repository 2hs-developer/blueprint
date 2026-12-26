import {
  COPY,
  START_COPY,
  homeHeadline,
  itemRuleText,
  pickMeta,
  spacing,
  spacingFine,
  type HomePick,
  type OpenedHome,
} from '@blueprint/client';
import { isoWeekday, orderTodayItems, type StartWord } from '@blueprint/core';
import type { ReactNode } from 'react';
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
import { elsewhere, talkOf, weekOf, wishOf, withTick, type TodayEntry } from './days';

const { today: SAYS, plan: PLAN } = START_COPY;
const GROUP_NAMES = {
  due_soon: SAYS.groups.due,
  morning: SAYS.groups.morning,
  any: SAYS.groups.any,
  evening: SAYS.groups.evening,
};

/** What stands under the name of an item. */
function smallOf(pick: HomePick, chosen: boolean): string[] {
  const lines: string[] = [];
  if (chosen || pick.repeat) {
    lines.push(
      itemRuleText({
        repeat: ruleOfPick(pick),
        time_of_day: pick.time_of_day,
        due_date: pick.due_date,
      }),
    );
  }
  // A plan from before says why the item is here: nobody picked it.
  const meta = pick.repeat ? null : pickMeta(pick);
  if (!chosen && meta) lines.push(meta.text);
  if (!chosen && lines.length === 0) lines.push(pick.area_title ?? pick.reason_text);
  if (pick.week_note) lines.push(pick.week_note);
  return lines;
}

function ruleOfPick({ repeat }: HomePick): Parameters<typeof itemRuleText>[0]['repeat'] {
  if (!repeat) return null;
  if (repeat.kind === 'daily') return { kind: 'daily' };
  return repeat.kind === 'weekdays'
    ? { kind: 'weekdays', weekdays: repeat.weekdays ?? [] }
    : { kind: 'weekly_count', times_per_week: repeat.times_per_week ?? 1 };
}

const sayAll = () => true;
const sayNone = () => false;

/**
 * S-start-13: what there is to do today in every plan that is on. The picks of
 * `plans` are as they are on the screen, saved or not.
 */
export function TodayTab({
  plans,
  words,
  alarm,
  notice,
  tabs,
  onToggle,
  onOpen,
  onWrite,
  onNew,
  onSettings,
}: {
  plans: readonly OpenedHome[];
  /** How the start of each plan is called while it is ahead. */
  words: readonly (StartWord | null)[];
  /** The question about the morning, or what became of it. */
  alarm: { text: string; onYes?: () => void; onNo?: () => void } | null;
  notice: ReactNode;
  tabs: ReactNode;
  onToggle(home: OpenedHome, pick: HomePick): void;
  onOpen(home: OpenedHome, pick: HomePick): void;
  onWrite(): void;
  onNew(): void;
  onSettings(): void;
}) {
  const day = plans.reduce((latest, { model }) => (model.day > latest ? model.day : latest), '');
  const { grouped, groups } = orderTodayItems(
    plans.flatMap((home) =>
      home.model.picks.map((pick): TodayEntry => ({
        home,
        pick,
        repeat: pick.repeat,
        time_of_day: pick.time_of_day,
        due_date: pick.due_date,
      })),
    ),
    day,
  );
  const entries = groups.flatMap((group) => group.items);
  const isDone = ({ pick }: TodayEntry) => pick.done;
  const only = plans.length === 1 ? plans[0] : undefined;
  // Without anything to do, a plan from before says what it always said.
  const headline = only && !only.model.chosen ? homeHeadline(only.model) : null;
  const old = headline && (headline.kind === 'complete' || entries.length === 0) ? headline : null;
  const talk = talkOf(plans, words, entries, isDone);
  // The longest line that a tick can bring keeps its room.
  const reserve = [
    talk,
    ...[sayNone, (entry: TodayEntry) => entry === entries[0], sayAll].map((done) =>
      talkOf(plans, words, entries, done),
    ),
  ].reduce<string>((longest, line) => (line && line.length > longest.length ? line : longest), '');
  const rest = elsewhere(plans);
  const card = (items: readonly TodayEntry[]) => (
    <Card>
      {items.map((entry, index) => {
        const { home, pick } = entry;
        const { week, detail, model } = home;
        const checks = withTick(week.checks, model.picks, model.day);
        return (
          <TodayItem
            key={pick.goal_id}
            first={index === 0}
            title={pick.title}
            small={[...smallOf(pick, model.chosen), ...(plans.length > 1 ? [wishOf(home)] : [])]}
            done={pick.done}
            week={weekOf(pick.goal_id, week.rules, checks, detail.board, model.day) ?? undefined}
            onToggle={() => onToggle(home, pick)}
            onOpen={() => onOpen(home, pick)}
          />
        );
      })}
    </Card>
  );
  return (
    <Screen
      tabs={tabs}
      buttons={
        old?.kind === 'empty' ? (
          <MainButton onPress={onWrite}>{COPY.home.writeGoals}</MainButton>
        ) : old?.kind === 'complete' ? (
          <MainButton onPress={onNew}>{COPY.home.newPlan}</MainButton>
        ) : undefined
      }
    >
      <TitleRow action={<IconButton icon="settings" name={PLAN.settings} onPress={onSettings} />}>
        {SAYS.date(day, isoWeekday(day))}
      </TitleRow>
      {notice}
      {old && !alarm ? (
        <>
          <TalkLine>{old.title}</TalkLine>
          {'help' in old && old.help ? <Text tone="muted">{old.help}</Text> : null}
        </>
      ) : (
        <TalkLine reserve={alarm ? undefined : reserve}>{alarm?.text ?? talk ?? ''}</TalkLine>
      )}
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
      {rest.otherDays > 0 ? (
        <Text center tone="muted" top={spacing.md}>
          {SAYS.onOtherDays(rest.otherDays)}
        </Text>
      ) : null}
      {rest.later > 0 ? (
        <Text center tone="muted" top={rest.otherDays > 0 ? 0 : spacing.md}>
          {SAYS.othersInPlan(rest.later)}
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: -spacing.sm,
    marginBottom: spacingFine.roomy,
  },
});
