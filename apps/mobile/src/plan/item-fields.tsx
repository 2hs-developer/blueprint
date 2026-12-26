import { START_COPY, startDayLetter } from '@blueprint/client';
import { View } from 'react-native';
import { Chips, CircleButtons, DateSelects, ErrorText, MultilineField, Text } from '../start';
import {
  daysInMonth,
  firstDueDate,
  partsOf,
  pickedDue,
  titleErrorOf,
  withWeekday,
  type ItemForm,
  type Often,
} from './item-form';

const COPY_EDIT = START_COPY.edit;
const OFTEN: readonly Often[] = ['daily', 'weekdays', 'weekly', 'once'];
const TIMES = ['morning', 'any', 'evening'] as const;
const WEEK = [1, 2, 3, 4, 5, 6, 7].map((value) => ({ value, text: startDayLetter(value) }));
const COUNTS = [1, 2, 3, 4, 5, 6].map((value) => ({
  value,
  text: `${value}`,
  name: COPY_EDIT.timesName(value),
}));

/** The words over a group of answers. */
const Ask = ({ children }: { children: string }) => (
  <Text style={{ marginTop: 20, marginBottom: 8 }}>{children}</Text>
);

/**
 * S-start-16 without its title and its last button: the name, how often, and
 * when or until when. The owner keeps the form.
 */
export function ItemFields({
  form,
  before,
  startDay,
  endDay,
  name = 'field',
  fresh,
  error,
  noWeekday,
  canDate = true,
  onChange,
  onTitle,
  onDone,
}: {
  form: ItemForm;
  /** The name before it was changed. */
  before: string;
  /** Dates are from here to the end of the plan. */
  startDay: string;
  endDay: string;
  /** `text`: it is changed somewhere else, or cannot be. */
  name?: 'field' | 'text';
  /** A new item: the cursor is in the empty field. */
  fresh?: boolean;
  error?: string | null;
  /** The last weekday was pressed. */
  noWeekday: boolean;
  /** A date cannot be saved for this one yet. */
  canDate?: boolean;
  /** Without a form: the last weekday was pressed, nothing changes. */
  onChange(form: ItemForm | null): void;
  onTitle(title: string): void;
  onDone(): void;
}) {
  const set = (change: Partial<ItemForm>) => onChange({ ...form, ...change });
  const due = form.due_date ? partsOf(form.due_date) : null;
  const titleError = fresh && form.title.trim() === '' ? null : titleErrorOf(form.title, before);
  return (
    <>
      {name === 'text' ? (
        <Text>{form.title}</Text>
      ) : (
        <MultilineField
          name={COPY_EDIT.fieldName}
          minHeight={56}
          value={form.title}
          autoFocus={fresh}
          placeholder={fresh ? COPY_EDIT.placeholder : undefined}
          error={error ?? titleError}
          onChange={onTitle}
          onEnter={onDone}
        />
      )}
      <Ask>{COPY_EDIT.howOften}</Ask>
      <Chips
        columns={2}
        name={COPY_EDIT.howOften}
        items={OFTEN.map((often) => ({
          key: often,
          text: COPY_EDIT.often[often],
          selected: form.often === often,
          onPress: () => set({ often }),
        }))}
      />
      {form.often === 'weekdays' ? (
        <>
          <CircleButtons
            name={COPY_EDIT.often.weekdays}
            options={WEEK}
            isOn={(value) => form.weekdays.includes(value)}
            onPress={(value) => {
              const weekdays = withWeekday(form.weekdays, value);
              onChange(weekdays && { ...form, weekdays });
            }}
          />
          {noWeekday ? <ErrorText>{COPY_EDIT.noWeekday}</ErrorText> : null}
        </>
      ) : null}
      {form.often === 'weekly' ? (
        <CircleButtons
          name={COPY_EDIT.often.weekly}
          options={COUNTS}
          isOn={(value) => form.times === value}
          onPress={(times) => set({ times })}
          unit={COPY_EDIT.timesUnit}
        />
      ) : null}
      {form.often === null || (form.often === 'once' && !canDate) ? null : form.often === 'once' ? (
        <>
          <Ask>{COPY_EDIT.until}</Ask>
          <Chips
            columns={2}
            name={COPY_EDIT.until}
            items={[
              {
                key: 'date',
                text: COPY_EDIT.dueSet,
                selected: due !== null,
                onPress: () =>
                  due ? undefined : set({ due_date: firstDueDate(startDay, endDay) }),
              },
              {
                key: 'none',
                text: COPY_EDIT.dueNone,
                selected: due === null,
                onPress: () => set({ due_date: null }),
              },
            ]}
          />
          {due ? (
            <DateSelects
              top={8}
              month={due.month}
              day={due.day}
              daysInMonth={daysInMonth(due.year, due.month)}
              onChange={(month, day) => set({ due_date: pickedDue(month, day, startDay, endDay) })}
            />
          ) : null}
        </>
      ) : (
        <View>
          <Ask>{COPY_EDIT.when}</Ask>
          <Chips
            columns={3}
            name={COPY_EDIT.when}
            items={TIMES.map((time) => ({
              key: time,
              text: COPY_EDIT.times[time],
              selected: form.time_of_day === time,
              onPress: () => set({ time_of_day: time }),
            }))}
          />
        </View>
      )}
    </>
  );
}
