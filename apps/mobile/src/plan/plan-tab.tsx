import {
  COPY,
  PLAN_WORDS,
  START_COPY,
  goalSide,
  layoutOf,
  planProgressOf,
  spacing,
  spacingFine,
  timesOf,
  type AddTarget,
  type PlanArea,
  type PlanRead,
} from '@blueprint/client';
import type { PlanFormat } from '@blueprint/shared-types';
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
import { PlanShape, shapeName, useShape, type ShapeArea } from './shapes';
import { withColor } from './words';

const { plan: SAYS, three: THREE, common } = START_COPY;

/** S-start-14. `plan`: with what is still being saved. */
export function PlanTab({
  plan,
  shape,
  counts,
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
  plan: PlanRead;
  shape: PlanFormat;
  /** How often each repeating item was done; null while it is not known. */
  counts: ReadonlyMap<string, number> | null;
  notice: ReactNode;
  /** How many plans there are, the archived ones included. */
  boards: number;
  tabs: ReactNode;
  onWish(): void;
  onShape(): void;
  onArea(goalId: string): void;
  onAdd(target: AddTarget): void;
  onBoards(): void;
  onNew(): void;
  onMenu(): void;
  onSettings(): void;
}) {
  const { board } = plan.detail;
  const layout = layoutOf(plan);
  const { areas, addArea, more, core, percent } = layout;
  /** Only a plan from before is filled in place by place. */
  const fills = !board.period_start && !board.is_archived;

  const shapeArea = ({ goal, percent: pct, actions }: PlanArea): ShapeArea => ({
    key: goal.id,
    title: goal.title,
    value: common.percent(pct),
    zero: pct === 0,
    color: goal.color,
    name: withColor(SAYS.areaName(goal.title, pct), goal.color),
    items: actions.map((item) => {
      const { side, zero } = goalSide(plan, item);
      return {
        key: item.id,
        title: item.title,
        color: item.color,
        name: withColor(item.title, item.color),
        ...(side ? { value: side, zero } : {}),
      };
    }),
    onPress: () => onArea(goal.id),
  });
  const cells = areas.map((area, index) => {
    if (area) return shapeArea(area);
    const add = addArea[index];
    return fills && add
      ? { name: COPY.board.emptyArea(index + 1), onPress: () => onAdd(add) }
      : null;
  });
  const drawn = useShape({ shape, areas: cells });
  const free = fills ? addArea.find((add) => add !== null) : null;
  const empty = areas.every((area) => !area) && more.length === 0;
  const { doing, finished, waiting } = planProgressOf(plan, layout);

  return (
    <Screen tabs={tabs}>
      <TitleRow action={<IconButton icon="settings" name={SAYS.settings} onPress={onSettings} />}>
        {THREE.title(board.period_end ?? `${board.year}-12-31`)}
      </TitleRow>
      {notice}
      {board.is_archived ? <Text tone="muted">{PLAN_WORDS.archivedNow}</Text> : null}
      <WishLine
        pencil={false}
        name={withColor(THREE.editWish, core?.color)}
        color={core?.color}
        onPress={onWish}
      >
        {core?.title ?? board.title}
      </WishLine>
      <View style={{ marginTop: spacingFine.snug, marginBottom: spacingFine.xs }}>
        <PickerButton onPress={onShape}>{shapeName(drawn)}</PickerButton>
      </View>
      {empty ? (
        <Text tone="muted" style={{ marginBottom: spacingFine.snug }}>
          {!fills
            ? PLAN_WORDS.empty
            : drawn === 'mandalart'
              ? COPY.board.emptyHelp
              : COPY.board.emptyHelpOutline}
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
        <TextButton onPress={() => onAdd(free)}>{PLAN_WORDS.addArea}</TextButton>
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
            {doing.map(({ goal, area }, index) => {
              const times = timesOf(plan, goal, counts);
              return (
                <ProgressItem
                  key={goal.id}
                  first={index === 0}
                  area={area}
                  title={goal.title}
                  color={goal.color}
                  name={[
                    area,
                    withColor(goal.title, goal.color),
                    ...(times ? [times] : []),
                    common.percent(goal.progress_pct),
                  ].join(', ')}
                  times={times}
                  percent={goal.progress_pct}
                />
              );
            })}
          </Card>
        </>
      ) : null}
      {finished.length > 0 ? (
        <>
          <Heading top={spacing.xl}>{SAYS.finished}</Heading>
          <Card top={spacingFine.snug}>
            {finished.map(({ goal, area }, index) => (
              <ProgressItem
                key={goal.id}
                first={index === 0}
                area={area}
                title={goal.title}
                color={goal.color}
                name={[area, withColor(goal.title, goal.color), SAYS.finishedMark].join(', ')}
                done={SAYS.finishedMark}
              />
            ))}
          </Card>
        </>
      ) : null}

      <Card top={spacing.xl}>
        {boards > 1 ? (
          <Row first size="snug" small={board.title} onPress={onBoards}>
            {PLAN_WORDS.plans}
          </Row>
        ) : null}
        <Row first={boards <= 1} size="snug" onPress={onNew}>
          {PLAN_WORDS.newPlan}
        </Row>
        <Row size="snug" small={PLAN_WORDS.thisPlanHelp} onPress={onMenu}>
          {PLAN_WORDS.thisPlan}
        </Row>
      </Card>
    </Screen>
  );
}
