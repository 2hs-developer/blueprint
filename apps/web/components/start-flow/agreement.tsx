'use client';

import { START_COPY, legalNotices } from '@blueprint/client';
import { useState } from 'react';
import { PROVIDERS } from '../../lib/start-flow';
import { CheckLine, ErrorText, Lines, MainButton, Sheet, SmallAction, Text } from '../start';

const c = START_COPY.agree;
/** These screens are only there with the new sign-up. */
const LEGAL = legalNotices('new', PROVIDERS);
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

/** S-start-06: for someone whose agreement is not on record. Resolves with why it was not saved, or null. */
export function AgreeSheet({
  open,
  hand,
  onAgree,
  onClose,
}: {
  open: boolean;
  hand: boolean;
  onAgree(): Promise<string | null>;
  onClose(): void;
}) {
  const [agreed, setAgreed] = useState(NOT_AGREED);
  const [view, setView] = useState<LegalName | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const all = agreed[0] && agreed[1];
  return (
    <Sheet
      open={open}
      levels={view ? 2 : 1}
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
          {error ? <ErrorText top={16}>{error}</ErrorText> : null}
          <MainButton
            disabled={!all}
            busy={busy}
            aria-describedby={all ? undefined : 'agree-why'}
            onClick={() => {
              setBusy(true);
              setError(null);
              void onAgree().then((why) => {
                setBusy(false);
                setError(why);
              });
            }}
          >
            {hand ? c.submitStart : c.submitPlan}
          </MainButton>
        </>
      )}
    </Sheet>
  );
}
