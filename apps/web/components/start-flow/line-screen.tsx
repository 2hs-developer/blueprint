'use client';

import { START_COPY } from '@blueprint/client';
import { checkPlanText, startChoice } from '@blueprint/core';
import { PLAN_TEXT_MAX_LENGTH } from '@blueprint/shared-types';
import { useEffect, useRef, useState } from 'react';
import { isOnline } from '../../lib/offline';
import { localClock, type LineNote } from '../../lib/start-flow';
import {
  ButtonArea,
  Chip,
  Chips,
  ExampleBox,
  IconButton,
  Lines,
  MainButton,
  MultilineField,
  Screen,
  Sheet,
  SmallAction,
  Text,
  TextButton,
  Title,
  TopRow,
} from '../start';

const c = START_COPY.line;
const COUNT_FROM = 160;

/** S-start-20. The words stay where they are and go nowhere. */
function HardSheet({ open, onClose }: { open: boolean; onClose(): void }) {
  const h = START_COPY.hard;
  return (
    <Sheet open={open} onClose={onClose} title={h.title}>
      <Text>{h.help}</Text>
      <Text top={12}>{h.line}</Text>
      <MainButton onClick={() => window.location.assign(`tel:${h.phone}`)}>{h.call}</MainButton>
      <TextButton quiet onClick={onClose}>
        {h.fix}
      </TextButton>
    </Sheet>
  );
}

/** S-start-01, for guests and members. `onSubmit` gets words that may be sent. */
export function LineScreen({
  text,
  onText,
  guest,
  hasPlan = false,
  made,
  note = null,
  asked = false,
  care = false,
  failure = null,
  onCareSeen,
  onSubmit,
  onMove,
  onByHand,
  onLogin,
  onBack,
  onClose,
}: {
  text: string;
  onText(text: string): void;
  guest: boolean;
  hasPlan?: boolean;
  /** The words of the plan that is already made: this is "다시 만들기". */
  made?: string | null;
  note?: LineNote;
  /** The AI could not tell what is meant. */
  asked?: boolean;
  /** The server saw words that need a person. */
  care?: boolean;
  /** Why it could not be made at all. */
  failure?: string | null;
  onCareSeen?(): void;
  onSubmit(line: string, wasAsked: boolean): void;
  onMove(): void;
  onByHand(): void;
  onLogin?(): void;
  onBack?(): void;
  onClose?(): void;
}) {
  const [problem, setProblem] = useState<'over' | 'same' | 'unclear' | null>(
    asked ? 'unclear' : null,
  );
  const [error, setError] = useState<string | null>(null);
  const [chips, setChips] = useState<string[]>([]);
  const [hard, setHard] = useState(care);
  /** Only one question about what is meant. */
  const wasAsked = useRef(asked);
  const { date } = localClock();
  const month = Number(date.slice(5, 7));
  const length = text.trim().length;
  const over = problem === 'over' && length > PLAN_TEXT_MAX_LENGTH;
  const unclear = problem === 'unclear';
  const redo = made != null;

  useEffect(() => {
    if (care) setHard(true);
  }, [care]);
  const focusField = () => document.querySelector<HTMLElement>('main textarea')?.focus();

  function submit() {
    setError(null);
    const line = text.trim();
    const found = checkPlanText(line);
    if (found === 'care') return setHard(true);
    if (found === 'too_long') return setProblem('over');
    if (found === 'empty' || found === 'too_short') {
      setError(found === 'empty' ? c.empty : c.tooShort);
      return focusField();
    }
    if (found === 'unclear' && !wasAsked.current) {
      wasAsked.current = true;
      return setProblem('unclear');
    }
    if (redo && line === made && !chips.length) return setProblem('same');
    if (!guest && !isOnline()) return setError(START_COPY.common.offline);
    const more = chips.length ? `${line}. ${chips.join(', ')}` : line;
    const full = more.length > PLAN_TEXT_MAX_LENGTH ? line : more;
    if (full !== text) onText(full);
    setChips([]);
    setProblem(null);
    onSubmit(full, wasAsked.current);
  }

  const example = c.example;
  const year = Number(startChoice({ date, hour: 12 }).end_day.slice(0, 4));
  return (
    <>
      <Screen
        top={
          <TopRow
            onBack={onBack}
            backName={c.backName}
            right={
              onLogin ? (
                <SmallAction onClick={onLogin}>{c.login}</SmallAction>
              ) : onClose ? (
                <IconButton icon="close" name={START_COPY.common.close} onClick={onClose} />
              ) : undefined
            }
          />
        }
        scrollButtons
        buttonsFirst
        second={
          over || unclear || redo ? undefined : (
            <ExampleBox
              top={16}
              tag={example.tag}
              title={example.title}
              areas={example.areas}
              centre={example.center(year)}
              listTitle={example.firstThree}
              items={example.items}
            />
          )
        }
        buttons={
          <ButtonArea endsWithText={!over}>
            <MainButton onClick={over ? onMove : submit}>
              {over
                ? c.moveAsIs
                : unclear && !chips.length
                  ? c.unclear.submitAsIs
                  : guest
                    ? c.submitGuest
                    : c.submitMember}
            </MainButton>
            {over ? null : (
              <TextButton quiet onClick={onByHand}>
                {c.writeMyself}
              </TextButton>
            )}
          </ButtonArea>
        }
      >
        <Title
          help={
            note === 'limit' ? c.keptAfterLimit : note === 'next_day' ? c.keptNextDay : undefined
          }
        >
          {c.question({ month, hasPlan })}
        </Title>
        <MultilineField
          top={16}
          name={c.fieldName}
          value={text}
          onChange={(next) => {
            onText(next);
            setError(null);
            if (problem !== 'unclear' && !(problem === 'over' && next.trim().length > 200)) {
              setProblem(null);
            }
          }}
          placeholder={c.placeholder(month)}
          count={length >= COUNT_FROM ? c.length(length) : null}
          error={over ? c.tooLong : (error ?? failure)}
        />
        {over ? null : (
          <Text small top={8}>
            {guest ? <Lines lines={c.guestNote} /> : c.memberNote}
          </Text>
        )}
        {unclear ? (
          <>
            <Text top={16} role="status">
              {c.unclear.ask}
            </Text>
            <Chips top={12}>
              {c.unclear.chips.map((chip) => (
                <Chip
                  key={chip}
                  selected={chips.includes(chip)}
                  onClick={() =>
                    setChips(
                      chips.includes(chip) ? chips.filter((one) => one !== chip) : [...chips, chip],
                    )
                  }
                >
                  {chip}
                </Chip>
              ))}
            </Chips>
          </>
        ) : redo && !over ? (
          <>
            <Text top={16} role={problem === 'same' ? 'alert' : undefined}>
              {problem === 'same' ? c.redo.same : c.redo.hint}
            </Text>
            <Text small top={8}>
              {c.redo.note}
            </Text>
          </>
        ) : null}
      </Screen>
      <HardSheet
        open={hard}
        onClose={() => {
          setHard(false);
          onCareSeen?.();
          window.setTimeout(focusField, 0);
        }}
      />
    </>
  );
}
