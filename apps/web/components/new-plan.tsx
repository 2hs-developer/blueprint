'use client';

import {
  COPY,
  NEW_PLAN_CHIPS,
  NEW_PLAN_MAX_LENGTH,
  createNewPlanFlow,
  createPlanInFormat,
  defaultPlanYear,
  deviceClock,
  draftPlan,
  newPlanBlocker,
  repeatsOfPlan,
  type NewPlanFlow,
} from '@blueprint/client';
import type { PlanFormat } from '@blueprint/shared-types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { PlanApis } from '../lib/boards';
import { focusHeading } from '../lib/sheet-focus';
import { CloseIcon, LeftIcon } from './icons';
import { FormatPicker } from './plan-formats';
import { LivePreview, PlanPreview } from './plan-preview';
import { Button, ConfirmDialog, ErrorBanner, Message, useToast } from './ui';

/**
 * S-02: write a line or two, look at the draft, start. Used by `/new` and by
 * the home while there is no board. The board is created only at the very
 * end, once (see `createNewPlanFlow`).
 */
export function NewPlan({ apis, nav }: { apis: PlanApis; nav?: ReactNode }) {
  const router = useRouter();
  const { toast, show } = useToast();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [flow] = useState<NewPlanFlow>(() =>
    createNewPlanFlow({
      draft: (input, year) => draftPlan(apis.client, input, year),
      create: createPlanInFormat(apis.boards, apis.formats),
    }),
  );
  const state = useSyncExternalStore(flow.subscribe, flow.getState, flow.getState);
  // Leaving the screen drops a draft that is still on its way.
  useEffect(() => () => flow.backToInput(), [flow]);

  const blocker = newPlanBlocker(text);

  useEffect(() => {
    if (state.step !== 'created') return;
    router.replace(state.drafted ? `/?board=${state.boardId}` : `/b/${state.boardId}`);
  }, [state, router]);

  // The button that was pressed is gone: go on where the answer starts.
  const { step } = state;
  useEffect(() => {
    if (step === 'preview' || step === 'failed') focusHeading();
  }, [step]);

  /** Shown above the button: a toast would lie on the button to press again. */
  const createError = 'createError' in state ? state.createError : null;
  /** The board is made: only saving the text again is offered, never another plan. */
  const textNotSaved = 'textNotSaved' in state && state.textNotSaved === true;

  function start() {
    if (blocker) {
      setAsked(true);
      return;
    }
    if (!navigator.onLine) {
      show(COPY.newPlan.offline);
      return;
    }
    flow.start(text, defaultPlanYear(new Date()));
  }

  if (state.step === 'waiting' || state.step === 'created') {
    const slow = state.step === 'waiting' && state.slow;
    const creating = state.step === 'created' || state.creating;
    return (
      <main className="screen is-plain" aria-busy="true">
        <div className="nav">
          {creating ? null : (
            <button
              type="button"
              className="icon-btn"
              aria-label={COPY.newPlan.cancel}
              onClick={flow.backToInput}
            >
              <CloseIcon />
            </button>
          )}
        </div>
        <div className="message" role="status">
          <span className="mini-board" aria-hidden="true">
            {Array.from({ length: 9 }, (_, index) => (
              <span key={index} className="skeleton" />
            ))}
          </span>
          <h1 className="title">{COPY.newPlan.waiting}</h1>
          <p className="muted">{slow ? COPY.newPlan.waitingSlow : COPY.newPlan.waitingHelp}</p>
        </div>
        <div className="bottom">
          {slow ? (
            <Button variant="secondary" busy={creating} onClick={flow.startBlank}>
              {COPY.newPlan.skipWaiting}
            </Button>
          ) : null}
        </div>
        {toast}
      </main>
    );
  }

  const back = (
    <div className="nav">
      <button
        type="button"
        className="icon-btn"
        aria-label={COPY.common.back}
        disabled={state.step !== 'input' && (state.creating || textNotSaved)}
        onClick={flow.backToInput}
      >
        <LeftIcon />
      </button>
    </div>
  );

  if (state.step === 'failed') {
    const limited = state.reason === 'rate_limited';
    return (
      <main className="screen is-plain">
        {back}
        {textNotSaved && createError ? (
          <Message title={createError} />
        ) : (
          <Message
            title={limited ? COPY.newPlan.limited : COPY.newPlan.failed}
            help={limited ? COPY.newPlan.limitedHelp : COPY.newPlan.failedHelp}
          />
        )}
        <div className="bottom">
          {createError && !textNotSaved ? <ErrorBanner message={createError} /> : null}
          {limited || textNotSaved ? null : (
            <Button disabled={state.creating} onClick={start}>
              {COPY.newPlan.again}
            </Button>
          )}
          <Button
            variant={limited || textNotSaved ? 'primary' : 'ghost'}
            busy={state.creating}
            onClick={flow.startBlank}
          >
            {textNotSaved
              ? COPY.common.retry
              : limited
                ? COPY.newPlan.fillMyselfOnly
                : COPY.newPlan.fillMyself}
          </Button>
        </div>
        {toast}
      </main>
    );
  }

  if (state.step === 'preview') {
    const choose = (format: PlanFormat) => {
      flow.chooseFormat(format);
      window.scrollTo(0, 0);
    };
    const picker = (
      <FormatPicker value={state.format} disabled={state.creating} onChoose={choose} />
    );
    const repeats = repeatsOfPlan(state.plan, deviceClock().today).length > 0;
    return (
      <main className="screen is-plain">
        {back}
        <div className="lead">
          <h1 className="title">{state.plan.core_goal}</h1>
          <p>{repeats ? COPY.newPlan.repeatHelp : COPY.newPlan.formatHelp}</p>
        </div>
        {/* A low screen has no room for it at the bottom; only one is ever shown. */}
        <div className="picker-top">{picker}</div>
        <PlanPreview draft={state.plan} format={state.format} onChoose={choose} />
        <div className="bottom is-sticky is-action">
          {createError ? <ErrorBanner message={createError} /> : null}
          <div className="picker-bottom">{picker}</div>
          <Button busy={state.creating} onClick={flow.accept}>
            {COPY.newPlan.accept}
          </Button>
        </div>
        {toast}
      </main>
    );
  }

  const problem = asked ? blocker : null;
  return (
    <main className="screen is-plain">
      {nav ?? (
        <div className="nav">
          <Link
            href="/"
            className="icon-btn"
            aria-label={COPY.common.back}
            onClick={(event) => {
              if (!text.trim()) return;
              event.preventDefault();
              setLeaving(true);
            }}
          >
            <LeftIcon />
          </Link>
        </div>
      )}
      <form
        className="screen-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          start();
        }}
      >
        <div className="lead">
          <h1 className="title">{COPY.newPlan.title}</h1>
          <p>{COPY.newPlan.help}</p>
        </div>
        <textarea
          className="input textarea plan-input"
          aria-label={COPY.newPlan.label}
          placeholder={COPY.newPlan.placeholder}
          value={text}
          maxLength={NEW_PLAN_MAX_LENGTH}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? 'plan-problem' : undefined}
          onChange={(event) => setText(event.target.value)}
        />
        {problem ? (
          <p id="plan-problem" className="field-error" role="alert">
            {problem}
          </p>
        ) : null}
        <div className="chips plan-examples">
          {NEW_PLAN_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="chip"
              onClick={() => setText(chip.text)}
            >
              {chip.label}
            </button>
          ))}
        </div>
        <LivePreview text={text} />
        <div className="bottom">
          {/* Stays pressable so that a press can say what is missing. */}
          <Button type="submit" aria-disabled={blocker !== null}>
            {COPY.newPlan.submit}
          </Button>
        </div>
      </form>
      <ConfirmDialog
        open={leaving}
        title={COPY.newPlan.leaveTitle}
        message={COPY.newPlan.leaveHelp}
        confirmLabel={COPY.newPlan.leave}
        cancelLabel={COPY.newPlan.stay}
        keep
        onConfirm={() => {
          if (navigator.onLine) return router.push('/');
          setLeaving(false);
          show(COPY.common.offline);
        }}
        onClose={() => setLeaving(false)}
      />
      {toast}
    </main>
  );
}
