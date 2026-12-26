'use client';

import { LEGAL, START_COPY } from '@blueprint/client';
import { useState } from 'react';
import { CheckLine, ErrorText, Lines, MainButton, Sheet, SmallAction, Text } from '../start';

const c = START_COPY.agree;
export type Agreed = readonly [terms: boolean, privacy: boolean];
export type LegalName = 'terms' | 'privacy';
export const NOT_AGREED: Agreed = [false, false];

export function LegalText({ name }: { name: LegalName }) {
  return LEGAL[name].paragraphs.map((paragraph, index) => (
    <Text key={paragraph} top={index ? 12 : 0}>
      {paragraph}
    </Text>
  ));
}

export function Agreement({
  agreed,
  onChange,
  onView,
}: {
  agreed: Agreed;
  onChange(agreed: Agreed): void;
  onView(name: LegalName): void;
}) {
  const line = (index: 0 | 1, key: LegalName) => (
    <CheckLine
      key={key}
      checked={agreed[index]}
      onChange={(value) => onChange(index ? [agreed[0], value] : [value, agreed[1]])}
      small={index ? <Lines lines={c.privacyNote} /> : null}
      action={
        <SmallAction flush="end" aria-label={c.viewName(c[key])} onClick={() => onView(key)}>
          {c.view}
        </SmallAction>
      }
    >
      {c.required(c[key])}
    </CheckLine>
  );
  return (
    <>
      <CheckLine
        lined
        checked={agreed[0] && agreed[1]}
        onChange={(value) => onChange([value, value])}
      >
        {c.all}
      </CheckLine>
      {line(0, 'terms')}
      {line(1, 'privacy')}
    </>
  );
}

/** S-start-06: for someone whose agreement is not on record. Resolves with false when it was not saved. */
export function AgreeSheet({
  open,
  hand,
  onAgree,
  onClose,
}: {
  open: boolean;
  hand: boolean;
  onAgree(): Promise<boolean>;
  onClose(): void;
}) {
  const [agreed, setAgreed] = useState(NOT_AGREED);
  const [view, setView] = useState<LegalName | null>(null);
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const all = agreed[0] && agreed[1];
  return (
    <Sheet
      open={open}
      onClose={() => (view ? setView(null) : onClose())}
      title={view ? c[view] : c.title}
    >
      {view ? (
        <LegalText name={view} />
      ) : (
        <>
          <Agreement agreed={agreed} onChange={setAgreed} onView={setView} />
          {all ? null : (
            <Text small top={16} id="agree-why">
              {c.why}
            </Text>
          )}
          {state === 'failed' ? <ErrorText top={16}>{START_COPY.common.offline}</ErrorText> : null}
          <MainButton
            disabled={!all}
            busy={state === 'busy'}
            aria-describedby={all ? undefined : 'agree-why'}
            onClick={() => {
              setState('busy');
              void onAgree().then((saved) => setState(saved ? 'idle' : 'failed'));
            }}
          >
            {hand ? c.submitStart : c.submitPlan}
          </MainButton>
        </>
      )}
    </Sheet>
  );
}
