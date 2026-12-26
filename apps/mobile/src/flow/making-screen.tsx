import { START_COPY, spacing } from '@blueprint/client';
import { useEffect } from 'react';
import { View } from 'react-native';
import { announce } from '../plan/sheets';
import {
  ButtonArea,
  MainButton,
  NineBoxes,
  Screen,
  SmallAction,
  Text,
  TextButton,
  TitleRow,
  WrittenBox,
} from '../start';
import type { Flow } from './use-flow';

const { making: SAYS, common } = START_COPY;

/** S-start-09. The boxes stand where they stand on the next screen. */
export function MakingScreen({ flow }: { flow: Flow }) {
  const { phase, twice, areas, ...can } = flow.making;
  const waits = phase === 'making' || phase === 'slow' || phase === 'offline';
  const says = {
    making: SAYS.soon,
    slow: SAYS.slow,
    offline: SAYS.offline,
    failed: twice ? SAYS.failedTwice : SAYS.failed,
    limited: SAYS.limit,
  }[phase];
  const title = {
    making: SAYS.title,
    slow: SAYS.title,
    offline: SAYS.offlineTitle,
    failed: SAYS.failedTitle,
    limited: SAYS.limitTitle,
  }[phase];
  const name = typeof title === 'string' ? title : SAYS.titleName;

  useEffect(() => announce(`${name}. ${says}`), [name, says]);

  const text = flow.write.line.trim();
  const written = (
    <>
      {text ? <WrittenBox>{text}</WrittenBox> : null}
      {flow.hasPlan ? (
        <Text small top={spacing.md}>
          {SAYS.otherPlanStays}
        </Text>
      ) : null}
    </>
  );
  const quit = <SmallAction onPress={() => can.quit()}>{SAYS.quit}</SmallAction>;

  if (waits) {
    const total = areas.reduce((sum, area) => sum + area.count, 0);
    return (
      <Screen
        endsWithText
        buttons={
          phase === 'slow' ? (
            <ButtonArea>
              <TextButton quiet onPress={can.byHand}>
                {SAYS.byHand}
              </TextButton>
            </ButtonArea>
          ) : undefined
        }
      >
        <View style={{ minHeight: 72 }}>
          <TitleRow tall action={quit}>
            {title}
          </TitleRow>
        </View>
        <View style={{ minHeight: 48, marginVertical: 8 }}>
          <Text tone="muted">{says}</Text>
        </View>
        <NineBoxes
          look="making"
          cells={areas.map((area) => ({
            title: area.title,
            value: common.count(area.count),
            zero: true,
          }))}
          centre={
            areas.length > 0 ? { title: SAYS.whole, value: common.count(total), zero: true } : null
          }
        />
        {written}
      </Screen>
    );
  }

  const byHandFirst = twice || phase === 'limited';
  return (
    <Screen
      endsWithText
      buttons={
        <ButtonArea>
          <MainButton onPress={byHandFirst ? can.byHand : can.again}>
            {byHandFirst ? SAYS.byHand : SAYS.again}
          </MainButton>
          {phase === 'failed' ? (
            <TextButton quiet={!twice} onPress={twice ? can.again : can.byHand}>
              {twice ? SAYS.again : SAYS.byHand}
            </TextButton>
          ) : can.canGoBack ? null : (
            <TextButton quiet onPress={() => can.quit(true)}>
              {SAYS.tomorrow}
            </TextButton>
          )}
          {can.canGoBack ? (
            <TextButton quiet onPress={can.backToPlan}>
              {SAYS.backToPlan}
            </TextButton>
          ) : null}
        </ButtonArea>
      }
    >
      <TitleRow>{title}</TitleRow>
      <Text tone="muted">{says}</Text>
      {written}
    </Screen>
  );
}
