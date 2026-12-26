'use client';

import { COPY, START_COPY, type BoardSummary, type PlanRead } from '@blueprint/client';
import type { PlanFormat } from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useMemo, useState, type ReactNode } from 'react';
import { useCheckCounts } from '../../lib/check-counts';
import { isDoing, wishOf } from '../../lib/plan-items';
import { allAreas, goalSide, layoutOf, progressOf, type PlanArea } from '../../lib/plan-shape';
import { OfflineLine } from '../offline-line';
import {
  Card,
  Heading,
  IconButton,
  MainButton,
  PickerButton,
  ProgressItem,
  Screen,
  Text,
  TitleRow,
  WishLine,
} from '../start';
import { PlansCard } from './plans-card';
import { PlanShape, ShapeSheet, useShape, type ShapeArea } from './shape';
import { PLAN_WORDS } from './words';

const c = START_COPY.plan;

/** S-start-14: how far the whole plan has come. */
export function PlanTab({
  plan,
  boards,
  client,
  version,
  format,
  onFormat,
  failed,
  onRetry,
  tabs,
  onSettings,
  onArea,
  onWish,
  onAddArea,
  onChoose,
  onNew,
  onManage,
}: {
  plan: PlanRead;
  boards: readonly BoardSummary[];
  client: SupabaseClient;
  /** Another one after every read. */
  version: unknown;
  format: PlanFormat;
  onFormat(format: PlanFormat): void;
  failed: boolean;
  onRetry(): Promise<void>;
  tabs: ReactNode;
  onSettings(): void;
  onArea(goalId: string): void;
  onWish(): void;
  onAddArea(position: number): void;
  onChoose(board: BoardSummary): void;
  onNew(): void;
  onManage(): void;
}) {
  const [choosing, setChoosing] = useState(false);
  const { board } = plan.detail;
  const layout = useMemo(() => layoutOf(plan), [plan]);
  const { doing, finished } = useMemo(() => progressOf(plan, layout), [plan, layout]);
  const areas = allAreas(layout);
  const { shape, name } = useShape(
    format,
    areas.map(({ goal }) => goal.title),
  );
  const rules = new Map(plan.habits.rules.map((rule) => [rule.goal_node_id, rule.kind]));
  const counts = useCheckCounts(
    client,
    doing.map(({ goal }) => goal.id).filter((id) => rules.has(id)),
    version,
  );

  const toShape = (area: PlanArea): ShapeArea => ({
    id: area.goal.id,
    title: area.goal.title,
    value: START_COPY.common.percent(area.percent),
    zero: area.percent === 0,
    name: c.areaName(area.goal.title, area.percent),
    items: area.actions.map((goal) => ({
      id: goal.id,
      title: goal.title,
      ...goalSide(plan, goal),
    })),
    onOpen: () => onArea(area.goal.id),
  });
  const { freeSlot } = layout;
  const waiting = areas.some(({ actions }) => actions.some((goal) => !isDoing(plan, goal)));

  return (
    <Screen
      tabs={tabs}
      second={
        <>
          {doing.length > 0 ? (
            <>
              <Heading top={32}>{c.doing}</Heading>
              <Card top={12}>
                {doing.map(({ goal, area }) => {
                  const times = counts.get(goal.id) ?? 0;
                  return (
                    <ProgressItem
                      key={goal.id}
                      area={area}
                      title={goal.title}
                      percent={goal.progress_pct}
                      times={times > 0 ? c.times(times, rules.get(goal.id) === 'daily') : null}
                    />
                  );
                })}
              </Card>
            </>
          ) : null}
          {finished.length > 0 ? (
            <>
              <Heading top={32}>{c.finished}</Heading>
              <Card top={12}>
                {finished.map(({ goal, area }) => (
                  <ProgressItem
                    key={goal.id}
                    area={area}
                    title={goal.title}
                    done={c.finishedMark}
                  />
                ))}
              </Card>
            </>
          ) : null}
          <PlansCard
            boards={boards}
            currentId={board.id}
            canAddArea={freeSlot !== null && areas.length > 0}
            onAddArea={() => freeSlot !== null && onAddArea(freeSlot)}
            onChoose={onChoose}
            onNew={onNew}
            onManage={onManage}
          />
        </>
      }
    >
      <TitleRow action={<IconButton icon="settings" name={c.settings} onClick={onSettings} />}>
        {START_COPY.three.title(board.period_end ?? `${board.year}-12-31`)}
      </TitleRow>
      <WishLine pencil={false} aria-haspopup="dialog" onClick={onWish}>
        {wishOf(plan)}
      </WishLine>
      <div className="st-bar">
        <PickerButton onClick={() => setChoosing(true)}>{name}</PickerButton>
      </div>
      <div className="st-status">
        <OfflineLine failed={failed} onRetry={onRetry} />
        {board.is_archived ? <Text small>{COPY.board.archived}</Text> : null}
      </div>
      <PlanShape
        look="plan"
        shape={shape}
        areas={layout.areas.map((area) => area && toShape(area))}
        more={layout.more.map(toShape)}
        centre={{
          value: START_COPY.common.percent(layout.percent),
          zero: layout.percent === 0,
        }}
      />
      {areas.length === 0 ? (
        <>
          <Text tone="muted" center top={12}>
            {PLAN_WORDS.empty}
          </Text>
          <MainButton top={12} onClick={() => freeSlot !== null && onAddArea(freeSlot)}>
            {PLAN_WORDS.addArea}
          </MainButton>
        </>
      ) : waiting ? (
        <Text small center top={12}>
          {c.note}
        </Text>
      ) : null}
      <ShapeSheet
        open={choosing}
        shape={shape}
        onChoose={onFormat}
        onClose={() => setChoosing(false)}
      />
    </Screen>
  );
}
