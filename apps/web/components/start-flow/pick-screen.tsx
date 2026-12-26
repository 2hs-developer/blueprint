'use client';

import {
  START_COPY,
  itemRuleText,
  pickedOf,
  samePicks,
  startWords,
  type OpenPlan,
  type Period,
} from '@blueprint/client';
import { dueWithin, planItems } from '@blueprint/core';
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

/** S-start-11, also for a plan written by hand (no first group then). */
export function PickScreen({
  plan,
  draft,
  onPicks,
  period,
  busy,
  error,
  onStart,
  onBack,
}: {
  plan: OpenPlan;
  /** The same with the dates of this start. */
  draft: PlanDraft;
  onPicks(picks: string[]): void;
  period: Period;
  busy: boolean;
  error: string | null;
  onStart(): void;
  onBack(): void;
}) {
  const [said, setSaid] = useState('');
  const { picks } = plan;
  // Lines written by hand have no first group: nobody else chose there.
  const starters = plan.source === 'ai' ? plan.starters : [];
  const items = planItems(draft);
  const picked = pickedOf(draft, picks);
  const first = starters.flatMap((id) => items.find((item) => item.id === id) ?? []);
  const changed = first.length > 0 && !samePicks(picks, starters);
  const note = picked.length > 0 ? startWords(plan, draft, period, false).note : null;

  const row = (item: PlanItem) => {
    const on = picks.includes(item.id);
    return (
      <Row
        key={item.id}
        size="tight"
        disabled={busy}
        small={itemRuleText({ ...item, due_date: dueWithin(item.due_date, period.end_day) })}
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
