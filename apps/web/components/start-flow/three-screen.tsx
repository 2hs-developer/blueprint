'use client';

import {
  START_COPY,
  cutByEnd,
  dateOf,
  daysInMonth,
  formOf,
  itemOf,
  itemRuleText,
  partsOf,
  pickedOf,
  startWords,
  swapOf,
  titleErrorOf,
  withItem,
  type ItemForm,
  type OpenPlan,
  type Period,
} from '@blueprint/client';
import { countPlan, dueWithin, planItems, type LocalClock } from '@blueprint/core';
import type { PlanDraft, PlanFormat, PlanItem } from '@blueprint/shared-types';
import { useState } from 'react';
import { ItemFields } from '../plan/item-form';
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

const c = START_COPY.three;

export interface DraftChange {
  /** What to do with the plan, whichever is the newest by then. */
  draft?(draft: PlanDraft): PlanDraft;
  picks?: readonly string[];
}

type Open =
  | { kind: 'wish' | 'period' | 'shape' }
  | { kind: 'area'; index: number }
  | { kind: 'edit'; id: string };

/** S-start-10: the plan as it was made, and what to begin with. */
export function ThreeScreen({
  plan,
  draft,
  period,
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
  plan: OpenPlan;
  /** The same with the dates of this start. */
  draft: PlanDraft;
  period: Period;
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
  const { word, start_day, end_day } = period;
  const { picks } = plan;
  const items = planItems(draft);
  const picked = pickedOf(draft, picks);
  const { areas, total } = countPlan(draft);
  const { shape, name } = useShape(
    format,
    areas.map(({ title }) => title),
  );
  const words = startWords(plan, draft, period, putBack);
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
      <Heading top={isList ? 0 : 8}>{words.lead}</Heading>
      <Text tone="muted" top={4} role="status">
        {words.help}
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
          onSave={(wish) => onChange({ draft: (now) => ({ ...now, wish }) })}
        />
      ) : null}
      {open?.kind === 'period' ? (
        <PeriodSheet
          draft={draft}
          period={period}
          clock={clock}
          january={january}
          onJanuary={onJanuary}
          onEnd={(end) => onChange({ draft: (now) => ({ ...now, end_day: end }) })}
          onClose={close}
        />
      ) : null}
      {area ? (
        <Sheet
          open
          title={area.title}
          onClose={() => {
            close();
            if (picked.length === 0) onChange({ picks: plan.starters });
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
          other={swapOf(draft, picks, edited.id)}
          onSave={(patch) => onChange({ draft: (now) => withItem(now, edited.id, patch) })}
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
  other: PlanItem | null;
  onSave(patch: Partial<PlanItem>): void;
  onSwap(id: string): void;
  onClose(): void;
}) {
  const [before] = useState<ItemForm>(() => formOf(item));
  const [form, setForm] = useState(before);
  const [error, setError] = useState<string | null>(null);
  /** `leaving` (Escape, Back) always gets out: with a name that cannot be, the one before stays. */
  const finish = (leaving = false) => {
    const problem = titleErrorOf(form.title, before.title);
    if (problem && !leaving) return setError(problem);
    onClose();
    const next = itemOf(item, problem ? { ...form, title: before.title } : form);
    // Only what was changed: another tab may have changed the rest.
    const patch = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) => JSON.stringify(value) !== JSON.stringify(item[key as keyof PlanItem]),
      ),
    ) as Partial<PlanItem>;
    if (Object.keys(patch).length > 0) onSave(patch);
  };
  return (
    <Sheet
      open
      done
      onClose={() => finish()}
      onDismiss={() => finish(true)}
      title={START_COPY.edit.title}
    >
      <ItemFields
        value={form}
        onChange={(next) => {
          setForm(next);
          if (next.title !== form.title) setError(titleErrorOf(next.title, before.title));
        }}
        onEnter={() => finish()}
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
  draft,
  period,
  clock,
  january,
  onJanuary,
  onEnd,
  onClose,
}: {
  draft: PlanDraft;
  period: Period;
  clock: LocalClock;
  january: boolean;
  onJanuary(january: boolean): void;
  onEnd(end: string): void;
  onClose(): void;
}) {
  const p = START_COPY.period;
  const { start_day, end_day } = period;
  const { year, month, day } = partsOf(end_day);
  const moved = cutByEnd(draft, end_day);
  return (
    <Sheet open done onClose={onClose} title={p.title}>
      {period.january ? (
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
