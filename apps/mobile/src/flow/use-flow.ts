import {
  COPY,
  createBoardsApi,
  createStartApi,
  agreedAtSignUp,
  draftBack,
  draftFrom,
  firstStep,
  lineOver,
  localClock,
  newChangeId,
  periodOf,
  planOfHand,
  planOfRow,
  samePicks,
  withChips,
  withHand,
  isValidEmail,
  isValidPassword,
  toAppError,
  NoConsentError,
  START_COPY,
  TERMS_VERSION,
  type AppError,
  type BoardSummary,
  giveWords,
  wayOf,
  wordsOf,
  type HandDraft,
  type LeavingWords,
  type OpenPlan,
  type SocialProblem,
  type SocialProvider,
  type StartDraft,
  type StartDraftEdit,
  type StartDraftRead,
  type StartWay,
} from '@blueprint/client';
import {
  checkPlanText,
  linesOver,
  readPlanLines,
  splitPlanText,
  startChoice,
  startPlanInput,
  type HandItem,
} from '@blueprint/core';
import {
  isCurrentTerms,
  type PlanDraft,
  type PlanFormat,
  type PlanStart,
} from '@blueprint/shared-types';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useAccount } from '../account';
import { isOnline, onOnlineChange } from '../lib/network';
import { social } from '../lib/social';
import { PROVIDERS, getSupabase, webLink } from '../lib/supabase';
import { announce } from '../plan/sheets';
import { forgetStart, keeper, readShape, saveShape, startDrafts } from './drafts';
import type { Arrived, Went } from './social';
import {
  NOTHING_LEFT,
  isTheirs,
  leftAfter,
  madeFromHand,
  madeSince,
  redoLineOf,
  type Left,
} from './whose';

export type FlowScreen =
  | 'write'
  | 'join'
  | 'login'
  | 'mailJoin'
  | 'mailLogin'
  | 'mail'
  | 'making'
  | 'three'
  | 'pick'
  | 'manual';

const ACCOUNT_SCREENS: readonly FlowScreen[] = ['join', 'login', 'mail', 'mailLogin', 'mailJoin'];

/** What the agreement is asked for: a plan of the line, of the list, or to start one. */
type AgreeFor = StartWay | 'start';

type HandText = Omit<HandDraft, 'change_id'>;
const NO_HAND: HandText = { text: '', items: [], picks: [] };

const SLOW_MS = 12_000;
const FAILED_MS = 30_000;
const POLL_MS = 2_000;
const FILL_MS = 90;
const LEAVE_MS = 700;
const MAIL_CHECK_MS = 20_000;
const MAIL_CHECKS = 15;
const RESEND_S = 60;
const SAVE_MS = 600;

export type MakingPhase = 'making' | 'slow' | 'failed' | 'limited' | 'offline';

export interface Making {
  phase: MakingPhase;
  /** It did not work more than once: writing by hand comes first. */
  twice: boolean;
  /** The areas that are there already, once the answer is. */
  areas: readonly { title: string; count: number }[];
}

export type WriteNote = 'empty' | 'tooShort' | 'tooLong' | 'offline' | 'planLimit' | null;

/** Where signing up and in begins. Without a simple login that is the e-mail itself. */
export const HAS_PROVIDERS = PROVIDERS.length > 0;
const TO_JOIN: FlowScreen = HAS_PROVIDERS ? 'join' : 'mailJoin';
const TO_LOGIN: FlowScreen = HAS_PROVIDERS ? 'login' : 'mailLogin';

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
const { mailJoin: JOIN, mailLogin: LOGIN, mail: MAIL, three: THREE } = START_COPY;

export interface FlowEntry {
  /** The screen a link asked for, over the first one. */
  first?: 'join' | 'login';
  /** Where to go after signing in, when nothing is waiting here. */
  next?: string;
}

/**
 * The first flow from one line to a started plan. All of it is one screen of
 * the router, so nothing typed is lost between its steps; `stack` is the way
 * back. What was typed is also on the device (`startDrafts`), and a plan the AI
 * made is on the server until it starts.
 */
export function useFlow({ first, next: goTo }: FlowEntry = {}) {
  const account = useAccount();
  const { status, user, profile, profileLoaded, setProfile, api: accountApi } = account;
  const router = useRouter();
  const client = getSupabase();
  const start = useMemo(() => (client ? createStartApi(client) : null), [client]);
  const boardsApi = useMemo(() => (client ? createBoardsApi(client, 'app') : null), [client]);
  const member = status === 'signed_in';
  const viewer = useMemo(() => (user ? { id: user.id, email: user.email } : null), [user]);

  const [stack, setStack] = useState<readonly FlowScreen[]>(
    first ? ['write', first === 'join' ? TO_JOIN : TO_LOGIN] : ['write'],
  );
  const screen = stack.at(-1) ?? 'write';
  /** Whose things are shown: a member's are read first. */
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [boards, setBoards] = useState<readonly BoardSummary[]>([]);
  /** What there is could not be read: not the same as nothing being there. */
  const [unknown, setUnknown] = useState(false);

  // --- What was written ---------------------------------------------------------
  const [line, setLineState] = useState('');
  const [note, setNote] = useState<WriteNote>(null);
  /** Under the question: the text waited since yesterday, or for tomorrow. */
  const [kept, setKept] = useState<'limit' | 'nextDay' | null>(null);
  /** Null: not asked. Else the chips that were chosen. */
  const [asked, setAsked] = useState<readonly string[] | null>(null);
  const askedOnce = useRef(false);
  const [redo, setRedo] = useState<'hint' | 'same' | null>(null);
  const [care, setCare] = useState(false);
  /** What was changed for another try, while the plan from before is looked at. */
  const redoLine = useRef<string | null>(null);

  const [hand, setHandState] = useState<HandText>(NO_HAND);
  const handId = useRef(newChangeId());
  const [handMode, setHandMode] = useState<'add' | 'only'>('add');

  // --- The plan -------------------------------------------------------------------
  /** As it was last read: what a save must match. */
  const rowNow = useRef<PlanStart | null>(null);
  const [makeId, setMakeId] = useState<string | null>(null);
  const setRow = (next: PlanStart | null) => {
    rowNow.current = next;
    setMakeId(next?.make_id ?? null);
  };
  const [aiPlan, setAiPlan] = useState<OpenPlan | null>(null);
  const [handPlan, setHandPlan] = useState<OpenPlan | null>(null);
  const plan = handPlan ?? aiPlan;
  const [clock, setClock] = useState(localClock);
  /** The plan that was moved to 1 January; another one starts as usual. */
  const [januaryFor, setJanuaryFor] = useState<string | null>(null);
  const keyOf = (of: OpenPlan) => (of.source === 'hand' ? of.change_id : makeId);
  const isJanuary = (of: OpenPlan) => januaryFor !== null && januaryFor === keyOf(of);
  const january = plan !== null && isJanuary(plan);
  const [shape, setShape] = useState<PlanFormat>('mandalart');
  const [putBack, setPutBack] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  // --- Making -----------------------------------------------------------------------
  const [making, setMaking] = useState<Making>({ phase: 'making', twice: false, areas: [] });
  /** The newest attempt; an older one has nothing to say any more. */
  const run = useRef(0);

  // --- Signing in ---------------------------------------------------------------------
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agreed, setAgreed] = useState({ terms: false, privacy: false });
  const [errors, setErrors] = useState<{
    email?: string;
    password?: string;
    agree?: string;
    form?: string;
  }>({});
  const [forgot, setForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resends, setResends] = useState(0);
  const [resendIn, setResendIn] = useState(0);
  const [mailNote, setMailNote] = useState<string>(MAIL.notSeen);
  /** The sheet that asks to agree, with what comes after it. */
  const [agreeFor, setAgreeFor] = useState<AgreeFor | null>(null);
  /** Agreed a moment ago: when the server still says no, asking again is no help. */
  const justAgreed = useRef(false);
  /** The button was pressed in this visit: go on by itself after signing in. */
  const intent = useRef<StartWay | null>(null);
  /** The same, for what the sign-up screens say is kept. */
  const [way, setWay] = useState<StartWay | null>(null);
  const wayNow = useRef<StartWay | null>(null);
  const keepsFor = (what: StartWay | null) => {
    wayNow.current = what;
    setWay(what);
  };
  const press = (what: StartWay) => {
    intent.current = what;
    keepsFor(what);
    keeper.keep({ way: what, pressed: true });
  };
  /** Written in this visit. */
  const mine = useRef(false);
  /** What an earlier visit left in the fields, and for whom. */
  const left = useRef<Left>(NOTHING_LEFT);
  /** The address they were given to in this visit. */
  const givenTo = useRef<string | null>(null);
  /** Signed in at another company and not here yet: the agreement is missing. */
  const arrived = useRef<{ person: Arrived; words: LeavingWords; agreed: boolean } | null>(null);
  const [problem, setProblem] = useState<{
    provider: SocialProvider;
    what: SocialProblem;
  } | null>(null);
  /** The password did not fit: perhaps they came another way. */
  const [elsewhere, setElsewhere] = useState(false);

  const active = boards.filter(({ board }) => !board.is_archived);
  const hasPlan = active.length > 0;

  const go = (next: FlowScreen) => setStack((now) => (now.at(-1) === next ? now : [...now, next]));
  const reset = (...screens: FlowScreen[]) => setStack(screens);
  const leave = useCallback(
    (board?: string) => router.dismissTo({ pathname: '/', params: board ? { board } : {} }),
    [router],
  );

  // --- Kept on the device while typing ------------------------------------------------
  const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const flush = useCallback(() => {
    clearTimeout(typing.current);
    return keeper.flush(viewer);
  }, [viewer]);
  const keep = useCallback(
    (edit: StartDraftEdit) => {
      keeper.keep(edit);
      clearTimeout(typing.current);
      typing.current = setTimeout(() => void flush(), SAVE_MS);
    },
    [flush],
  );
  useEffect(() => {
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') setClock(localClock());
      else void flush();
    });
    return () => {
      app.remove();
      void flush();
    };
  }, [flush]);

  /** Typed over what somebody left: once nothing of it is there, it is nobody's. */
  function typedOver(now: Parameters<typeof leftAfter>[1]) {
    mine.current = true;
    const had = left.current.email !== null;
    left.current = leftAfter(left.current, now);
    if (had && left.current.email === null) keep({ email: null });
  }

  function setLine(next: string) {
    setLineState(next);
    setNote(null);
    setKept(null);
    if (redo === 'same') setRedo('hint');
    typedOver({ line: next });
    keep({ line: next.slice(0, 5000), pressed: false });
  }

  function setHand(next: HandText) {
    setHandState(next);
    setStartError(null);
    typedOver({ hand: next.text });
    keep({ hand: next.text.trim() === '' ? null : next, pressed: false });
  }
  const setHandText = (text: string) => {
    const items = readPlanLines(text, hand.items);
    const ids = new Set(items.map((item) => item.id));
    setHand({ text, items, picks: hand.picks.filter((id) => ids.has(id)) });
  };

  // --- Making the plan --------------------------------------------------------------------
  const readRow = async () => {
    const next = await start!.getPlanStart();
    setRow(next);
    return next;
  };

  async function reveal(mine: number, ready: PlanStart) {
    const opened = planOfRow(ready);
    if (!opened) return setMaking({ phase: 'failed', twice: ready.fails >= 2, areas: [] });
    const areas = opened.draft.areas.map(({ title, items }) => ({ title, count: items.length }));
    for (let shown = 1; shown <= areas.length; shown += 1) {
      setMaking({ phase: 'making', twice: false, areas: areas.slice(0, shown) });
      await wait(FILL_MS);
      if (mine !== run.current) return;
    }
    await wait(LEAVE_MS);
    if (mine !== run.current) return;
    setAiPlan(opened);
    setHandPlan(null);
    setPutBack(false);
    setStartError(null);
    setClock(localClock());
    setRedo(null);
    redoLine.current = null;
    reset('write', 'three');
  }

  /**
   * `again`: only looks what became of it; the server may still be at work.
   * `quiet`: tried again without a connection, which is said until it works.
   */
  async function make(text: string, again = false, quiet = false) {
    if (!start) return;
    run.current += 1;
    const mine = run.current;
    const current = () => mine === run.current;
    const began = Date.now();
    const agreedNow = justAgreed.current;
    justAgreed.current = false;
    if (!quiet) setMaking({ phase: 'making', twice: false, areas: [] });
    setStack((now) => [...now.filter((one) => one === 'write' || one === 'three'), 'making']);
    const timers = [
      setTimeout(() => {
        if (current())
          setMaking((now) => (now.areas.length > 0 || quiet ? now : { ...now, phase: 'slow' }));
      }, SLOW_MS),
      setTimeout(() => {
        if (!current()) return;
        run.current += 1;
        fail(rowNow.current?.fails ?? 0);
      }, FAILED_MS),
    ];
    const over = () => timers.forEach(clearTimeout);
    const fail = (fails: number) => {
      over();
      setMaking({ phase: 'failed', twice: fails >= 2, areas: [] });
    };
    try {
      const now = localClock();
      const choice = startChoice(now);
      let result = again
        ? ('making' as const)
        : await start.makePlan({
            line: text,
            year: Number(choice.end_day.slice(0, 4)),
            start_day: choice.start_day,
          });
      if (!current()) return over();
      let state: PlanStart | null = null;
      if (result === 'making') {
        while (Date.now() - began < FAILED_MS) {
          state = await readRow();
          if (!current()) return over();
          if (state?.making !== 'making') break;
          await wait(POLL_MS);
          if (!current()) return over();
        }
        if (!state) return fail(0);
        result = state.making;
      } else if (result === 'ready' || result === 'failed') state = await readRow();
      if (!current()) return over();
      // The server has it now: nothing goes on by itself any more.
      void startDrafts.save({ pressed: false }, viewer);
      over();
      switch (result) {
        case 'ready':
          return state ? await reveal(mine, state) : fail(0);
        case 'unclear':
          askedOnce.current = true;
          setAsked([]);
          return reset('write');
        case 'limited':
          return setMaking({ phase: 'limited', twice: false, areas: [] });
        case 'care':
          setCare(true);
          return reset('write');
        case 'no_consent':
          if (agreedNow) return fail(0);
          setAgreeFor('line');
          return reset('write');
        case 'too_many_boards':
          setNote('planLimit');
          return reset('write');
        default:
          return fail(state?.fails ?? 0);
      }
    } catch (cause) {
      over();
      if (!current()) return;
      const { code } = toAppError(cause);
      if (code === 'offline') setMaking({ phase: 'offline', twice: false, areas: [] });
      else fail(rowNow.current?.fails ?? 0);
    }
  }
  const makeNow = useRef(make);
  useEffect(() => {
    makeNow.current = make;
  });

  // Connected or opened again: the plan may be there by now.
  const waiting = screen === 'making' && making.phase === 'offline';
  useEffect(() => {
    if (!waiting) return;
    const look = () => isOnline() && void makeNow.current(line.trim(), false, true);
    const stop = onOnlineChange(look);
    // A request can fail while the phone says it is connected.
    const timer = setInterval(look, 5_000);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [waiting, line]);

  const stopMaking = () => {
    run.current += 1;
  };

  // --- Starting -----------------------------------------------------------------------------
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  /** Changes of the AI's plan go to the server, one after the other. */
  function keepPlan(next: OpenPlan) {
    if (next.source === 'hand') {
      setHandPlan(next);
      setHand({ ...hand, picks: [...next.picks] });
      return;
    }
    setAiPlan(next);
    saving.current = saving.current.then(async () => {
      const read = rowNow.current;
      if (!read || !start) return;
      try {
        const edit = { draft: next.draft, picks: [...next.picks] };
        setRow(await start.savePlanStart(read, edit));
      } catch (cause) {
        // Another device changed it: what is on this screen is still what starts.
        if (toAppError(cause).code === 'plan_changed') await readRow().catch(() => undefined);
      }
    });
  }

  const period = plan ? periodOf(plan, clock, january) : null;
  const draft = plan && period ? draftFrom(plan, period.start_day) : null;

  const setPicks = (picks: readonly string[]) => {
    if (!plan) return;
    setPutBack(false);
    setStartError(null);
    keepPlan({ ...plan, picks });
  };
  const setDraft = (next: PlanDraft, picks?: readonly string[]) => {
    if (!plan || !period) return;
    setStartError(null);
    keepPlan({
      ...plan,
      draft: draftBack(plan, next, period.start_day),
      picks: picks ?? plan.picks,
    });
  };
  /** Nothing picked cannot start: the first ones come back, and it is said. */
  const atLeastOne = () => {
    if (!plan || plan.picks.length > 0) return;
    keepPlan({ ...plan, picks: plan.starters });
    setPutBack(plan.source === 'ai');
    if (plan.source === 'ai') announce(THREE.putBack);
  };

  /** What waits for the agreement. */
  const toStart = useRef<OpenPlan | null>(null);
  async function begin(what: OpenPlan | null = plan) {
    if (!what || !start || starting) return;
    const now = localClock();
    setClock(now);
    const span = periodOf(what, now, isJanuary(what));
    const agreedNow = justAgreed.current;
    justAgreed.current = false;
    setStarting(true);
    setStartError(null);
    try {
      await saving.current;
      const from = draftFrom(what, span.start_day);
      const wish = from.wish.trim();
      const { board_id } = await start.startPlan(
        startPlanInput({
          draft: from,
          picks: what.picks,
          title: wish === '' ? COPY.newPlan.core : wish,
          line: what.line,
          view_type: shape,
          start_day: span.start_day,
          end_day: span.end_day,
        }),
        what.change_id,
      );
      clearTimeout(typing.current);
      await forgetStart();
      // A plan of the AI that was not wanted would come back next time.
      const row = rowNow.current;
      if (what.source === 'hand' && row) await start.discardPlanStart(row).catch(() => undefined);
      leave(board_id);
    } catch (cause) {
      const { code } = toAppError(cause);
      setStarting(false);
      if (cause instanceof NoConsentError && !agreedNow) {
        toStart.current = what;
        return setAgreeFor('start');
      }
      setStartError(
        code === 'too_many_boards' || code === 'limit_reached'
          ? START_COPY.notPlaced.planLimit
          : code === 'offline'
            ? START_COPY.common.offline
            : THREE.failed,
      );
    }
  }

  // --- The buttons of the first screen -----------------------------------------------------
  /** Whether the AI may read it: said once, and the server asks as well. */
  const consented = isCurrentTerms(profile?.agreed_version);

  function submitLine() {
    const text = withChips(line, asked ?? []);
    const found = checkPlanText(text);
    if (found === 'care') return setCare(true);
    if (found === 'empty') return setNote('empty');
    if (found === 'too_long') return setNote('tooLong');
    if (found === 'too_short') return setNote('tooShort');
    if (found === 'unclear' && !askedOnce.current) {
      askedOnce.current = true;
      return setAsked([]);
    }
    if (redo && aiPlan && text === aiPlan.line) return setRedo('same');
    if (!isOnline()) return setNote('offline');
    setAsked(null);
    setKept(null);
    setLineState(text);
    mine.current = true;
    press('line');
    keeper.keep({ line: text });
    void flush();
    if (!member) return go(TO_JOIN);
    if (!consented) return setAgreeFor('line');
    void make(text);
  }

  /** What was too long for the AI becomes a list. */
  function moveAsIs() {
    setHandText(splitPlanText(line).join('\n'));
    setNote(null);
    go('manual');
  }

  const added = aiPlan && hand.items.length > 0 ? withHand(aiPlan, hand.items) : null;
  /** With an AI plan that still has room: the lines can go into it. */
  const canAdd =
    aiPlan !== null && (hand.items.length === 0 ? withHand(aiPlan, SAMPLE) : added) !== null;
  const adds = canAdd && handMode === 'add';

  function submitHand() {
    if (linesOver(hand.items) > 0) return;
    if (adds && aiPlan) {
      const next = withHand(aiPlan, hand.items);
      if (!next) return;
      setHandPlan(null);
      keepPlan(next);
      return reset('write', 'three');
    }
    if (hand.items.length === 0) return;
    mine.current = true;
    press('hand');
    keeper.keep({ hand });
    void flush();
    if (!isOnline()) return setStartError(START_COPY.common.offline);
    if (!member) return go(TO_JOIN);
    if (!consented) return setAgreeFor('hand');
    void startHand();
  }
  const opening = useRef(false);
  async function startHand(from: HandText = hand, over: string = line) {
    if (opening.current) return;
    opening.current = true;
    // The number on the device is the one that is asked with, also when the
    // answer is lost and the app is opened again: then it is the same plan.
    await flush();
    const read = await startDrafts.read(viewer);
    if ((read.state === 'own' || read.state === 'unclaimed') && read.draft.hand) {
      handId.current = read.draft.hand.change_id;
    }
    opening.current = false;
    const now = localClock();
    const opened = planOfHand(
      { items: from.items, picks: from.picks, change_id: handId.current },
      lineOver(over),
      startChoice(now).start_day,
    );
    setHandPlan(opened);
    setClock(now);
    setStartError(null);
    if (from.items.length > 5) go('pick');
    else void begin(opened);
  }

  // --- After signing in ----------------------------------------------------------------------
  /** Reads what there is for this person and goes on where they were. */
  async function resume() {
    if (!start || !boardsApi) return;
    const who = userId ?? null;
    await flush();
    const online = isOnline();
    const [device, server, all, shown] = await Promise.all([
      startDrafts.read(viewer),
      member && online ? start.getPlanStart().catch(() => undefined) : member ? undefined : null,
      member && !online ? undefined : member ? boardsApi.listBoards().catch(() => undefined) : [],
      readShape(who),
    ]);
    // Somebody else by now, or quicker than the device.
    if (resumedFor.current !== who || (!member && mine.current)) return;
    if (server === undefined || all === undefined) {
      setReadyFor(who);
      return setUnknown(true);
    }
    // A device that keeps nothing: what is on the screen is all there is.
    const found: StartDraftRead =
      device.state === 'none' && mine.current ? { state: 'own', draft: onScreen() } : device;
    const draft = found.state === 'own' || found.state === 'unclaimed' ? found.draft : null;
    handId.current = draft?.hand?.change_id ?? newChangeId();
    setHandState(draft?.hand ?? NO_HAND);
    setLineState(draft?.line ?? '');
    if (!member) {
      left.current = {
        email: draft?.email ?? null,
        line: !!draft?.line.trim(),
        hand: !!draft?.hand,
      };
      if (draft?.email) setEmail((now) => now || draft.email!);
      if (HAS_PROVIDERS) void pickUpNow.current();
      return;
    }

    const clock = localClock();
    const next = firstStep(found, server, clock);
    const signedInHere = cameAsGuest.current;
    // The answer to "start" may have been lost: look before asking again.
    let made: string | null = null;
    if (next.step === 'hand' && draft?.hand && !signedInHere) {
      try {
        made = await madeOf(draft.hand.items, draft.saved_at, all);
      } catch {
        setReadyFor(who);
        return setUnknown(true);
      }
    }
    // Said on the sign-up screen: written down before anything is asked.
    const agreed = await agreedAlready();
    if (resumedFor.current !== who) return;
    const pressedHere = intent.current;
    cameAsGuest.current = false;
    intent.current = null;
    setUnknown(false);
    setBoards(all);
    setRow(server);
    setAiPlan(server ? planOfRow(server) : null);
    setJanuaryFor(draft?.january ?? null);
    if (shown) setShape(shown);
    if (made) {
      await forgetStart();
      return leave(made);
    }
    setReadyFor(who);

    switch (next.step) {
      case 'hand': {
        reset('write', 'manual');
        if (!agreed) return setAgreeFor('hand');
        // A longer list only opens what to pick; a short one would start.
        const { hand: list } = draft!;
        if (list && (signedInHere || list.items.length > 5)) void startHand(list, draft!.line);
        return;
      }
      case 'making':
        setLineState(next.line);
        if (next.ask && !agreed) {
          reset('write');
          return setAgreeFor('line');
        }
        return void make(next.line, !next.ask);
      case 'three': {
        const made = server?.line ?? '';
        redoLine.current =
          draft && draft.line.trim() !== '' && draft.line !== made ? draft.line : null;
        setLineState(made);
        return reset('write', 'three');
      }
      default:
    }
    setLineState(next.line);
    // Someone who only came back sees what they left.
    const typedHere = !!draft?.line.trim() && next.line === draft.line;
    if (signedInHere && !typedHere) {
      if (goTo && goTo !== '/') return router.replace(goTo as '/');
      if (all.some(({ board }) => !board.is_archived)) return leave();
    }
    reset('write');
    if (next.note) setKept(next.note === 'limit' ? 'limit' : 'nextDay');
    if (next.unclear) {
      askedOnce.current = true;
      setAsked([]);
    }
    if (pressedHere === 'line' && checkPlanText(next.line) === 'care') setCare(true);
  }

  /** What is in the fields, in the shape the device would have kept. */
  function onScreen(): StartDraft {
    const now = new Date().toISOString();
    return {
      line,
      line_at: now,
      pressed: intent.current !== null,
      way: intent.current,
      january: null,
      email: null,
      hand: hand.text.trim() === '' ? null : { ...hand, change_id: handId.current },
      saved_at: now,
    };
  }

  /** The plan that the list became already, if it did. */
  async function madeOf(
    items: HandDraft['items'],
    savedAt: string,
    all: readonly BoardSummary[],
  ): Promise<string | null> {
    const since = all.filter(({ board }) => madeSince(board.created_at, savedAt));
    const plans = await Promise.all(since.map(({ board }) => boardsApi!.getBoard(board.id)));
    return madeFromHand(
      items,
      savedAt,
      plans.flatMap((one) =>
        one
          ? [
              {
                id: one.board.id,
                created_at: one.board.created_at,
                titles: one.goals.map((goal) => goal.title),
              },
            ]
          : [],
      ),
    );
  }

  /**
   * Agreed to the present text on this account. Who signed up by e-mail agreed
   * on that screen; the login itself remembers it, and here it is written down.
   * Everybody else is asked.
   */
  async function agreedAlready(): Promise<boolean> {
    if (!client || !start) return false;
    const known = profile ?? (await accountApi?.getProfile().catch(() => null)) ?? null;
    if (isCurrentTerms(known?.agreed_version)) return true;
    const { data } = await client.auth.getSession();
    if (!agreedAtSignUp(data.session?.user.user_metadata)) return false;
    try {
      setProfile(await start.agreeToTerms(TERMS_VERSION));
      return true;
    } catch {
      return false;
    }
  }

  const resumeNow = useRef(resume);
  useEffect(() => {
    resumeNow.current = resume;
  });
  const userId = user?.id;
  const settled = status === 'guest' || (member && (profileLoaded || !!account.profileError));
  const cameAsGuest = useRef(false);
  const resumedFor = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (!settled) return;
    const who = userId ?? null;
    if (resumedFor.current === who) return;
    resumedFor.current = who;
    if (who === null) cameAsGuest.current = true;
    void resumeNow.current();
  }, [settled, userId]);

  async function agree() {
    if (arrived.current) return agreeAndEnter();
    if (!start || busy) return;
    const next = agreeFor;
    setBusy(true);
    setErrors({});
    try {
      setProfile(await start.agreeToTerms(TERMS_VERSION));
      setAgreeFor(null);
      setBusy(false);
      justAgreed.current = true;
      if (next === 'hand') void startHand();
      else if (next === 'line') void make(line.trim());
      else if (next === 'start' && toStart.current) void begin(toStart.current);
    } catch (cause) {
      setBusy(false);
      setErrors({ form: formError(toAppError(cause)) });
    }
  }

  // --- With another company -------------------------------------------------------------------
  /** Words are given out on the way back: only then is it known who signed in. */
  const wordsNow = (): LeavingWords => ({
    any: line.trim() !== '' || hand.items.length > 0,
    mine: mine.current,
    leftBy: left.current.email,
    givenTo: givenTo.current,
  });

  async function withProvider(provider: SocialProvider) {
    if (busy) return;
    setProblem(null);
    const here = arrived.current;
    if (here?.person.provider === provider) {
      return here.agreed ? void (await enter()) : askArrived(here.words);
    }
    arrived.current = null;
    if (!isOnline()) return setProblem({ provider, what: 'offline' });
    setBusy(true);
    await flush();
    const words = wordsNow();
    const step = screen === 'login' ? 'login' : 'join';
    await came(provider, words, await social.leave({ provider, step, words }));
    setBusy(false);
  }

  async function came(provider: SocialProvider, words: LeavingWords, went: Went) {
    if ('problem' in went) return setProblem({ provider, what: went.problem });
    const person = went.arrived;
    const agreed = await social.hasAgreed(person);
    arrived.current = { person, words, agreed };
    if (!agreed) return askArrived(words);
    await enter();
  }

  /** S-start-06 over this screen. Closing it stays here, and the button asks again. */
  function askArrived(words: LeavingWords) {
    const { viewer: who } = arrived.current!.person;
    setAgreeFor(wayNow.current === 'line' && wordsOf(words, who) === 'theirs' ? 'line' : 'start');
  }

  async function agreeAndEnter() {
    const here = arrived.current;
    if (!here || busy) return;
    setBusy(true);
    setErrors({});
    try {
      await social.agree(here.person);
      here.agreed = true;
      setAgreeFor(null);
      await enter();
    } catch (cause) {
      setErrors({ form: formError(toAppError(cause)) });
    }
    setBusy(false);
  }

  /** The words get their owner first: the flow reads them as soon as the app is signed in. */
  async function enter() {
    const here = arrived.current;
    if (!here) return;
    const { person, words } = here;
    await flush();
    await giveWords(startDrafts, words, person.viewer);
    if (wordsOf(words, person.viewer) !== 'theirs' || !words.mine) {
      intent.current = null;
      keepsFor(null);
    }
    const what = await social.enter(person);
    if (what) setProblem({ provider: person.provider, what });
    else arrived.current = null;
  }

  /** Android closed the app behind the browser, or they finished there later. */
  async function pickUp() {
    if (member) return;
    const back = await social.pickUp();
    if (!back) return;
    const { provider, step, words } = back.trip;
    mine.current = words.mine;
    left.current = { ...left.current, email: words.leftBy };
    givenTo.current = words.givenTo;
    const read = await startDrafts.read(null);
    if (read.state === 'own' && read.draft.pressed) keepsFor(wayOf(read.draft));
    reset('write', step);
    setProblem(null);
    setBusy(true);
    await came(provider, words, await back.went);
    setBusy(false);
  }
  const pickUpNow = useRef(pickUp);
  useEffect(() => {
    pickUpNow.current = pickUp;
  });
  useEffect(() => {
    if (HAS_PROVIDERS) return social.onReturn(() => void pickUpNow.current());
  }, []);

  // --- E-mail --------------------------------------------------------------------------------
  const formError = ({ code, message }: AppError) =>
    code === 'offline' ? START_COPY.common.offline : message;

  function editEmail(value: string) {
    setEmail(value);
    setErrors({});
    setElsewhere(false);
    setForgot(false);
  }
  function editPassword(value: string) {
    setPassword(value);
    setErrors({});
    setElsewhere(false);
    setForgot(false);
  }

  /** Words go on by themselves only for the one who wrote them. */
  async function beforeSignIn() {
    arrived.current = null;
    await flush();
    if (line.trim() === '' && hand.items.length === 0) return;
    const address = email.trim();
    if (isTheirs(left.current, mine.current, address)) {
      await startDrafts.save({ email: address }, null);
      givenTo.current = address;
      return;
    }
    // Words of somebody else keep their address. Of nobody: shown, not sent.
    intent.current = null;
    keepsFor(null);
    if (left.current.email === null) await startDrafts.save({ pressed: false }, null);
  }

  async function join() {
    if (!accountApi || busy) return;
    const wrong = {
      ...(!isValidEmail(email) ? { email: JOIN.emailWrong } : {}),
      ...(!isValidPassword(password) ? { password: JOIN.passwordShort } : {}),
      ...(agreed.terms && agreed.privacy ? {} : { agree: JOIN.agreeMissing }),
    };
    setErrors(wrong);
    if (Object.keys(wrong).length > 0) return;
    if (!isOnline()) return setErrors({ form: START_COPY.common.offline });
    setBusy(true);
    await beforeSignIn();
    const waitForMail = () => {
      setMailNote(MAIL.notSeen);
      setResends(0);
      setResendIn(RESEND_S);
      go('mail');
    };
    try {
      const { status: result } = await accountApi.signUp({
        email,
        password,
        terms_version: TERMS_VERSION,
        redirectTo: webLink('/auth/confirm'),
      });
      if (result === 'confirm_email') waitForMail();
    } catch (cause) {
      const error = toAppError(cause);
      if (error.code === 'already_registered') {
        // With the right password it is simply a login. Otherwise nobody is
        // told that the address is known here.
        await accountApi.signIn(email, password).catch(waitForMail);
      } else if (error.code === 'weak_password') setErrors({ password: error.message });
      else setErrors({ form: formError(error) });
    }
    setBusy(false);
  }

  async function login() {
    if (!accountApi || busy) return;
    if (!isValidEmail(email)) return setErrors({ email: LOGIN.emailWrong });
    if (password === '') return setErrors({ password: LOGIN.noMatch });
    if (!isOnline()) return setErrors({ form: START_COPY.common.offline });
    setBusy(true);
    setErrors({});
    await beforeSignIn();
    try {
      await accountApi.signIn(email, password);
    } catch (cause) {
      const error = toAppError(cause);
      if (error.code === 'invalid_credentials') {
        setErrors({ password: LOGIN.noMatch });
        setElsewhere(true);
      } else if (error.code === 'email_not_confirmed') {
        setMailNote(MAIL.notConfirmed);
        setResendIn(0);
        go('mail');
      } else setErrors({ form: formError(error) });
    }
    setBusy(false);
  }

  async function forgotPassword() {
    if (!accountApi || busy) return;
    if (email.trim() === '') return setErrors({ email: LOGIN.forgotNoEmail });
    if (!isValidEmail(email)) return setErrors({ email: LOGIN.emailWrong });
    setErrors({});
    try {
      await accountApi.requestPasswordReset(email, webLink('/auth/confirm?mode=recovery'));
      setForgot(true);
    } catch (cause) {
      setErrors({ form: formError(toAppError(cause)) });
    }
  }

  /** `asked`: the person says it was pressed, so an answer is due. */
  async function checkMail(asked: boolean) {
    if (!accountApi || password === '') {
      // The app was closed meanwhile and passwords are never kept.
      if (asked) go('mailLogin');
      return;
    }
    if (asked) setBusy(true);
    try {
      await accountApi.signIn(email, password);
    } catch (cause) {
      const { code } = toAppError(cause);
      if (asked) {
        setMailNote(code === 'offline' ? START_COPY.common.offline : MAIL.notConfirmed);
        announce(code === 'offline' ? START_COPY.common.offline : MAIL.notConfirmed);
      }
    }
    if (asked) setBusy(false);
  }
  const checkNow = useRef(checkMail);
  useEffect(() => {
    checkNow.current = checkMail;
  });
  const onMail = screen === 'mail' && !member;
  useEffect(() => {
    if (!onMail) return;
    let left = MAIL_CHECKS;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active' || left <= 0) return;
      left -= 1;
      void checkNow.current(false);
    }, MAIL_CHECK_MS);
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkNow.current(false);
    });
    return () => {
      clearInterval(timer);
      app.remove();
    };
  }, [onMail]);
  const counting = onMail && resendIn > 0;
  useEffect(() => {
    if (!counting) return;
    const timer = setInterval(() => setResendIn((now) => Math.max(0, now - 1)), 1000);
    return () => clearInterval(timer);
  }, [counting]);

  async function resend() {
    if (!accountApi || resendIn > 0) return;
    setResendIn(RESEND_S);
    let said: string;
    try {
      await accountApi.resendConfirmation(email, webLink('/auth/confirm'));
      said = resends === 0 ? MAIL.sentAgain : MAIL.sentOften;
      setResends(resends + 1);
    } catch (cause) {
      const { code } = toAppError(cause);
      said = code === 'offline' ? START_COPY.common.offline : MAIL.cannotSend;
      if (code === 'offline') setResendIn(0);
    }
    setMailNote(said);
    announce(said);
  }
  function fixMail() {
    setPassword('');
    setErrors({});
    setStack((now) => [
      ...now.filter((one) => one !== 'mail' && one !== 'mailLogin' && one !== 'mailJoin'),
      'mailJoin',
    ]);
  }

  /** Who wrote something and then says they are a member wants a plan of it. */
  function toLogin() {
    if (!intent.current && mine.current && checkPlanText(line) === 'ok') {
      press('line');
      keeper.keep({ line });
    }
    openLogin();
  }
  function openLogin() {
    setErrors({});
    setProblem(null);
    setPassword('');
    setForgot(false);
    setElsewhere(false);
    setStack((now) => [...now.filter((one) => one !== TO_LOGIN && one !== 'mailLogin'), TO_LOGIN]);
  }

  // --- Going back -------------------------------------------------------------------------------
  function back() {
    if (starting) return;
    if (unknown) return leave();
    setErrors({});
    setProblem(null);
    setStartError(null);
    if (screen === 'write') {
      if (redo && aiPlan) {
        setRedo(null);
        redoLine.current = line;
        setLineState(aiPlan.line ?? '');
        return reset('write', 'three');
      }
      if (hasPlan) leave();
      return;
    }
    if (screen === 'making') return quit();
    if (screen === 'three') {
      if (hasPlan) return leave();
      return startRedo();
    }
    if (screen === 'pick') atLeastOne();
    if (screen === 'manual' || screen === 'pick') setHandPlan(null);
    if (screen === 'mailJoin' || screen === 'mailLogin') setPassword('');
    if (member && ACCOUNT_SCREENS.includes(screen)) {
      return reset('write');
    }
    setStack((now) => (now.length > 1 ? now.slice(0, -1) : now));
  }

  /** "그만두기" and "내일 할게요": what was written stays. */
  function quit(tomorrow = false) {
    stopMaking();
    if (tomorrow && !hasPlan) setKept('limit');
    if (hasPlan) return leave();
    reset('write');
  }
  /** After a new try that did not work: the plan from before is still there. */
  function backToPlan() {
    stopMaking();
    setRedo(null);
    redoLine.current = line;
    reset('write', 'three');
  }
  function startRedo() {
    setLineState(redoLineOf(redoLine.current, aiPlan?.line ?? null, line));
    setRedo('hint');
    setAsked(null);
    askedOnce.current = false;
    reset('write');
  }

  const changed = plan ? !samePicks(plan.picks, plan.starters) : false;
  return {
    ready: !member || readyFor === userId,
    /** Null: read. Else what to do about it. */
    unknown: unknown ? { retry: () => void resumeNow.current(), close: () => leave() } : null,
    screen,
    member,
    hasPlan,
    boards,
    active,
    go,
    back,
    leave,
    write: {
      line,
      setLine,
      note,
      kept,
      asked,
      setAsked,
      redo,
      submit: submitLine,
      moveAsIs,
    },
    care,
    closeCare: () => setCare(false),
    account: {
      email,
      editEmail,
      password,
      editPassword,
      agreed,
      setAgreed(next: { terms: boolean; privacy: boolean }) {
        setAgreed(next);
        setErrors((now) => ({ ...now, agree: undefined }));
      },
      errors,
      busy,
      problem,
      withProvider,
      elsewhere,
      byMail() {
        setErrors({});
        setProblem(null);
        go(screen === 'login' ? 'mailLogin' : 'mailJoin');
      },
      otherWay: openLogin,
      toLogin,
      /** What is waiting for the person, for the words over the fields. */
      has:
        way === 'hand' && hand.items.length > 0
          ? ('items' as const)
          : way && line.trim() !== ''
            ? ('text' as const)
            : ('nothing' as const),
      join,
      login,
      forgot,
      forgotPassword,
      agreeFor,
      agree,
      closeAgree() {
        setAgreeFor(null);
        setErrors({});
      },
    },
    mail: {
      note: mailNote,
      often: resends > 1,
      resendIn,
      resend,
      fix: fixMail,
      pressed: () => checkMail(true),
    },
    making: {
      ...making,
      again: () => void make(line.trim()),
      quit,
      canGoBack: aiPlan !== null,
      backToPlan,
      byHand() {
        stopMaking();
        setStack((now) => [...now.filter((one) => one !== 'making'), 'manual']);
      },
    },
    plan: {
      open: plan,
      draft,
      period,
      changed,
      putBack,
      clock,
      january: january && !!period?.january,
      setJanuary(on: boolean) {
        const next = on && plan ? keyOf(plan) : null;
        setJanuaryFor(next);
        keep({ january: next });
      },
      /** The start without a choice of the person. */
      usualStart: startChoice(clock).word,
      setPicks,
      setDraft,
      atLeastOne,
      shape,
      setShape(next: PlanFormat) {
        setShape(next);
        if (userId) void saveShape(userId, next);
      },
      starting,
      error: startError,
      begin: () => void begin(),
      redo: startRedo,
    },
    hand: {
      ...hand,
      setText: setHandText,
      setItems: (items: HandItem[]) => setHand({ ...hand, items }),
      /** There is a plan of the AI that is not started yet. */
      besideAi: aiPlan !== null,
      canAdd,
      adds,
      setMode: setHandMode,
      submit: submitHand,
      /** Lines that were added to the plan before. */
      hasAdded:
        aiPlan?.draft.areas.some((area) => area.items.some((item) => item.id.startsWith('h'))) ??
        false,
    },
  };
}

/** One line, to ask whether there would be room. */
const SAMPLE = readPlanLines('a');

export type Flow = ReturnType<typeof useFlow>;
