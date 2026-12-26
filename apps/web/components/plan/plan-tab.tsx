'use client';

import {
  PLAN_WORDS,
  START_COPY,
  allAreas,
  goalSide,
  layoutOf,
  planProgressOf,
  timesOf,
  type BoardSummary,
  type PlanArea,
  type PlanRead,
} from '@blueprint/client';
import type { PlanFormat } from '@blueprint/shared-types';
import { useMemo, useState, type ReactNode } from 'react';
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
  withColorName,
} from '../start';
import { PlansCard } from './plans-card';
import { PlanShape, ShapeSheet, useShape, type ShapeArea } from './shape';

const c = START_COPY.plan;

/** S-start-14: how far the whole plan has come. */
export function PlanTab({
  plan,
  boards,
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
  const { doing, finished, waiting } = useMemo(() => planProgressOf(plan, layout), [plan, layout]);
  const areas = allAreas(layout);
  const { shape, name } = useShape(
    format,
    areas.map(({ goal }) => goal.title),
  );
  const title = START_COPY.three.title(board.period_end ?? `${board.year}-12-31`);
  // A plan without a wish carries its own name there: once is enough.
  const wish = layout.core?.title.trim();

  const toShape = (area: PlanArea): ShapeArea => ({
    id: area.goal.id,
    title: area.goal.title,
    color: area.goal.color,
    value: START_COPY.common.percent(area.percent),
    zero: area.percent === 0,
    name: withColorName(c.areaName(area.goal.title, area.percent), area.goal.color),
    items: area.actions.map((goal) => ({
      id: goal.id,
      title: goal.title,
      color: goal.color,
      ...goalSide(plan, goal),
    })),
    onOpen: () => onArea(area.goal.id),
  });
  const { freeSlot } = layout;

  return (
    <Screen
      tabs={tabs}
      second={
        <>
          {doing.length > 0 ? (
            <>
              <Heading top={32}>{c.doing}</Heading>
              <Card top={12}>
                {doing.map(({ goal, area }) => (
                  <ProgressItem
                    key={goal.id}
                    area={area}
                    title={goal.title}
                    percent={goal.progress_pct}
                    times={timesOf(plan, goal)}
                  />
                ))}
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
        {title}
      </TitleRow>
      {wish && wish !== title ? (
        <WishLine pencil={false} aria-haspopup="dialog" onClick={onWish}>
          {wish}
        </WishLine>
      ) : null}
      <div className="st-bar">
        <PickerButton onClick={() => setChoosing(true)}>{name}</PickerButton>
      </div>
      <div className="st-status">
        <OfflineLine failed={failed} onRetry={onRetry} />
        {board.is_archived ? <Text small>{PLAN_WORDS.archivedNow}</Text> : null}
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
