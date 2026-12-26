'use client';

import { START_COPY, startDayLetter } from '@blueprint/client';
import { addDays, dueFromStart, dueWithin } from '@blueprint/core';
import type { PlanItem, RepeatRuleInput, TimeOfDay } from '@blueprint/shared-types';
import { useState } from 'react';
import { Chip, Chips, CircleButtons, DateSelects, ErrorText, MultilineField, Text } from '../start';

export type ItemValue = Pick<PlanItem, 'title' | 'repeat' | 'time_of_day' | 'due_date' | 'ask'>;

/** A name may be this long; a longer one that was already there may stay. */
export const ITEM_NAME_MAX = 40;
/** The first date offered, so many days after the start. */
const DUE_AFTER_DAYS = 30;
const DEFAULT_WEEKDAYS = [1, 3, 5];
const DEFAULT_TIMES = 3;

/** Why a name cannot be kept, or null. */
export function nameProblem(value: string, before: string): string | null {
  const name = value.trim();
  if (!name) return START_COPY.edit.nameEmpty;
  return name.length > Math.max(ITEM_NAME_MAX, before.length) ? START_COPY.edit.nameLong : null;
}

export const daysInMonth = (year: number, month: number) =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const pad = (value: number) => String(value).padStart(2, '0');
/** A day that the month does not have becomes its last one. */
export const dateOf = (year: number, month: number, day: number) =>
  `${year}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;

type Often = keyof typeof START_COPY.edit.often;
const oftenOf = (repeat: RepeatRuleInput | null): Often =>
  !repeat
    ? 'once'
    : repeat.kind === 'daily'
      ? 'daily'
      : repeat.kind === 'weekdays'
        ? 'weekdays'
        : 'weekly';

/** S-start-16: the name, how often, and when or until when. */
export function ItemForm({
  value,
  onChange,
  onEnter,
  start,
  end,
  adding = false,
  fixedName = false,
  fixedDue = false,
  nameError,
}: {
  value: ItemValue;
  onChange(patch: Partial<ItemValue>): void;
  /** Enter in the name is "완료". */
  onEnter(): void;
  start: string;
  end: string;
  adding?: boolean;
  /** The name is changed elsewhere: it is only read here. */
  fixedName?: boolean;
  fixedDue?: boolean;
  nameError?: string | null;
}) {
  const e = START_COPY.edit;
  const { repeat, ask } = value;
  const often = oftenOf(repeat);
  const [noWeekday, setNoWeekday] = useState(false);
  // What was chosen before comes back when a person tries another chip.
  const [weekdays, setWeekdays] = useState(
    repeat?.kind === 'weekdays' ? repeat.weekdays : DEFAULT_WEEKDAYS,
  );
  const [times, setTimes] = useState(
    repeat?.kind === 'weekly_count' ? repeat.times_per_week : DEFAULT_TIMES,
  );

  function choose(next: Often) {
    setNoWeekday(false);
    onChange({
      ask: false,
      repeat:
        next === 'daily'
          ? { kind: 'daily' }
          : next === 'weekdays'
            ? { kind: 'weekdays', weekdays }
            : next === 'weekly'
              ? { kind: 'weekly_count', times_per_week: times }
              : null,
    });
  }
  function pressWeekday(day: number) {
    if (repeat?.kind !== 'weekdays') return;
    const next = repeat.weekdays.includes(day)
      ? repeat.weekdays.filter((one) => one !== day)
      : [...repeat.weekdays, day].sort((a, b) => a - b);
    setNoWeekday(next.length === 0);
    if (next.length === 0) return;
    setWeekdays(next);
    onChange({ ask: false, repeat: { kind: 'weekdays', weekdays: next } });
  }

  const due = dueWithin(value.due_date, end);
  const [year = 0, month = 1, day = 1] = (due ?? start).split('-').map(Number);
  return (
    <>
      {fixedName ? (
        <Text>{value.title}</Text>
      ) : (
        <MultilineField
          name={e.fieldName}
          minHeight={56}
          value={value.title}
          onChange={(title) => onChange({ title })}
          onEnter={onEnter}
          error={nameError}
          {...(adding ? { placeholder: e.placeholder, 'data-autofocus': '' } : {})}
        />
      )}
      <Text top={20}>{e.howOften}</Text>
      <Chips columns={2} name={e.howOften} top={8}>
        {(Object.keys(e.often) as Often[]).map((key) => (
          <Chip key={key} selected={!ask && often === key} onClick={() => choose(key)}>
            {e.often[key]}
          </Chip>
        ))}
      </Chips>
      {repeat?.kind === 'weekdays' ? (
        <>
          <CircleButtons
            name={e.often.weekdays}
            options={[1, 2, 3, 4, 5, 6, 7].map((one) => ({
              value: one,
              text: startDayLetter(one),
            }))}
            isOn={(one) => repeat.weekdays.includes(one)}
            onPress={pressWeekday}
          />
          {noWeekday ? <ErrorText>{e.noWeekday}</ErrorText> : null}
        </>
      ) : null}
      {repeat?.kind === 'weekly_count' ? (
        <CircleButtons
          name={e.often.weekly}
          unit={e.timesUnit}
          options={[1, 2, 3, 4, 5, 6].map((one) => ({
            value: one,
            text: `${one}`,
            name: e.timesName(one),
          }))}
          isOn={(one) => one === repeat.times_per_week}
          onPress={(one) => {
            setTimes(one);
            onChange({ ask: false, repeat: { kind: 'weekly_count', times_per_week: one } });
          }}
        />
      ) : null}
      {ask || (often === 'once' && fixedDue) ? null : often === 'once' ? (
        <>
          <Text top={20}>{e.until}</Text>
          <Chips columns={2} name={e.until} top={8}>
            <Chip
              selected={due !== null}
              onClick={() => {
                if (!due) onChange({ due_date: addDays(start, DUE_AFTER_DAYS) });
              }}
            >
              {e.dueSet}
            </Chip>
            <Chip selected={due === null} onClick={() => onChange({ due_date: null })}>
              {e.dueNone}
            </Chip>
          </Chips>
          {due ? (
            <DateSelects
              top={8}
              month={month}
              day={day}
              daysInMonth={daysInMonth(year, month)}
              onChange={(m, d) => {
                // The year is not asked: the first such day from the start on.
                const first = Number(start.slice(0, 4));
                onChange({ due_date: dueFromStart(dateOf(first, m, d), start) });
              }}
            />
          ) : null}
        </>
      ) : (
        <>
          <Text top={20}>{e.when}</Text>
          <Chips columns={3} name={e.when} top={8}>
            {(Object.entries(e.times) as [TimeOfDay, string][]).map(([key, text]) => (
              <Chip
                key={key}
                selected={value.time_of_day === key}
                onClick={() => onChange({ ask: false, time_of_day: key })}
              >
                {text}
              </Chip>
            ))}
          </Chips>
        </>
      )}
    </>
  );
}
