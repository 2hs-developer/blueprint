import {
  COPY,
  START_COPY,
  spacing,
  spacingFine,
  targetOfSquare,
  type BoardDetail,
  type OpenedHome,
} from '@blueprint/client';
import {
  itemState,
  placementsFromCells,
  progressOptionsFor,
  projectMandalart,
  ruleOn,
  type StartWord,
} from '@blueprint/core';
import type { GoalNode, PlanFormat } from '@blueprint/shared-types';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import {
  Card,
  Heading,
  IconButton,
  PickerButton,
  ProgressItem,
  Row,
  Screen,
  Text,
  TextButton,
  TitleRow,
  WishLine,
} from '../start';
import type { SheetTarget } from '../goal-sheet';
import { PlanShape, shapeName, useShape, type ShapeArea } from './shapes';

const { plan: SAYS, three: THREE, common } = START_COPY;

/** An area with its items, wherever the board keeps it. */
export interface PlanArea {
  goal: GoalNode;
  percent: number;
  items: GoalNode[];
  /** Where a new item can be written; null when the area is full or below the board. */
  add: Extract<SheetTarget, { kind: 'add' }> | null;
}

/** The areas in board order, those below the board last. */
export function areasOf(detail: BoardDetail) {
  const board = projectMandalart(
    detail.goals,
    placementsFromCells(detail.cells),
    progressOptionsFor(detail.board),
  );
  const addTo = (square: Parameters<typeof targetOfSquare>[2] | undefined) => {
    const target = square && targetOfSquare(detail, board, square);
    return target?.kind === 'add' ? target : null;
  };
  const places = board.areas.map((area) => {
    const goal = area.sub.goal;
    return {
      position: area.position_index,
      area: goal
        ? {
            goal,
            percent: area.achievement_pct,
            items: area.actions.flatMap((square) => (square.goal ? [square.goal] : [])),
            add: addTo(area.actions.find((square) => !square.goal)),
          }
        : null,
      add: goal ? null : addTo(area.sub),
    };
  });
  const more: PlanArea[] = board.more_areas.map(({ goal, actions, achievement_pct }) => ({
    goal,
    percent: achievement_pct,
    items: actions,
    add: null,
  }));
  return { places, more, core: board.core.goal, percent: board.achievement_pct };
}

export const findArea = (detail: BoardDetail, goalId: string): PlanArea | null => {
  const { places, more } = areasOf(detail);
  return (
    [...places.flatMap(({ area }) => (area ? [area] : [])), ...more].find(
      (area) => area.goal.id === goalId,
    ) ?? null
  );
};

/** S-start-14. `detail`: the plan with what is still being saved. */
export function PlanTab({
  home,
  detail,
  shape,
  counts,
  before,
  notice,
  boards,
  tabs,
  onWish,
  onShape,
  onArea,
  onAdd,
  onBoards,
  onNew,
  onMenu,
  onSettings,
}: {
  home: OpenedHome;
  detail: BoardDetail;
  shape: PlanFormat;
  /** How often each repeating item was done; null while it is not known. */
  counts: ReadonlyMap<string, number> | null;
  before: StartWord | null;
  notice: ReactNode;
  /** How many plans there are, the archived ones included. */
  boards: number;
  tabs: ReactNode;
  onWish(): void;
  onShape(): void;
  onArea(goalId: string): void;
  onAdd(target: Extract<SheetTarget, { kind: 'add' }>): void;
  onBoards(): void;
  onNew(): void;
  onMenu(): void;
  onSettings(): void;
}) {
  const { model, week } = home;
  const { board } = detail;
  const { places, more, core, percent } = areasOf(detail);
  /** Only a plan from before is filled in place by place. */
  const fills = !board.period_start && !board.is_archived;

  const ruled = new Set(
    week.rules
      .filter((rule) =>
        ruleOn(
          week.rules.filter((other) => other.goal_node_id === rule.goal_node_id),
          model.starts_on ?? model.day,
        ),
      )
      .map((rule) => rule.goal_node_id),
  );
  const isDone = (goal: GoalNode) => goal.status === 'done' || goal.progress_pct >= 100;
  const isDoing = (goal: GoalNode) => {
    if (isDone(goal)) return false;
    if (model.chosen) return itemState(goal) !== 'later';
    return goal.progress_pct > 0 || ruled.has(goal.id);
  };

  const shapeArea = ({ goal, percent: pct, items }: PlanArea): ShapeArea => ({
    key: goal.id,
    title: goal.title,
    value: common.percent(pct),
    zero: pct === 0,
    name: SAYS.areaName(goal.title, pct),
    items: items.map((item) => ({
      key: item.id,
      title: item.title,
      ...(isDoing(item) || isDone(item)
        ? before
          ? { mark: THREE.fromDay(before) }
          : { value: common.percent(item.progress_pct), zero: item.progress_pct === 0 }
        : {}),
    })),
    onPress: () => onArea(goal.id),
  });
  const cells = places.map(({ position, area, add }) => {
    if (area) return shapeArea(area);
    if (!fills || !add) return null;
    return {
      name: COPY.board.emptyArea(position < 4 ? position + 1 : position),
      onPress: () => onAdd(add),
    };
  });
  const drawn = useShape({ shape, areas: cells });
  const free = fills ? places.find(({ add }) => add)?.add : null;
  const empty = places.every(({ area }) => !area) && more.length === 0;

  const all = [...places.flatMap(({ area }) => (area ? [area] : [])), ...more].flatMap((area) =>
    area.items.map((item) => ({ item, area: area.goal.title })),
  );
  const doing = all
    .filter(({ item }) => isDoing(item))
    .sort((a, b) => b.item.progress_pct - a.item.progress_pct);
  const finished = all.filter(({ item }) => isDone(item));
  const waiting = all.some(({ item }) => !isDoing(item) && !isDone(item));
  const timesOf = (goal: GoalNode) => {
    const n = counts?.get(goal.id) ?? 0;
    if (n === 0 || !ruled.has(goal.id)) return null;
    const rule = ruleOn(
      week.rules.filter((one) => one.goal_node_id === goal.id),
      model.starts_on ?? model.day,
    );
    return SAYS.times(n, rule?.kind === 'daily');
  };

  return (
    <Screen tabs={tabs}>
      <TitleRow action={<IconButton icon="settings" name={SAYS.settings} onPress={onSettings} />}>
        {THREE.title(board.period_end ?? `${board.year}-12-31`)}
      </TitleRow>
      {notice}
      <WishLine pencil={false} name={THREE.editWish} onPress={onWish}>
        {core?.title ?? board.title}
      </WishLine>
      <View style={{ marginTop: spacingFine.snug, marginBottom: spacingFine.xs }}>
        <PickerButton onPress={onShape}>{shapeName(drawn)}</PickerButton>
      </View>
      {empty && fills ? (
        <Text tone="muted" style={{ marginBottom: spacingFine.snug }}>
          {drawn === 'mandalart' ? COPY.board.emptyHelp : COPY.board.emptyHelpOutline}
        </Text>
      ) : null}
      <PlanShape
        look="plan"
        shape={shape}
        areas={cells}
        more={more.map(shapeArea)}
        whole={{
          title: THREE.whole,
          value: common.percent(percent),
          zero: percent === 0,
          name: SAYS.areaName(THREE.whole, percent),
          onPress: onWish,
        }}
      />
      {free && drawn === 'task_list' ? (
        <TextButton onPress={() => onAdd(free)}>{COPY.board.addArea}</TextButton>
      ) : null}
      {waiting ? (
        <Text small center top={spacingFine.snug}>
          {SAYS.note}
        </Text>
      ) : null}

      {doing.length > 0 ? (
        <>
          <Heading top={spacing.xl}>{SAYS.doing}</Heading>
          <Card top={spacingFine.snug}>
            {doing.map(({ item, area }, index) => (
              <ProgressItem
                key={item.id}
                first={index === 0}
                area={area}
                title={item.title}
                times={timesOf(item)}
                percent={item.progress_pct}
              />
            ))}
          </Card>
        </>
      ) : null}
      {finished.length > 0 ? (
        <>
          <Heading top={spacing.xl}>{SAYS.finished}</Heading>
          <Card top={spacingFine.snug}>
            {finished.map(({ item, area }, index) => (
              <ProgressItem
                key={item.id}
                first={index === 0}
                area={area}
                title={item.title}
                done={SAYS.finishedMark}
              />
            ))}
          </Card>
        </>
      ) : null}

      <Card top={spacing.xl}>
        {boards > 1 ? (
          <Row first size="snug" small={board.title} onPress={onBoards}>
            {COPY.home.boards}
          </Row>
        ) : null}
        <Row first={boards <= 1} size="snug" onPress={onNew}>
          {COPY.home.newPlan}
        </Row>
        <Row size="snug" onPress={onMenu}>
          {COPY.board.menu}
        </Row>
      </Card>
    </Screen>
  );
}
