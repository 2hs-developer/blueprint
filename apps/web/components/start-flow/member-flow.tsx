'use client';

import {
  NO_HAND,
  NoConsentError,
  START_COPY,
  TERMS_VERSION,
  agreedAtSignUp,
  chooseHomeBoard,
  createBoardsApi,
  createStartApi,
  draftBack,
  draftFrom,
  firstStep,
  lineOver,
  localClock,
  moveToHand,
  newChangeId,
  periodOf,
  picksOf,
  planOfHand,
  planOfRow,
  toAppError,
  withHand,
  type BoardSummary,
  type HandLines,
  type LineNote,
  type OpenPlan,
  type StartDraftEdit,
} from '@blueprint/client';
import { isHandItem, planItems, startChoice, startPlanInput } from '@blueprint/core';
import { isCurrentTerms } from '@blueprint/shared-types';
import type { PlanDraft, PlanFormat, PlanStart } from '@blueprint/shared-types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isOnline } from '../../lib/offline';
import { afterSheets } from '../../lib/sheet-back';
import { clearStartDraft, handSent, startDrafts } from '../../lib/start-flow';
import { getSupabase } from '../../lib/supabase';
import { loginPath } from '../../lib/paths';
import { useAccount } from '../account';
import { AgreeSheet } from './agreement';
import { LineScreen } from './line-screen';
import { MakingScreen, type MakingState } from './making-screen';
import { ManualScreen } from './manual-screen';
import { madeFromHand } from './made-from-hand';
import { PickScreen } from './pick-screen';
import { createRowSaver } from './row-saver';
import './start-flow.css';
import { useSteps } from './steps';
import { ThreeScreen, type DraftChange } from './three-screen';
import { UnknownScreen } from './unknown-screen';

const STEPS = ['line', 'making', 'three', 'pick', 'manual', 'first'] as const;
/** `pick` chooses in the AI's plan, `first` among lines written by hand. */
type Step = (typeof STEPS)[number];

const SLOW_MS = 12_000;
const GIVE_UP_MS = 30_000;
const POLL_MS = 2_000;
const sleep = (ms: number) => new Promise<void>((done) => window.setTimeout(done, ms));

/** The words this plan was made from. */
const madeFrom = (row: PlanStart | null) => row?.draft?.line ?? null;

/** The plan as it is now: also with nothing picked, while that is being changed. */
function openPlan(row: PlanStart | null): OpenPlan | null {
  const plan = row && planOfRow(row);
  if (!plan) return null;
  const ids = new Set(planItems(plan.draft).map(({ id }) => id));
  return { ...plan, line: madeFrom(row), picks: row.picks.filter((id) => ids.has(id)) };
}

export function MemberFlow({
  boards,
  onStarted,
  onClose,
  waiting,
}: {
  boards: readonly BoardSummary[];
  onStarted(): void;
  /** Where to go when nothing could be read; left out where this is the only page. */
  onClose?(): void;
  /** Shown until it is known where to go on. */
  waiting: React.ReactNode;
}) {
  const { user, profile, setProfile, api: account } = useAccount();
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
  /** What the server has could not be read. */
  const [unknown, setUnknown] = useState(false);
  const [text, setText] = useState('');
  const [note, setNote] = useState<LineNote>(null);
  const [unclear, setUnclear] = useState(false);
  const [care, setCare] = useState(false);
  const [hand, setHand] = useState<HandLines>(NO_HAND);
  const [way, setWay] = useState<'add' | 'only'>('only');
  /** As the server has it, with what could not be saved yet. */
  const [row, setRow] = useState<PlanStart | null>(null);
  const saver = useMemo(() => api && createRowSaver(api, setRow), [api]);
  const [making, setMaking] = useState<MakingState>('waiting');
  /** The plan that just came, while its boxes fill. */
  const [arrived, setArrived] = useState<PlanDraft | null>(null);
  const [putBack, setPutBack] = useState(false);
  /** The plan (`make_id`) that was moved to 1 January. */
  const [januaryFor, setJanuaryFor] = useState<string | null>(null);
  const [format, setFormat] = useState<PlanFormat>('mandalart');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What waits for the agreement. */
  const [agreeFor, setAgreeFor] = useState<'line' | 'hand' | null>(null);
  const afterAgree = useRef<() => void>(() => undefined);
  /** Agreed a moment ago: when the server still says no, asking again is no help. */
  const justAgreed = useRef(false);
  /** Words changed for another try, while the plan of the ones before is looked at. */
  const edited = useRef<string | null>(null);

  const clock = localClock();
  const save = useCallback((edit: StartDraftEdit) => startDrafts.save(edit, viewer), [viewer]);

  const agree = useCallback(async () => {
    if (!api) return;
    setProfile(await api.agreeToTerms(TERMS_VERSION));
  }, [api, setProfile]);
  /**
   * Agreed to the text of today. Who signed up with it is put on record without
   * being asked again; an agreement to other words does not count.
   */
  const isAgreed = useCallback(async () => {
    if (isCurrentTerms(profile?.agreed_version)) return true;
    // The one in hand may be this device's copy, older than the agreement.
    const fresh = await account?.getProfile().catch(() => null);
    if (isCurrentTerms(fresh?.agreed_version)) return true;
    const { data } = (await getSupabase()?.auth.getSession()) ?? { data: { session: null } };
    if (!agreedAtSignUp(data.session?.user.user_metadata)) return false;
    await agree();
    return true;
  }, [profile, account, agree]);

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
      if (!api || !saver) return;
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
            const { start_day, end_day } = startChoice(localClock());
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
              if (justAgreed.current) return finish('failed');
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
          saver.adopt(next);
          const state = result === 'making' || result === 'late' ? next?.making : result;
          if (state === 'ready' && next?.draft && madeFrom(next) === line) {
            void save({ pressed: false });
            window.clearTimeout(slow);
            setPutBack(false);
            setError(null);
            edited.current = null;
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
        await api.getPlanStart().then(saver.adopt, () => undefined);
        void save({ pressed: false });
        finish('failed');
      }
    },
    [api, saver, go, replace, router, save],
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

  /** Makes the board of `plan`. Resolves with true once it is there. */
  const start = useCallback(
    async (
      plan: OpenPlan,
      options: { january?: boolean; format?: PlanFormat; leftover?: PlanStart | null } = {},
    ): Promise<'started' | 'no_consent' | 'refused' | 'failed'> => {
      if (!api) return 'failed';
      const { january = false, format: view_type = 'mandalart', leftover } = options;
      const { start_day, end_day } = periodOf(plan, localClock(), january);
      const draft = draftFrom(plan, start_day);
      const title = (draft.wish || START_COPY.three.title(end_day)).slice(0, 100).trim();
      try {
        await api.startPlan(
          startPlanInput({
            draft,
            picks: plan.picks,
            title,
            line: plan.line || null,
            view_type,
            start_day,
            end_day,
          }),
          plan.change_id,
        );
      } catch (cause) {
        if (cause instanceof NoConsentError) return 'no_consent';
        const { code } = toAppError(cause);
        if (code === 'session_expired') router.replace(loginPath('/new', 'expired'));
        else if (code === 'too_many_boards') setError(START_COPY.notPlaced.planLimit);
        else {
          setError(START_COPY.three.failed);
          return code === 'invalid_input' ? 'refused' : 'failed';
        }
        return 'failed';
      }
      if (leftover) await api.discardPlanStart(leftover).catch(() => undefined);
      return 'started';
    },
    [api, router],
  );
  /** `start_plan` wants the agreement: ask, and go on with `again` after it. */
  const askToStart = (again: () => void) => {
    if (justAgreed.current) return setError(START_COPY.three.failed);
    setError(null);
    afterAgree.current = again;
    setAgreeFor('hand');
  };

  /** For a device that keeps nothing: one number as long as the lines are the same. */
  const fallback = useRef({ of: '', id: '' });
  /** Lines written by hand. The number to start with is the device's own. */
  const startByHand = useCallback(
    async (from: HandLines, line: string, leftover: PlanStart | null) => {
      if (starting.current) return;
      const again = () => void startByHandNow.current(from, line, leftover);
      if (!(await isAgreed().catch(() => false))) {
        afterAgree.current = again;
        return setAgreeFor('hand');
      }
      setError(null);
      if (!isOnline()) return setError(START_COPY.three.failed);
      starting.current = true;
      setBusy(true);
      const { text: lines, items } = from;
      const picks = picksOf(from);
      await save({ hand: { text: lines, items, picks }, sent: true });
      const read = await startDrafts.read(viewer);
      const kept = read.state === 'own' && read.draft.hand?.text === lines ? read.draft : null;
      const of = JSON.stringify([lines, picks]);
      if (fallback.current.of !== of) fallback.current = { of, id: newChangeId() };
      const change_id = kept?.hand?.change_id ?? fallback.current.id;
      const plan = planOfHand(
        { items, picks, change_id },
        lineOver(line),
        startChoice(localClock()).start_day,
      );
      const client = getSupabase();
      const plans = client && createBoardsApi(client, 'web');
      const sent = await handSent.read(change_id);
      if (!sent && plans) {
        // The first press: remember which plans are not the one of these lines.
        const list = await plans.listBoards().catch(() => null);
        if (list) await handSent.write({ change_id, boards: list.map(({ board }) => board.id) });
      }
      let result = await start(plan, { leftover });
      // The same lines were sent before, perhaps for another first day. If that
      // worked and only its answer was lost, the plan is there already.
      if (result === 'refused' && sent && plans) {
        const titles = planItems(plan.draft).map(({ title }) => title);
        if (await madeFromHand(plans, titles, sent.boards).catch(() => false)) result = 'started';
      }
      if (result === 'started') {
        // Lines written while it was starting are not in that plan: they stay.
        const now = await startDrafts.read(viewer);
        const other =
          now.state === 'own' && now.draft.hand !== null && now.draft.hand.text !== lines;
        if (!other) await clearStartDraft().catch(() => undefined);
        return onStarted();
      }
      starting.current = false;
      setBusy(false);
      if (result === 'no_consent') askToStartNow.current(again);
    },
    [isAgreed, save, start, viewer, onStarted],
  );
  const starting = useRef(false);
  const startByHandNow = useRef(startByHand);
  const askToStartNow = useRef(askToStart);
  useEffect(() => {
    startByHandNow.current = startByHand;
    askToStartNow.current = askToStart;
  });

  // --- Where to begin -----------------------------------------------------

  const enter = useCallback(async () => {
    if (!api || !saver) return;
    const [device, server] = await Promise.all([
      startDrafts.read(viewer),
      api.getPlanStart().catch(() => undefined),
    ]);
    const next = firstStep(device, server ?? null, localClock());
    // Without a connection only what was asked for goes on, and waits for it.
    if (server === undefined && (isOnline() || next.step !== 'making')) {
      setUnknown(true);
      return setBegun(true);
    }
    setUnknown(false);
    // From now on it is this account's, also when the login runs out.
    if (device.state === 'own') void save({});
    const draft = device.state === 'own' || device.state === 'unclaimed' ? device.draft : null;
    const lines: HandLines = draft?.hand ?? NO_HAND;
    setHand(lines);
    saver.adopt(server ?? null);
    setJanuaryFor(draft?.january ?? null);
    const typed = draft?.line.trim() ? draft.line : null;
    edited.current = server?.draft && typed !== madeFrom(server) ? typed : null;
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
      else void startByHand(lines, draft?.line ?? '', server ?? null);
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
  }, [api, saver, viewer, isAgreed, make, replace, go, save, startByHand]);
  const opened = useRef(false);
  useEffect(() => {
    if (!api || opened.current) return;
    opened.current = true;
    void enter();
  }, [api, enter]);

  // --- The plan before it starts ------------------------------------------

  const januaryOf = (of: PlanStart | null) => of !== null && januaryFor === of.make_id;
  const january = januaryOf(row);
  /** The dates in it count from the day it was made; `shownDraft` has the ones of its start. */
  const plan = useMemo(() => openPlan(row), [row]);
  const period = plan && periodOf(plan, clock, january);
  const startDay = period?.start_day ?? null;
  const shownDraft = useMemo(
    () => (plan && startDay ? draftFrom(plan, startDay) : null),
    [plan, startDay],
  );
  const draft = plan?.draft ?? null;
  const picks = plan?.picks ?? [];

  const change = ({ draft: edit, picks: next }: DraftChange) => {
    if (!saver || !startDay) return;
    setPutBack(false);
    setError(null);
    saver.change({
      ...(edit
        ? {
            draft(now, of) {
              const on = openPlan({ ...of, draft: now })!;
              return draftBack(on, edit(draftFrom(on, startDay)), startDay);
            },
          }
        : {}),
      ...(next ? { picks: () => next } : {}),
    });
  };
  // What could not be saved goes as soon as there is a connection.
  useEffect(() => {
    const again = () => void saver?.flush();
    window.addEventListener('online', again);
    return () => window.removeEventListener('online', again);
  }, [saver]);

  /** Only this device knows: the dates that are kept stay as they were made. */
  function changeJanuary(next: boolean) {
    if (!row || next === january) return;
    const of = next ? row.make_id : null;
    setJanuaryFor(of);
    setError(null);
    void save({ january: of });
  }

  /** Nothing chosen is no plan: the first three are back. */
  function keepOne() {
    if (picks.length > 0 || !plan) return;
    change({ picks: plan.starters });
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
  if (unknown) {
    return (
      <UnknownScreen
        onRetry={() => {
          setBegun(false);
          void enter();
        }}
        onClose={onClose}
      />
    );
  }

  const made = madeFrom(row);
  const redoing = draft !== null;
  const goHome = () => afterSheets(() => router.push('/'));
  const step: Step =
    ((asked === 'three' || asked === 'pick') && !draft) ||
    (asked === 'making' && !lineOf.current) ||
    (asked === 'first' && hand.items.length === 0)
      ? 'line'
      : asked;

  const changeHand = (next: HandLines) => {
    const { text: lines, items } = next;
    setHand(next);
    void save({ hand: lines ? { text: lines, items, picks: picksOf(next) } : null });
  };
  const byHand = () => go('manual');
  const otherPlan = chooseHomeBoard([...active], null, null)?.board.title ?? null;
  async function startDraft() {
    if (!saver || !plan || starting.current) return;
    setError(null);
    if (!isOnline()) return setError(START_COPY.three.failed);
    starting.current = true;
    setBusy(true);
    // Another tab may have changed it meanwhile: that is what starts, with the
    // picks this button counted.
    const { row: fresh, gone } = await saver.refresh();
    const newest = openPlan(fresh);
    let result: Awaited<ReturnType<typeof start>> = 'failed';
    if (newest && newest.line === plan.line) {
      const ids = new Set(planItems(newest.draft).map(({ id }) => id));
      const chosen = plan.picks.filter((id) => ids.has(id));
      result = await start({ ...newest, picks: chosen }, { january: januaryOf(fresh), format });
    }
    // Started already, by another tab or before the answer was lost.
    if (result === 'refused' && gone) result = 'started';
    if (result === 'started') {
      await clearStartDraft().catch(() => undefined);
      return onStarted();
    }
    starting.current = false;
    setBusy(false);
    if (result === 'no_consent') askToStart(() => void startDraft());
  }
  const added = plan && hand.items.length > 0 ? withHand(plan, hand.items) : null;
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
  } else if (step === 'three' && plan && period && shownDraft) {
    screen = (
      <ThreeScreen
        plan={plan}
        draft={shownDraft}
        period={period}
        clock={clock}
        january={january}
        onJanuary={changeJanuary}
        onChange={(edit) => {
          change(edit);
          if (edit.picks === plan.starters && picks.length === 0) setPutBack(true);
        }}
        putBack={putBack}
        format={format}
        onFormat={setFormat}
        otherPlan={otherPlan}
        busy={busy}
        error={error}
        onPick={() => go('pick')}
        onRedo={() => {
          setText(edited.current ?? made ?? text);
          setUnclear(false);
          setNote(null);
          go('line');
        }}
        onStart={() => void startDraft()}
      />
    );
  } else if (step === 'pick' && plan && period && shownDraft) {
    screen = (
      <PickScreen
        plan={plan}
        draft={shownDraft}
        onPicks={(next) => change({ picks: next })}
        period={period}
        busy={busy}
        error={error}
        onStart={() => void startDraft()}
        onBack={() => back('three')}
      />
    );
  } else if (step === 'first') {
    const { start_day } = startChoice(clock);
    const own = planOfHand(
      { items: hand.items, picks: picksOf(hand), change_id: '' },
      lineOver(text),
      start_day,
    );
    screen = (
      <PickScreen
        plan={{ ...own, picks: picksOf(hand) }}
        draft={draftFrom(own, start_day)}
        onPicks={(next) => changeHand({ ...hand, picks: next })}
        period={periodOf(own, clock, false)}
        busy={busy}
        error={error}
        onStart={() => void startByHand(hand, text, row)}
        onBack={() => back('manual')}
      />
    );
  } else if (step === 'manual') {
    const plain = startChoice(clock);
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
            if (!added) return setWay('only');
            change({
              draft: (now) => withHand({ ...plan!, draft: now }, hand.items)?.draft ?? now,
              picks: added.picks,
            });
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
          if (redoing) edited.current = line;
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
          justAgreed.current = false;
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
            await agree();
          } catch (cause) {
            const { code, message } = toAppError(cause);
            return code === 'offline' ? START_COPY.common.offline : message;
          }
          justAgreed.current = true;
          setAgreeFor(null);
          afterAgree.current();
          return null;
        }}
      />
    </>
  );
}
