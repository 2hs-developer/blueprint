import { START_COPY, itemRuleText, spacing } from '@blueprint/client';
import { countPlan, dueWithin } from '@blueprint/core';
import type { PlanItem } from '@blueprint/shared-types';
import { useState } from 'react';
import { View } from 'react-native';
import { PlanShape, ShapeSheet, shapeName, useShape, type ShapeArea } from '../plan/shapes';
import { WishSheet, announce } from '../plan/sheets';
import {
  AddRow,
  AskLine,
  ButtonArea,
  Card,
  ErrorText,
  Heading,
  IconButton,
  MainButton,
  PickerButton,
  Row,
  Screen,
  Sheet,
  Text,
  TitleRow,
  WishLine,
} from '../start';
import { DraftItemSheet, PeriodSheet } from './draft-sheets';
import { pickedOf, startWords, swapOf, withItem } from './model';
import type { Flow } from './use-flow';

const { three: THREE, pick: PICK, common } = START_COPY;

type Open =
  | { kind: 'area'; index: number }
  | { kind: 'item'; id: string }
  | { kind: 'wish' | 'period' | 'shape' };

/** S-start-10 with the sheets over it. */
export function ThreeScreen({ flow }: { flow: Flow }) {
  const { plan, active } = flow;
  const { open: own, draft, period, starting } = plan;
  const [open, setOpen] = useState<Open | null>(null);
  const places = (draft?.areas ?? []).map((area, index): ShapeArea => ({
    key: `${index}`,
    title: area.title,
    value: common.count(area.items.length),
    zero: true,
    name: THREE.areaName(area.title, area.items.length),
    items: area.items.map((item) => ({
      key: item.id,
      title: item.title,
      mark: period && own?.picks.includes(item.id) ? THREE.fromDay(period.word) : undefined,
    })),
    onPress: starting ? undefined : () => setOpen({ kind: 'area', index }),
  }));
  const eight = Array.from({ length: 8 }, (_, index) => places[index] ?? null);
  const shape = useShape({ shape: plan.shape, areas: eight });
  if (!own || !draft || !period) return null;

  const { end_day, start_day, word } = period;
  const picked = pickedOf(draft, own.picks);
  const words = startWords(own, draft, period, plan.putBack);
  const rule = (item: PlanItem) =>
    itemRuleText({ ...item, due_date: dueWithin(item.due_date, end_day) });
  const close = () => setOpen(null);
  const list = shape === 'task_list';

  const whole = (
    <PlanShape
      look="start"
      shape={plan.shape}
      areas={eight}
      more={places.slice(8)}
      whole={{
        title: THREE.whole,
        value: common.count(countPlan(draft).total),
        zero: true,
        name: THREE.areaName(THREE.whole, countPlan(draft).total),
      }}
    />
  );
  const redo =
    own.source === 'ai' ? (
      <AskLine action={THREE.redo} onPress={starting ? undefined : plan.redo}>
        {THREE.redoAsk}
      </AskLine>
    ) : null;
  const begin = (
    <>
      <Heading top={list ? 0 : spacing.sm}>{words.lead}</Heading>
      {words.help ? (
        <Text tone="muted" top={4} accessibilityLiveRegion="polite">
          {words.help}
        </Text>
      ) : null}
      <Card top={spacing.sm}>
        {picked.map((item, index) => (
          <Row
            key={item.id}
            size="snug"
            first={index === 0}
            small={rule(item)}
            disabled={starting}
            onPress={() => setOpen({ kind: 'item', id: item.id })}
          >
            {item.title}
          </Row>
        ))}
        <AddRow low disabled={starting} onPress={() => flow.go('pick')}>
          {THREE.more}
        </AddRow>
      </Card>
      <Card top={spacing.md}>
        <Row first disabled={starting} onPress={() => setOpen({ kind: 'period' })}>
          {THREE.period(word, start_day, end_day, Number(plan.clock.date.slice(0, 4)))}
        </Row>
      </Card>
    </>
  );

  const item = open?.kind === 'item' ? pickedOf(draft, [open.id])[0] : undefined;
  const swap = item ? swapOf(draft, own.picks, item.id) : null;
  const area = open?.kind === 'area' ? draft.areas[open.index] : undefined;
  const other = active[0]?.board.title;

  return (
    <>
      <Screen
        buttons={
          <ButtonArea note={plan.error ? <ErrorText top={0}>{plan.error}</ErrorText> : null}>
            <MainButton busy={starting} onPress={plan.begin}>
              {starting ? THREE.busy : THREE.submit(picked.length)}
            </MainButton>
          </ButtonArea>
        }
      >
        <TitleRow
          action={
            flow.hasPlan ? (
              <IconButton
                icon="close"
                name={common.close}
                disabled={starting}
                onPress={() => flow.leave()}
              />
            ) : undefined
          }
        >
          {THREE.title(end_day)}
        </TitleRow>
        <WishLine
          name={THREE.editWish}
          onPress={starting ? undefined : () => setOpen({ kind: 'wish' })}
        >
          {draft.wish}
        </WishLine>
        <View style={{ marginTop: 12, marginBottom: 4 }}>
          <PickerButton disabled={starting} onPress={() => setOpen({ kind: 'shape' })}>
            {shapeName(shape)}
          </PickerButton>
        </View>
        {list ? (
          <>
            {begin}
            {redo}
            <Heading top={spacing.xl}>{THREE.allOfPlan}</Heading>
            <View style={{ marginTop: 12 }}>{whole}</View>
          </>
        ) : (
          <>
            {whole}
            {redo}
            {begin}
          </>
        )}
        {other ? (
          <Text small center top={spacing.md}>
            {THREE.withOtherPlan(other)}
          </Text>
        ) : null}
      </Screen>

      {/* S-start-15 before the start. */}
      <Sheet
        open={area !== undefined}
        title={area?.title ?? ''}
        onClose={() => {
          close();
          plan.atLeastOne();
        }}
      >
        {area?.items.map((one, index) => {
          const on = own.picks.includes(one.id);
          return (
            <Row
              key={one.id}
              inSheet
              size="tight"
              first={index === 0}
              small={rule(one)}
              checked={on}
              onPress={() => {
                const next = on ? own.picks.filter((id) => id !== one.id) : [...own.picks, one.id];
                plan.setPicks(next);
                announce(PICK.saidPicked(next.length));
              }}
            >
              {one.title}
            </Row>
          );
        })}
      </Sheet>
      {item ? (
        <DraftItemSheet
          key={item.id}
          item={item}
          startDay={start_day}
          endDay={end_day}
          onDone={(next) => {
            if (next) plan.setDraft(withItem(draft, item.id, next));
            close();
          }}
          onSwap={
            swap
              ? () => {
                  plan.setPicks(own.picks.map((id) => (id === item.id ? swap.id : id)));
                  setOpen({ kind: 'item', id: swap.id });
                }
              : undefined
          }
        />
      ) : null}
      {open?.kind === 'wish' ? (
        <WishSheet
          wish={draft.wish}
          onSave={async (wish) => {
            plan.setDraft({ ...draft, wish });
            return null;
          }}
          onClose={close}
        />
      ) : null}
      {open?.kind === 'period' ? <PeriodSheet plan={plan} onClose={close} /> : null}
      <ShapeSheet
        open={open?.kind === 'shape'}
        shape={plan.shape}
        onChoose={plan.setShape}
        onClose={close}
      />
    </>
  );
}
