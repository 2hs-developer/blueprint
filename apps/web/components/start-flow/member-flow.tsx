'use client';

import {
  START_COPY,
  chooseHomeBoard,
  createStartApi,
  toAppError,
  type BoardSummary,
  type StartDraftEdit,
} from '@blueprint/client';
import {
  addHandItems,
  draftFromLines,
  isHandItem,
  moveDueDates,
  planItems,
  startPlanInput,
} from '@blueprint/core';
import type { PlanDraft, PlanFormat, PlanStart } from '@blueprint/shared-types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isOnline } from '../../lib/offline';
import {
  TERMS_VERSION,
  choiceOf,
  clearStartDraft,
  dueFrom,
  firstStep,
  localClock,
  readExtra,
  saveExtra,
  startDrafts,
  type LineNote,
} from '../../lib/start-flow';
import { getSupabase } from '../../lib/supabase';
import { loginPath } from '../../lib/paths';
import { useAccount } from '../account';
import { AgreeSheet } from './agreement';
import { NO_HAND, lineOver, moveToHand, picksOf, type Hand } from './hand';
import { LineScreen } from './line-screen';
import { MakingScreen, type MakingState } from './making-screen';
import { ManualScreen } from './manual-screen';
import { PickScreen } from './pick-screen';
import './start-flow.css';
import { useSteps } from './steps';
import { ThreeScreen, type DraftChange } from './three-screen';

const STEPS = ['line', 'making', 'three', 'pick', 'manual', 'first'] as const;
/** `pick` chooses in the AI's plan, `first` among lines written by hand. */
type Step = (typeof STEPS)[number];

const SLOW_MS = 12_000;
const GIVE_UP_MS = 30_000;
const POLL_MS = 2_000;
const sleep = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));

/** The words this plan was made from. */
const madeFrom = (row: PlanStart | null) => row?.draft?.line ?? null;

export function MemberFlow({
  boards,
  onStarted,
  waiting,
}: {
  boards: readonly BoardSummary[];
  onStarted(boardId: string): void;
  /** Shown until it is known where to go on. */
  waiting: React.ReactNode;
}) {
  const { user, profile, setProfile } = useAccount();
  const router = useRouter();
  const { step: asked, go, replace, back } = useSteps<Step>(STEPS, 'line');
  const email = user?.email ?? null;
  const viewer = useMemo(() => ({ email }), [email]);
  const api = useMemo(() => {
    const client = getSupabase();
    return client && createStartApi(client);
  }, []);
  const active = boards.filter(({ board }) => !board.is_archived);
  const hasPlan = active.length > 0;

  const [begun, setBegun] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState<LineNote>(null);
  const [unclear, setUnclear] = useState(false);
  const [care, setCare] = useState(false);
  const [hand, setHand] = useState<Hand>(NO_HAND);
  const [way, setWay] = useState<'add' | 'only'>('only');
  const [row, setRow] = useState<PlanStart | null>(null);
  const [making, setMaking] = useState<MakingState>('waiting');
  /** The plan that just came, while its boxes fill. */
  const [arrived, setArrived] = useState<PlanDraft | null>(null);
  const [putBack, setPutBack] = useState(false);
  const [january, setJanuary] = useState(false);
  const [format, setFormat] = useState<PlanFormat>('mandalart');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What waits for the agreement. */
  const [agreeFor, setAgreeFor] = useState<'line' | 'hand' | null>(null);
  const afterAgree = useRef<() => void>(() => undefined);

  const clock = localClock();
  const save = useCallback((edit: StartDraftEdit) => startDrafts.save(edit, viewer), [viewer]);

  /** The agreement given at sign-up is put on record; else it is asked for. */
  const agree = useCallback(async () => {
    if (!api) return false;
    setProfile(await api.agreeToTerms(TERMS_VERSION));
    return true;
  }, [api, setProfile]);
  const isAgreed = useCallback(async () => {
    if (profile?.agreed_at) return true;
    const { data } = (await getSupabase()?.auth.getSession()) ?? { data: { session: null } };
    return data.session?.user.user_metadata?.terms_agreed_at ? agree() : false;
  }, [profile, agree]);

  // --- Making -------------------------------------------------------------

  /** The newest run counts; leaving the screen ends them all. */
  const run = useRef(0);
  const lineOf = useRef('');
  useEffect(
    () => () => {
      run.current += 1;
    },
    [],
  );

  const make = useCallback(
    async (line: string, ask: boolean, wasAsked = false) => {
      if (!api) return;
      const mine = ++run.current;
      const old = () => mine !== run.current;
      lineOf.current = line;
      setMaking('waiting');
      setArrived(null);
      const slow = window.setTimeout(() => !old() && setMaking('slow'), SLOW_MS);
      const end = Date.now() + GIVE_UP_MS;
      const finish = (state: MakingState) => {
        window.clearTimeout(slow);
        if (!old()) setMaking(state);
      };
      const toLine = () => {
        window.clearTimeout(slow);
        if (!old()) replace('line');
      };
      let calling = ask;
      try {
        for (;;) {
          if (!isOnline()) return finish('offline');
          let result: string = 'making';
          if (calling) {
            calling = false;
            const { start_day, end_day } = choiceOf(localClock(), null, false);
            const answer = api.makePlan({ line, year: Number(end_day.slice(0, 4)), start_day });
            // The screen gives up after 30 seconds; the server goes on.
            result = await Promise.race([
              answer,
              sleep(Math.max(0, end - Date.now())).then(() => 'late'),
            ]);
            answer.catch(() => undefined);
          }
          if (old()) return;
          if (result === 'care' || result === 'no_consent' || result === 'too_many_boards') {
            void save({ pressed: false });
            if (result === 'care') {
              setCare(true);
              return toLine();
            }
            if (result === 'no_consent') {
              afterAgree.current = () => {
                go('making');
                void make(line, true);
              };
              setAgreeFor('line');
              return toLine();
            }
            setError(START_COPY.notPlaced.planLimit);
            return toLine();
          }
          const next = await api.getPlanStart();
          if (old()) return;
          setRow(next);
          const state = result === 'making' || result === 'late' ? next?.making : result;
          if (state === 'ready' && next?.draft && madeFrom(next) === line) {
            void save({ pressed: false });
            window.clearTimeout(slow);
            setPutBack(false);
            setJanuary(false);
            setError(null);
            setMaking('waiting');
            return setArrived(next.draft);
          }
          if (state === 'limited') {
            void save({ pressed: false });
            return finish('limit');
          }
          if (state === 'unclear') {
            // Asked here already: the second time it is made from what there is.
            if (wasAsked) {
              calling = true;
              wasAsked = false;
              continue;
            }
            void save({ pressed: false });
            setUnclear(true);
            return toLine();
          }
          if (state !== 'making' || Date.now() > end) {
            void save({ pressed: false });
            return finish('failed');
          }
          await sleep(POLL_MS);
          if (old()) return;
        }
      } catch (cause) {
        if (old()) return;
        const { code } = toAppError(cause);
        if (code === 'session_expired') return router.replace(loginPath('/new', 'expired'));
        if (code === 'offline') return finish('offline');
        // It failed on the way: how often in a row is on the server.
        await api.getPlanStart().then(setRow, () => undefined);
        void save({ pressed: false });
        finish('failed');
      }
    },
    [api, go, replace, router, save],
  );

  // Said at once, not when the request gives up. The words stay `pressed`.
  const inMaking = asked === 'making' && (making === 'waiting' || making === 'slow') && !arrived;
  useEffect(() => {
    if (!inMaking) return;
    const lost = () => {
      run.current += 1;
      setMaking('offline');
    };
    window.addEventListener('offline', lost);
    return () => window.removeEventListener('offline', lost);
  }, [inMaking]);

  // The server may have gone on meanwhile: look first, then ask again.
  useEffect(() => {
    if (making !== 'offline' || !api) return;
    const again = () => {
      void api.getPlanStart().then(
        (next) =>
          make(lineOf.current, !(next?.making === 'making' && next.line === lineOf.current)),
        () => undefined,
      );
    };
    if (isOnline()) {
      const timer = window.setTimeout(again, POLL_MS);
      return () => window.clearTimeout(timer);
    }
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [making, api, make]);

  const leaveMaking = () => {
    run.current += 1;
    void save({ pressed: false });
  };

  // --- Starting -----------------------------------------------------------

  const start = useCallback(
    async (plan: {
      draft: PlanDraft;
      picks: readonly string[];
      line: string | null;
      end: string | null;
      january: boolean;
      changeId: string;
      format: PlanFormat;
      leftover: PlanStart | null;
    }) => {
      if (!api) return;
      setError(null);
      if (!isOnline()) return setError(START_COPY.three.failed);
      setBusy(true);
      try {
        const { start_day, end_day } = choiceOf(localClock(), plan.end, plan.january);
        const title = (plan.draft.wish || START_COPY.three.title(end_day)).slice(0, 100).trim();
        const { board_id } = await api.startPlan(
          startPlanInput({
            draft: dueFrom(plan.draft, start_day),
            picks: plan.picks,
            title,
            line: plan.line || null,
            view_type: plan.format,
            start_day,
            end_day,
          }),
          plan.changeId,
        );
        if (plan.leftover) await api.discardPlanStart(plan.leftover).catch(() => undefined);
        await clearStartDraft().catch(() => undefined);
        onStarted(board_id);
      } catch (cause) {
        const { code } = toAppError(cause);
        setBusy(false);
        if (code === 'session_expired') return router.replace(loginPath('/new', 'expired'));
        setError(
          code === 'too_many_boards' ? START_COPY.notPlaced.planLimit : START_COPY.three.failed,
        );
      }
    },
    [api, onStarted, router],
  );

  /** Lines written by hand. The number to start with is the device's own. */
  const startByHand = useCallback(
    async (from: Hand, line: string, leftover: PlanStart | null) => {
      if (!(await isAgreed().catch(() => false))) {
        afterAgree.current = () => void startByHand(from, line, leftover);
        return setAgreeFor('hand');
      }
      const picks = picksOf(from);
      await save({ hand: { ...from, picks } });
      const read = await startDrafts.read(viewer);
      const kept = read.state === 'own' ? read.draft.hand : null;
      fallbackId.current ??= window.crypto.randomUUID();
      await start({
        draft: draftFromLines(from.items, areaName, lineOver(line)),
        picks,
        line: lineOver(line),
        end: null,
        january: false,
        changeId: kept?.change_id ?? fallbackId.current,
        format: 'mandalart',
        leftover,
      });
    },
    [isAgreed, save, start, viewer],
  );
  /** For a device that keeps nothing. */
  const fallbackId = useRef<string | null>(null);

  // --- Where to begin -----------------------------------------------------

  const opened = useRef(false);
  useEffect(() => {
    if (!api || opened.current) return;
    opened.current = true;
    void (async () => {
      const [device, server] = await Promise.all([
        startDrafts.read(viewer),
        isOnline() ? api.getPlanStart().catch(() => null) : null,
      ]);
      const extra = readExtra();
      const draft = device.state === 'own' || device.state === 'unclaimed' ? device.draft : null;
      const lines: Hand = draft?.hand ?? NO_HAND;
      setHand(lines);
      setRow(server);
      setJanuary(server !== null && extra.january === server.make_id);
      const next = firstStep(device, extra.way, server, localClock());
      setText(next.step === 'line' || next.step === 'making' ? next.line : (draft?.line ?? ''));
      const agreed = await isAgreed().catch(() => false);
      if (next.step === 'making') {
        if (agreed || !next.ask) {
          replace('making');
          setBegun(true);
          return void make(next.line, next.ask);
        }
        afterAgree.current = () => {
          go('making');
          void make(next.line, true);
        };
        setAgreeFor('line');
        replace('line');
      } else if (next.step === 'hand') {
        // Goes on by itself, and Back leads to the lines.
        void save({ pressed: false });
        replace('manual');
        setBegun(true);
        if (lines.items.length > 5) go('first');
        else void startByHand(lines, draft?.line ?? '', server);
        return;
      } else {
        if (next.step === 'line') {
          setNote(next.note);
          setUnclear(next.unclear);
        }
        const here = new URLSearchParams(window.location.search).get('step');
        if (next.step === 'three') {
          if (!here || here === 'making') replace('three');
        } else if (here && here !== 'manual') replace('line');
      }
      setBegun(true);
    })();
  }, [api, viewer, isAgreed, make, replace, go, save, startByHand]);

  // --- The plan before it starts ------------------------------------------

  /** One save after the other, each on the row the one before gave back. */
  const saved = useRef<PlanStart | null>(null);
  const saving = useRef<Promise<void>>(Promise.resolve());
  const change = (edit: DraftChange) => {
    if (!row || !api) return;
    const next = { ...row, ...edit };
    setRow(next);
    setPutBack(false);
    setError(null);
    if (!saved.current || saved.current.make_id !== row.make_id) saved.current = row;
    saving.current = saving.current.then(async () => {
      if (!saved.current) return;
      try {
        saved.current = await api.savePlanStart(saved.current, edit);
      } catch (cause) {
        // Without a connection it stays as shown and is sent with the next
        // change or the start. Changed elsewhere: that one is the plan now.
        if (toAppError(cause).code !== 'plan_changed') return;
        const fresh = await api.getPlanStart().catch(() => null);
        if (!fresh) return;
        const other = fresh.make_id !== row.make_id;
        saved.current = fresh;
        if (other) setRow(fresh);
        else saved.current = await api.savePlanStart(fresh, edit).catch(() => fresh);
      }
    });
  };

  const draft = row?.draft ?? null;
  const known = draft ? new Set(planItems(draft).map(({ id }) => id)) : null;
  const picks = row?.picks.filter((id) => known?.has(id)) ?? [];
  const choice = choiceOf(clock, draft?.end_day ?? null, january);
  const shownDraft = useMemo(
    () => draft && dueFrom(draft, choice.start_day),
    [draft, choice.start_day],
  );

  function changeJanuary(next: boolean) {
    if (!row || !draft || next === january) return;
    const from = choice.start_day;
    const to = choiceOf(clock, draft.end_day, next).start_day;
    setJanuary(next);
    saveExtra({ january: next ? row.make_id : undefined });
    change({ draft: moveDueDates(draft, from, to) });
  }

  /** Nothing chosen is no plan: the first three are back. */
  function keepOne() {
    if (picks.length > 0 || !draft) return;
    change({ picks: [...draft.starters] });
    setPutBack(true);
  }
  // Also with the browser's own back button.
  const lastStep = useRef<Step>(asked);
  useEffect(() => {
    if (lastStep.current === 'pick' && asked === 'three') keepOne();
    if (lastStep.current === 'making' && asked !== 'making' && asked !== 'three') leaveMaking();
    if (lastStep.current !== asked) setError(null);
    lastStep.current = asked;
  });

  if (!begun || !api) return waiting;

  const made = madeFrom(row);
  const redoing = draft !== null;
  const goHome = () => router.push('/');
  const step: Step =
    ((asked === 'three' || asked === 'pick') && !draft) ||
    (asked === 'making' && !lineOf.current) ||
    (asked === 'first' && hand.items.length === 0)
      ? 'line'
      : asked;

  const changeHand = (next: Hand) => {
    setHand(next);
    void save({ hand: next.text ? { ...next, picks: picksOf(next) } : null });
  };
  const byHand = () => go('manual');
  const otherPlan = chooseHomeBoard([...active], null, null)?.board.title ?? null;
  const startDraft = () =>
    row &&
    draft &&
    void saving.current.then(() =>
      start({
        draft,
        picks,
        line: made,
        end: draft.end_day,
        january,
        changeId: row.change_id,
        format,
        leftover: null,
      }),
    );
  const added = (
    draft && hand.items.length > 0 ? addHandItems(draft, hand.items, areaAdded) : null
  ) as PlanDraft | null;
  const hasAdded = draft ? planItems(draft).some(isHandItem) : false;
  const canAdd = added !== null || hasAdded || (draft !== null && draft.areas.length < 8);

  let screen;
  if (step === 'making') {
    screen = (
      <MakingScreen
        state={making}
        line={lineOf.current}
        draft={arrived}
        often={(row?.fails ?? 0) >= 2}
        otherPlan={hasPlan}
        redoing={redoing && arrived === null}
        onShown={() => {
          setArrived(null);
          replace('three');
        }}
        onQuit={() => {
          leaveMaking();
          if (hasPlan) goHome();
          else back('line');
        }}
        onAgain={() => void make(lineOf.current, true)}
        onByHand={() => {
          leaveMaking();
          byHand();
        }}
        onTomorrow={() => {
          setNote('limit');
          if (hasPlan) goHome();
          else back('line');
        }}
        onBackToPlan={() => {
          leaveMaking();
          replace('three');
        }}
      />
    );
  } else if (step === 'three' && shownDraft) {
    screen = (
      <ThreeScreen
        draft={shownDraft}
        picks={picks}
        choice={choice}
        clock={clock}
        january={january}
        onJanuary={changeJanuary}
        onChange={(edit) => {
          change(edit);
          if (edit.picks?.length === draft?.starters.length && picks.length === 0) setPutBack(true);
        }}
        putBack={putBack}
        format={format}
        onFormat={setFormat}
        otherPlan={otherPlan}
        busy={busy}
        error={error}
        onPick={() => go('pick')}
        onRedo={() => {
          setText(made ?? text);
          setUnclear(false);
          setNote(null);
          go('line');
        }}
        onStart={startDraft}
      />
    );
  } else if (step === 'pick' && shownDraft) {
    screen = (
      <PickScreen
        draft={shownDraft}
        picks={picks}
        onPicks={(next) => change({ picks: next })}
        choice={choice}
        busy={busy}
        error={error}
        onStart={startDraft}
        onBack={() => back('three')}
      />
    );
  } else if (step === 'first') {
    screen = (
      <PickScreen
        draft={draftFromLines(hand.items, areaName)}
        picks={hand.picks ?? picksOf(hand)}
        onPicks={(next) => {
          setHand({ ...hand, picks: next });
          void save({ hand: { ...hand, picks: next } });
        }}
        choice={choiceOf(clock, null, false)}
        busy={busy}
        error={error}
        onStart={() => void startByHand(hand, text, row)}
        onBack={() => back('manual')}
      />
    );
  } else if (step === 'manual') {
    const plain = choiceOf(clock, null, false);
    screen = (
      <ManualScreen
        guest={false}
        hand={hand}
        onHand={changeHand}
        line={lineOver(text)}
        start={plain.start_day}
        end={plain.end_day}
        withPlan={
          draft ? { way: canAdd ? way : 'only', canAdd, added: hasAdded, onWay: setWay } : undefined
        }
        busy={busy}
        error={error}
        onSubmit={() => {
          if (draft && canAdd && way === 'add') {
            const next = addHandItems(draft, hand.items, areaAdded);
            if (!next) return setWay('only');
            const own = picks.filter((id) => !id.startsWith('h'));
            change({ draft: next, picks: [...own, ...picksOf(hand)] });
            return go('three');
          }
          if (hand.items.length > 5) go('first');
          else void startByHand(hand, text, row);
        }}
        onBack={() => back(draft ? 'three' : 'line')}
      />
    );
  } else {
    screen = (
      <LineScreen
        key={unclear ? 'unclear' : 'line'}
        guest={false}
        hasPlan={hasPlan}
        text={text}
        onText={(line) => {
          setText(line);
          setNote(null);
          setError(null);
          void save({ line });
        }}
        made={redoing ? made : null}
        note={note}
        asked={unclear}
        care={care}
        failure={error}
        onCareSeen={() => setCare(false)}
        onSubmit={(line, wasAsked) => {
          setNote(null);
          setUnclear(false);
          void save({ line });
          go('making');
          void make(line, true, wasAsked);
        }}
        onMove={() => {
          changeHand(moveToHand(hand, text));
          byHand();
        }}
        onByHand={byHand}
        onBack={redoing ? () => back('three') : undefined}
        onClose={!redoing && hasPlan ? goHome : undefined}
      />
    );
  }

  return (
    <>
      {screen}
      <AgreeSheet
        open={agreeFor !== null}
        hand={agreeFor === 'hand'}
        onClose={() => setAgreeFor(null)}
        onAgree={async () => {
          try {
            if (!(await agree())) return false;
          } catch {
            return false;
          }
          setAgreeFor(null);
          afterAgree.current();
          return true;
        }}
      />
    </>
  );
}

/** `n` counts from 1; the copy from 0. */
const areaName = (n: number) => START_COPY.manual.area(n - 1);
const areaAdded = (n: number) =>
  n === 1 ? START_COPY.manual.addedArea : `${START_COPY.manual.addedArea} ${n}`;
