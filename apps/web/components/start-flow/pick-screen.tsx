'use client';

import { START_COPY, itemRuleText } from '@blueprint/client';
import {
  dueWithin,
  isoWeekday,
  planItems,
  summarizeStartDay,
  type StartChoice,
} from '@blueprint/core';
import type { PlanDraft, PlanItem } from '@blueprint/shared-types';
import { useState } from 'react';
import {
  ButtonArea,
  Card,
  ErrorText,
  GroupTitle,
  MainButton,
  Row,
  Screen,
  Text,
  TextButton,
  Title,
  TopRow,
} from '../start';

const c = START_COPY.pick;

/** "내일은 쉬는 날이에요. 첫날은 월요일이에요." or null. */
export function restLineOf(picked: readonly PlanItem[], choice: StartChoice): string | null {
  const { rest_first, first_day } = summarizeStartDay(picked, choice.start_day);
  return rest_first && picked.length > 0
    ? START_COPY.three.restFirst(choice.word, isoWeekday(first_day))
    : null;
}

/** S-start-11, also for a plan written by hand (no first group then). */
export function PickScreen({
  draft,
  picks,
  onPicks,
  choice,
  busy,
  error,
  onStart,
  onBack,
}: {
  draft: PlanDraft;
  picks: readonly string[];
  onPicks(picks: string[]): void;
  choice: StartChoice;
  busy: boolean;
  error: string | null;
  onStart(): void;
  onBack(): void;
}) {
  const [said, setSaid] = useState('');
  const { starters } = draft;
  const items = planItems(draft);
  const picked = items.filter(({ id }) => picks.includes(id));
  const first = starters.flatMap((id) => items.find((item) => item.id === id) ?? []);
  const changed =
    first.length > 0 &&
    (picked.length !== first.length || first.some(({ id }) => !picks.includes(id)));
  const { due_count } = summarizeStartDay(picked, choice.start_day);
  const load = c.load(choice.word, due_count);
  const note =
    due_count >= 20 ? load : (restLineOf(picked, choice) ?? (picked.length ? load : null));

  const row = (item: PlanItem) => {
    const on = picks.includes(item.id);
    return (
      <Row
        key={item.id}
        size="tight"
        disabled={busy}
        small={itemRuleText({ ...item, due_date: dueWithin(item.due_date, choice.end_day) })}
        checked={on}
        onClick={() => {
          const next = on ? picks.filter((id) => id !== item.id) : [...picks, item.id];
          onPicks(next);
          setSaid(c.saidPicked(next.length));
        }}
      >
        {item.title}
      </Row>
    );
  };

  return (
    <Screen
      top={<TopRow onBack={onBack} />}
      buttons={
        <ButtonArea
          endsWithText={changed}
          note={
            note || error ? (
              <>
                {note ? <Text center>{note}</Text> : null}
                {error ? <ErrorText top={note ? 12 : 0}>{error}</ErrorText> : null}
              </>
            ) : null
          }
        >
          <MainButton disabled={picked.length === 0} busy={busy} onClick={onStart}>
            {busy ? c.busy : c.submit(picked.length)}
          </MainButton>
          {changed ? (
            <TextButton
              disabled={busy}
              onClick={() => {
                onPicks([...starters]);
                setSaid(c.saidReset);
              }}
            >
              {c.reset}
            </TextButton>
          ) : null}
        </ButtonArea>
      }
    >
      <Title help={c.help}>{first.length ? c.title : c.titleOwn}</Title>
      {first.length > 0 ? (
        <>
          <GroupTitle>{c.aiGroup}</GroupTitle>
          <Card>{first.map(row)}</Card>
        </>
      ) : null}
      {draft.areas.map((area, index) => {
        const rest = area.items.filter(({ id }) => !starters.includes(id));
        return rest.length > 0 ? (
          <section key={index}>
            <GroupTitle>{area.title}</GroupTitle>
            <Card>{rest.map(row)}</Card>
          </section>
        ) : null;
      })}
      <p className="sr-only" role="status">
        {said}
      </p>
    </Screen>
  );
}
