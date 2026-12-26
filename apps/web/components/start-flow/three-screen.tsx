'use client';

import { START_COPY, itemRuleText } from '@blueprint/client';
import {
  countPlan,
  dueWithin,
  planItems,
  startInJanuary,
  summarizeStartDay,
  isoWeekday,
  type LocalClock,
  type StartChoice,
} from '@blueprint/core';
import type { PlanDraft, PlanFormat, PlanItem } from '@blueprint/shared-types';
import { useState } from 'react';
import { ItemForm, dateOf, daysInMonth, nameProblem } from '../plan/item-form';
import { WishSheet } from '../plan/item-sheets';
import { PlanShape, ShapeSheet, useShape, type ShapeArea } from '../plan/shape';
import {
  AddRow,
  AskLine,
  ButtonArea,
  Card,
  Chip,
  Chips,
  DateSelects,
  ErrorText,
  Heading,
  MainButton,
  PickerButton,
  Row,
  Screen,
  Sheet,
  Text,
  TextButton,
  TitleRow,
  WishLine,
} from '../start';
import { restLineOf } from './pick-screen';

const c = START_COPY.three;

export interface DraftChange {
  draft?: PlanDraft;
  picks?: string[];
}

type Open =
  | { kind: 'wish' | 'period' | 'shape' }
  | { kind: 'area'; index: number }
  | { kind: 'edit'; id: string };

const withItem = (draft: PlanDraft, id: string, patch: Partial<PlanItem>): PlanDraft => ({
  ...draft,
  areas: draft.areas.map((area) => ({
    ...area,
    items: area.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
  })),
});

/** The next one of the same area that is not chosen, so that pressing again goes on. */
function nextFree(draft: PlanDraft, picks: readonly string[], id: string): PlanItem | undefined {
  const own = draft.areas.find(({ items }) => items.some((item) => item.id === id))?.items ?? [];
  const at = own.findIndex((item) => item.id === id);
  return [...own.slice(at + 1), ...own.slice(0, at)].find((item) => !picks.includes(item.id));
}

/** S-start-10: the plan as it was made, and what to begin with. */
export function ThreeScreen({
  draft,
  picks,
  choice,
  clock,
  january,
  onJanuary,
  onChange,
  putBack,
  format,
  onFormat,
  otherPlan,
  busy,
  error,
  onPick,
  onRedo,
  onStart,
}: {
  draft: PlanDraft;
  picks: readonly string[];
  choice: StartChoice;
  clock: LocalClock;
  january: boolean;
  onJanuary(january: boolean): void;
  onChange(change: DraftChange): void;
  /** Nothing was chosen, so the first three are back. */
  putBack: boolean;
  format: PlanFormat;
  onFormat(format: PlanFormat): void;
  /** The plan this person has now. */
  otherPlan: string | null;
  busy: boolean;
  error: string | null;
  onPick(): void;
  onRedo(): void;
  onStart(): void;
}) {
  const [open, setOpen] = useState<Open | null>(null);
  const { word, start_day, end_day } = choice;
  const items = planItems(draft);
  const picked = items.filter(({ id }) => picks.includes(id));
  const { areas, total } = countPlan(draft);
  const { shape, name } = useShape(
    format,
    areas.map(({ title }) => title),
  );
  const { first_day, rest_first } = summarizeStartDay(picked, start_day);
  const byAi =
    picked.length === draft.starters.length &&
    picked.every(({ id }) => draft.starters.includes(id));
  const close = () => setOpen(null);
  const ruleOf = (item: PlanItem) =>
    itemRuleText({ ...item, due_date: dueWithin(item.due_date, end_day) });

  /** Without one left the first three come back on closing. */
  const toggle = (id: string) =>
    onChange({
      picks: picks.includes(id) ? picks.filter((one) => one !== id) : [...picks, id],
    });

  const shapes: ShapeArea[] = draft.areas.map((area, index) => ({
    id: `${index}`,
    title: area.title,
    value: START_COPY.common.count(area.items.length),
    zero: false,
    name: c.areaName(area.title, area.items.length),
    items: area.items.map((item) => ({
      id: item.id,
      title: item.title,
      side: picks.includes(item.id) ? c.fromDay(word) : null,
    })),
    onOpen: () => setOpen({ kind: 'area', index }),
  }));
  const whole = (
    <PlanShape
      look="start"
      shape={shape}
      areas={Array.from({ length: 8 }, (_, index) => shapes[index] ?? null)}
      more={shapes.slice(8)}
      centre={{ value: START_COPY.common.count(total), zero: false }}
    />
  );
  const isList = shape === 'task_list';
  const redo = (
    <AskLine action={c.redo} onClick={onRedo}>
      {c.redoAsk}
    </AskLine>
  );
  const begin = (
    <>
      <Heading top={isList ? 0 : 8}>
        {c.lead(word, picked.length, rest_first ? isoWeekday(first_day) : undefined)}
      </Heading>
      <Text tone="muted" top={4} role="status">
        {putBack
          ? c.putBack
          : (restLineOf(picked, choice) ??
            (byAi ? c.pickedByAi : c.othersStay(items.length - picked.length)))}
      </Text>
      <Card top={8}>
        {picked.map((item) => (
          <Row
            key={item.id}
            size="snug"
            small={ruleOf(item)}
            aria-haspopup="dialog"
            onClick={() => setOpen({ kind: 'edit', id: item.id })}
          >
            {item.title}
          </Row>
        ))}
        <AddRow low onClick={onPick}>
          {c.more}
        </AddRow>
      </Card>
      <Card top={16}>
        <Row aria-haspopup="dialog" onClick={() => setOpen({ kind: 'period' })}>
          {c.period(word, start_day, end_day, Number(clock.date.slice(0, 4)))}
        </Row>
      </Card>
    </>
  );
  const under = otherPlan ? (
    <Text small center top={16}>
      {c.withOtherPlan(otherPlan)}
    </Text>
  ) : null;

  const area = open?.kind === 'area' ? draft.areas[open.index] : undefined;
  const edited = open?.kind === 'edit' ? items.find(({ id }) => id === open.id) : undefined;

  return (
    <>
      <fieldset disabled={busy}>
        <Screen
          second={
            isList ? (
              <>
                <Heading top={32}>{c.allOfPlan}</Heading>
                <div style={{ marginTop: 12 }}>{whole}</div>
                {under}
              </>
            ) : (
              <>
                {begin}
                {under}
              </>
            )
          }
          buttons={
            <ButtonArea note={error ? <ErrorText top={0}>{error}</ErrorText> : null}>
              <MainButton busy={busy} disabled={picked.length === 0} onClick={onStart}>
                {busy ? c.busy : c.submit(picked.length)}
              </MainButton>
            </ButtonArea>
          }
        >
          <TitleRow>{c.title(end_day)}</TitleRow>
          {draft.wish ? (
            <WishLine
              name={c.editWish}
              aria-haspopup="dialog"
              onClick={() => setOpen({ kind: 'wish' })}
            >
              {draft.wish}
            </WishLine>
          ) : null}
          <div className="st-bar">
            <PickerButton onClick={() => setOpen({ kind: 'shape' })}>{name}</PickerButton>
          </div>
          {isList ? (
            <>
              {begin}
              {redo}
            </>
          ) : (
            <>
              {whole}
              {redo}
            </>
          )}
        </Screen>
      </fieldset>
      {open?.kind === 'wish' ? (
        <WishSheet
          wish={draft.wish}
          onClose={close}
          onSave={(wish) => onChange({ draft: { ...draft, wish } })}
        />
      ) : null}
      {open?.kind === 'period' ? (
        <PeriodSheet
          items={items}
          choice={choice}
          clock={clock}
          january={january}
          onJanuary={onJanuary}
          onEnd={(end) => onChange({ draft: { ...draft, end_day: end } })}
          onClose={close}
        />
      ) : null}
      {area ? (
        <Sheet
          open
          title={area.title}
          onClose={() => {
            close();
            if (picked.length === 0) onChange({ picks: [...draft.starters] });
          }}
        >
          {area.items.map((item) => (
            <Row
              key={item.id}
              size="tight"
              small={ruleOf(item)}
              checked={picks.includes(item.id)}
              onClick={() => toggle(item.id)}
            >
              {item.title}
            </Row>
          ))}
        </Sheet>
      ) : null}
      {edited ? (
        <EditItemSheet
          key={edited.id}
          item={edited}
          start={start_day}
          end={end_day}
          other={nextFree(draft, picks, edited.id)}
          onSave={(patch) => onChange({ draft: withItem(draft, edited.id, patch) })}
          onSwap={(id) => {
            onChange({ picks: picks.map((one) => (one === edited.id ? id : one)) });
            setOpen({ kind: 'edit', id });
          }}
          onClose={close}
        />
      ) : null}
      <ShapeSheet open={open?.kind === 'shape'} shape={shape} onChoose={onFormat} onClose={close} />
    </>
  );
}

/** S-start-16 before the start. */
function EditItemSheet({
  item,
  start,
  end,
  other,
  onSave,
  onSwap,
  onClose,
}: {
  item: PlanItem;
  start: string;
  end: string;
  /** Another one of the same area that is not chosen. */
  other?: PlanItem;
  onSave(patch: Partial<PlanItem>): void;
  onSwap(id: string): void;
  onClose(): void;
}) {
  const [value, setValue] = useState(item);
  const [error, setError] = useState<string | null>(null);
  const finish = () => {
    const title = value.title.trim();
    const problem = nameProblem(title, item.title);
    if (problem) return setError(problem);
    onClose();
    const next = { ...value, title };
    if (JSON.stringify(next) !== JSON.stringify(item)) onSave(next);
  };
  return (
    <Sheet open done onClose={finish} title={START_COPY.edit.title}>
      <ItemForm
        value={value}
        onChange={(patch) => {
          setValue({ ...value, ...patch });
          if (patch.title !== undefined) setError(nameProblem(patch.title, item.title));
        }}
        onEnter={finish}
        start={start}
        end={end}
        nameError={error}
      />
      {other ? (
        <TextButton quiet start top={12} onClick={() => onSwap(other.id)}>
          {START_COPY.edit.swap}
        </TextButton>
      ) : null}
    </Sheet>
  );
}

/** S-start-18: every choice counts at once. */
function PeriodSheet({
  items,
  choice,
  clock,
  january,
  onJanuary,
  onEnd,
  onClose,
}: {
  items: readonly PlanItem[];
  choice: StartChoice;
  clock: LocalClock;
  january: boolean;
  onJanuary(january: boolean): void;
  onEnd(end: string): void;
  onClose(): void;
}) {
  const p = START_COPY.period;
  const { start_day, end_day } = choice;
  const [year = 0, month = 1, day = 1] = end_day.split('-').map(Number);
  const newYear = startInJanuary(choice, clock);
  // "내일" may be 1 January itself: then there is nothing to choose.
  const canChoose = january || (newYear !== null && start_day < newYear.start_day);
  const moved = items.filter(
    (item) => !item.repeat && item.due_date !== null && item.due_date > end_day,
  ).length;
  return (
    <Sheet open done onClose={onClose} title={p.title}>
      {canChoose ? (
        <Chips columns={2} name={p.title}>
          <Chip selected={!january} onClick={() => onJanuary(false)}>
            {p.fromNow(clock.hour >= 18 ? 'tomorrow' : 'today')}
          </Chip>
          <Chip selected={january} onClick={() => onJanuary(true)}>
            {p.fromNewYear}
          </Chip>
        </Chips>
      ) : null}
      <Text small top={24}>
        {p.lastDay}
      </Text>
      <DateSelects
        top={8}
        month={month}
        day={day}
        daysInMonth={daysInMonth(year, month)}
        onChange={(m, d) => {
          const end = dateOf(year, m, d);
          onEnd(end < start_day ? start_day : end);
        }}
      />
      {moved > 0 ? (
        <Text small top={8} role="status">
          {p.moved(moved)}
        </Text>
      ) : null}
    </Sheet>
  );
}
