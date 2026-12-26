import { START_COPY, spacing, spacingFine } from '@blueprint/client';
import { dueWithin } from '@blueprint/core';
import type { PlanItem } from '@blueprint/shared-types';
import { useState } from 'react';
import { ItemFields } from '../plan/item-fields';
import {
  changesOf,
  dateOf,
  daysInMonth,
  formOf,
  itemOf,
  partsOf,
  titleErrorOf,
} from '../plan/item-form';
import { Chips, DateSelects, Sheet, Text, TextButton } from '../start';
import { cutByEnd } from './model';
import type { Flow } from './use-flow';

const { edit: EDIT, period: PERIOD } = START_COPY;

/**
 * S-start-16 before the start: nothing is saved here, `onDone` gets the item.
 * Give it the item's id as `key`, so that another item starts from its own.
 */
export function DraftItemSheet({
  item,
  startDay,
  endDay,
  fixedName,
  onDone,
  onSwap,
}: {
  item: PlanItem;
  startDay: string;
  endDay: string;
  /** Written in the text field of the list: it is changed there. */
  fixedName?: boolean;
  /** Null: nothing was changed. */
  onDone(item: PlanItem | null): void;
  /** Another item of the same area in its place; left out when there is none. */
  onSwap?: () => void;
}) {
  const [read] = useState(() => formOf({ ...item, due_date: dueWithin(item.due_date, endDay) }));
  const [form, setForm] = useState(read);
  const [noWeekday, setNoWeekday] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function finish() {
    const wrong = fixedName ? null : titleErrorOf(form.title, read.title);
    if (wrong) return setError(wrong);
    if (form.often === read.often && changesOf(read, form).length === 0) return onDone(null);
    const next = itemOf(item, form);
    // Shown as the last day only because the plan ends sooner: the wish stays.
    onDone(form.due_date === read.due_date ? { ...next, due_date: item.due_date } : next);
  }

  return (
    <Sheet open done title={EDIT.title} onClose={finish}>
      <ItemFields
        form={form}
        before={read.title}
        startDay={startDay}
        endDay={endDay}
        name={fixedName ? 'text' : 'field'}
        error={error}
        noWeekday={noWeekday}
        onChange={(next) => {
          setNoWeekday(next === null);
          if (next) setForm(next);
        }}
        onTitle={(title) => {
          setError(null);
          setForm({ ...form, title });
        }}
        onDone={finish}
      />
      {onSwap ? (
        <TextButton start top={spacingFine.snug} onPress={onSwap}>
          {EDIT.swap}
        </TextButton>
      ) : null}
    </Sheet>
  );
}

/** S-start-18. What is chosen counts at once. */
export function PeriodSheet({ plan, onClose }: { plan: Flow['plan']; onClose(): void }) {
  const { period, draft } = plan;
  if (!period || !draft) return null;
  const { start_day, end_day } = period;
  const end = partsOf(end_day);
  const moved = cutByEnd(draft, end_day);
  const usual = plan.usualStart;
  return (
    <Sheet open done title={PERIOD.title} onClose={onClose}>
      {period.january ? (
        <Chips
          columns={2}
          name={PERIOD.title}
          items={[
            {
              key: 'now',
              text: PERIOD.fromNow(usual === 'today' ? 'today' : 'tomorrow'),
              selected: !plan.january,
              onPress: () => plan.setJanuary(false),
            },
            {
              key: 'january',
              text: PERIOD.fromNewYear,
              selected: plan.january,
              onPress: () => plan.setJanuary(true),
            },
          ]}
        />
      ) : null}
      <Text small top={period.january ? spacing.lg : 0}>
        {PERIOD.lastDay}
      </Text>
      <DateSelects
        top={spacing.sm}
        month={end.month}
        day={end.day}
        daysInMonth={daysInMonth(end.year, end.month)}
        onChange={(month, day) => {
          const picked = dateOf(end.year, month, day);
          plan.setDraft({ ...draft, end_day: picked < start_day ? start_day : picked });
        }}
      />
      {moved > 0 ? (
        <Text small top={spacing.sm} accessibilityLiveRegion="polite">
          {PERIOD.moved(moved)}
        </Text>
      ) : null}
    </Sheet>
  );
}
