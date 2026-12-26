'use client';

import { START_COPY } from '@blueprint/client';
import { countPlan } from '@blueprint/core';
import type { PlanDraft } from '@blueprint/shared-types';
import { useEffect, useRef, useState } from 'react';
import {
  ButtonArea,
  MainButton,
  NineBoxes,
  Screen,
  SmallAction,
  Text,
  TextButton,
  Title,
  TitleRow,
  WrittenBox,
} from '../start';

const c = START_COPY.making;
const FILL_MS = 90;
const REST_MS = 700;

export type MakingState = 'waiting' | 'slow' | 'failed' | 'limit' | 'offline';

/** S-start-09. Its boxes stand exactly where the next screen has them. */
export function MakingScreen({
  state,
  line,
  draft,
  often,
  otherPlan,
  redoing,
  onShown,
  onQuit,
  onAgain,
  onByHand,
  onTomorrow,
  onBackToPlan,
}: {
  state: MakingState;
  line: string;
  /** The new plan: its areas appear one by one, then `onShown`. */
  draft: PlanDraft | null;
  /** It failed twice or more in a row. */
  often: boolean;
  otherPlan: boolean;
  /** A plan was made before and waits to be started. */
  redoing: boolean;
  onShown(): void;
  onQuit(): void;
  onAgain(): void;
  onByHand(): void;
  onTomorrow(): void;
  onBackToPlan(): void;
}) {
  const [filled, setFilled] = useState(0);
  const areas = draft ? countPlan(draft).areas.slice(0, 8) : [];
  const total = areas.length;
  const shown = useRef(onShown);
  useEffect(() => {
    shown.current = onShown;
  });
  useEffect(() => {
    if (total === 0) return setFilled(0);
    const timer = window.setTimeout(
      () => (filled < total ? setFilled(filled + 1) : shown.current()),
      filled < total ? FILL_MS : REST_MS,
    );
    return () => window.clearTimeout(timer);
  }, [filled, total]);

  const back = redoing ? (
    <TextButton quiet onClick={onBackToPlan}>
      {c.backToPlan}
    </TextButton>
  ) : null;

  if (state === 'failed' || state === 'limit') {
    const limit = state === 'limit';
    const byHandFirst = limit || often;
    return (
      <Screen
        buttons={
          <ButtonArea endsWithText>
            <MainButton onClick={byHandFirst ? onByHand : onAgain}>
              {byHandFirst ? c.byHand : c.again}
            </MainButton>
            {limit ? (
              back || (
                <TextButton quiet onClick={onTomorrow}>
                  {c.tomorrow}
                </TextButton>
              )
            ) : (
              <>
                {often ? (
                  <TextButton onClick={onAgain}>{c.again}</TextButton>
                ) : (
                  <TextButton quiet onClick={onByHand}>
                    {c.byHand}
                  </TextButton>
                )}
                {back}
              </>
            )}
          </ButtonArea>
        }
      >
        <div className="st-title-row">
          <Title>{limit ? c.limitTitle : c.failedTitle}</Title>
        </div>
        <Text tone="muted" top={4} role="status">
          {limit ? c.limit : often ? c.failedTwice : c.failed}
        </Text>
        {line ? <WrittenBox>{line}</WrittenBox> : null}
      </Screen>
    );
  }

  const offline = state === 'offline';
  const done = areas.slice(0, filled);
  const sum = done.reduce((count, area) => count + area.count, 0);
  return (
    <Screen
      buttons={
        state === 'slow' && !draft ? (
          <ButtonArea endsWithText>
            <TextButton quiet onClick={onByHand}>
              {c.byHand}
            </TextButton>
          </ButtonArea>
        ) : undefined
      }
    >
      <TitleRow tall action={<SmallAction onClick={onQuit}>{c.quit}</SmallAction>}>
        {offline ? c.offlineTitle : c.title}
      </TitleRow>
      <div className="st-making-wait">
        <Text tone="muted" role="status">
          {offline ? c.offline : state === 'slow' ? c.slow : c.soon}
        </Text>
      </div>
      <div aria-hidden="true">
        <NineBoxes
          look="making"
          cells={done.map(({ title, count }) => ({ title, value: START_COPY.common.count(count) }))}
          centre={
            filled > 0 ? { title: c.whole, value: START_COPY.common.count(sum), zero: true } : null
          }
        />
      </div>
      {line ? <WrittenBox>{line}</WrittenBox> : null}
      {otherPlan ? (
        <Text tone="muted" top={16}>
          {c.otherPlanStays}
        </Text>
      ) : null}
    </Screen>
  );
}
