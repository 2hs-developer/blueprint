'use client';

import {
  START_COPY,
  daysInMonth,
  firstDueDate,
  partsOf,
  pickedDue,
  startDayLetter,
  withWeekday,
  type ItemForm,
  type Often,
} from '@blueprint/client';
import { dueWithin } from '@blueprint/core';
import type { TimeOfDay } from '@blueprint/shared-types';
import { useState } from 'react';
import { Chip, Chips, CircleButtons, DateSelects, ErrorText, MultilineField, Text } from '../start';

/** S-start-16: the name, how often, and when or until when. */
export function ItemFields({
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
  value: ItemForm;
  onChange(value: ItemForm): void;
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
  const { often, weekdays, times } = value;
  const change = (patch: Partial<ItemForm>) => onChange({ ...value, ...patch });
  const [noWeekday, setNoWeekday] = useState(false);
  const due = dueWithin(value.due_date, end);
  const { year, month, day } = partsOf(due ?? start);
  return (
    <>
      {fixedName ? (
        <Text>{value.title}</Text>
      ) : (
        <MultilineField
          name={e.fieldName}
          minHeight={56}
          value={value.title}
          onChange={(title) => change({ title })}
          onEnter={onEnter}
          error={nameError}
          {...(adding ? { placeholder: e.placeholder, 'data-autofocus': '' } : {})}
        />
      )}
      <Text top={20}>{e.howOften}</Text>
      <Chips columns={2} name={e.howOften} top={8}>
        {(Object.keys(e.often) as Often[]).map((key) => (
          <Chip
            key={key}
            selected={often === key}
            onClick={() => {
              setNoWeekday(false);
              change({ often: key });
            }}
          >
            {e.often[key]}
          </Chip>
        ))}
      </Chips>
      {often === 'weekdays' ? (
        <>
          <CircleButtons
            name={e.often.weekdays}
            options={[1, 2, 3, 4, 5, 6, 7].map((one) => ({
              value: one,
              text: startDayLetter(one),
            }))}
            isOn={(one) => weekdays.includes(one)}
            onPress={(one) => {
              const next = withWeekday(weekdays, one);
              setNoWeekday(next === null);
              if (next) change({ weekdays: next });
            }}
          />
          {noWeekday ? <ErrorText>{e.noWeekday}</ErrorText> : null}
        </>
      ) : null}
      {often === 'weekly' ? (
        <CircleButtons
          name={e.often.weekly}
          unit={e.timesUnit}
          options={[1, 2, 3, 4, 5, 6].map((one) => ({
            value: one,
            text: `${one}`,
            name: e.timesName(one),
          }))}
          isOn={(one) => one === times}
          onPress={(one) => change({ times: one })}
        />
      ) : null}
      {often === null || (often === 'once' && fixedDue) ? null : often === 'once' ? (
        <>
          <Text top={20}>{e.until}</Text>
          <Chips columns={2} name={e.until} top={8}>
            <Chip
              selected={due !== null}
              onClick={() => {
                if (!due) change({ due_date: firstDueDate(start, end) });
              }}
            >
              {e.dueSet}
            </Chip>
            <Chip selected={due === null} onClick={() => change({ due_date: null })}>
              {e.dueNone}
            </Chip>
          </Chips>
          {due ? (
            <DateSelects
              top={8}
              month={month}
              day={day}
              daysInMonth={daysInMonth(year, month)}
              onChange={(m, d) => change({ due_date: pickedDue(m, d, start, end) })}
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
                onClick={() => change({ time_of_day: key })}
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
