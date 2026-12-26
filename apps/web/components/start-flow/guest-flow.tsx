'use client';

import {
  NO_HAND,
  isValidEmail,
  lineOver,
  localClock,
  moveToHand,
  picksOf,
  wayOf,
  type HandLines,
  readSocialReturn,
  type SocialProblem,
  type SocialProvider,
  type StartDraftEdit,
  type StartWay,
} from '@blueprint/client';
import { checkPlanText, startChoice } from '@blueprint/core';
import { useEffect, useRef, useState } from 'react';
import { startDrafts } from '../../lib/start-flow';
import { safeNextPath } from '../../lib/paths';
import { leaveFor } from '../../lib/social';
import { endTrip, readTrip, type Trip } from '../../lib/social-trip';
import { useAccount } from '../account';
import {
  HAS_PROVIDERS,
  MailJoinScreen,
  MailLoginScreen,
  MailScreen,
  WaysScreen,
  type Kept,
} from './account-screens';
import { LineScreen } from './line-screen';
import { ManualScreen } from './manual-screen';
import './start-flow.css';
import { useSteps } from './steps';

const ALL = ['line', 'manual', 'join', 'mailjoin', 'mail', 'login', 'maillogin'] as const;
type Step = (typeof ALL)[number];
/** By a simple login only, or by e-mail in a build without one (D-69). */
const NOT_HERE: readonly Step[] = HAS_PROVIDERS
  ? ['mailjoin', 'mail', 'maillogin']
  : ['join', 'login'];
const STEPS = ALL.filter((step) => !NOT_HERE.includes(step));
const JOIN: Step = HAS_PROVIDERS ? 'join' : 'mailjoin';
const LOGIN: Step = HAS_PROVIDERS ? 'login' : 'maillogin';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** From the first line to the login. What is typed stays on this device. */
export function GuestFlow({
  start = 'line',
  notice,
}: {
  start?: 'line' | 'join' | 'login';
  notice?: string | null;
}) {
  const { api } = useAccount();
  const first = start === 'join' ? JOIN : start === 'login' ? LOGIN : 'line';
  const { step: asked, go, replace, back } = useSteps<Step>(STEPS, first);
  const [text, setText] = useState('');
  const [hand, setHand] = useState<HandLines>(NO_HAND);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /** What the button was last pressed for. */
  const [way, setWay] = useState<StartWay | null>(null);
  /** Written or pressed in this visit, not left here by someone else. */
  const mine = useRef(false);
  /** The address that the words of an earlier visit were typed for. */
  const leftBy = useRef<string | null>(null);
  /** The address they were given to in this visit. */
  const owner = useRef<string | null>(null);
  const touched = useRef({ text: false, hand: false });
  /** Why a simple login did not work. */
  const [problem, setProblem] = useState<{
    provider: SocialProvider;
    what: SocialProblem;
  } | null>(null);
  /** What this page knew before it was left for a simple login that came to nothing. */
  const trip = useRef<Trip | null | undefined>(undefined);
  const leaving = useRef(false);

  useEffect(() => {
    if (trip.current !== undefined) return;
    const from = readTrip();
    trip.current = from;
    if (!from) return;
    endTrip();
    mine.current = from.words.mine;
    owner.current = from.words.givenTo;
    // Supabase brings some errors to the first page. Without any word the person went back.
    const said = readSocialReturn(window.location.href);
    if (said) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
      replace(from.step);
    }
    const what =
      from.problem === undefined
        ? said && 'problem' in said
          ? said.problem
          : 'stopped'
        : from.problem;
    if (what) setProblem({ provider: from.provider, what });
  }, [replace]);
  // The same page again, as it was left: the browser kept it.
  useEffect(() => {
    const seen = (event: PageTransitionEvent) => {
      const from = event.persisted && leaving.current ? readTrip() : null;
      leaving.current = false;
      if (!from) return;
      endTrip();
      setProblem({ provider: from.provider, what: 'stopped' });
    };
    window.addEventListener('pageshow', seen);
    return () => window.removeEventListener('pageshow', seen);
  }, []);

  useEffect(() => {
    let gone = false;
    void startDrafts.read(null).then((read) => {
      if (gone || read.state !== 'own') return;
      const { draft } = read;
      if (!touched.current.text) setText(draft.line);
      if (!touched.current.hand && draft.hand) setHand(draft.hand);
      if (draft.email) {
        // Given to that address in this visit is not left by an earlier one.
        leftBy.current = trip.current ? trip.current.words.leftBy : draft.email;
        if (draft.pressed) setEmail((typed) => typed || draft.email!);
      }
      if (draft.pressed) setWay(wayOf(draft));
    });
    return () => {
      gone = true;
    };
  }, []);

  const save = (edit: StartDraftEdit) => startDrafts.save(edit, null);
  function changeText(line: string) {
    touched.current.text = true;
    mine.current = true;
    setText(line);
    void save({ line, ...emptied(line, hand.text) });
  }
  /** Once nothing of the words is left, they belong to nobody. */
  function emptied(line: string, lines: string): StartDraftEdit {
    if (leftBy.current === null || line.trim() || lines.trim()) return {};
    leftBy.current = null;
    return { email: null, pressed: false };
  }
  function changeHand(next: HandLines) {
    touched.current.hand = true;
    mine.current = true;
    setHand(next);
    const { text: lines, items } = next;
    void save({
      hand: lines ? { text: lines, items, picks: picksOf(next) } : null,
      ...emptied(text, lines),
    });
  }
  function press(next: StartWay) {
    mine.current = true;
    setWay(next);
    void save({ pressed: true, way: next });
    go(JOIN);
  }
  /** Someone who wrote something and then says they are a member. */
  function toLogin(from: StartWay) {
    const written = from === 'line' && mine.current && checkPlanText(text) === 'ok';
    if (written && !way) {
      setWay('line');
      void save({ pressed: true, way: 'line' });
    }
    go(LOGIN);
  }

  const kept: Kept =
    way === 'hand' && hand.items.length > 0
      ? { kind: 'items', count: hand.items.length }
      : way && text.trim()
        ? { kind: 'text', text: text.trim() }
        : null;

  /**
   * The words go on by themselves only for the one who wrote them. What was
   * typed for another account in an earlier visit keeps that address, so nobody
   * else sees it after signing in. Written here, but given to another address
   * before: shown, and this person presses the button.
   */
  const beforeSignIn = async (joining: boolean) => {
    if (!text.trim() && hand.items.length === 0) return;
    if (leftBy.current !== null && !same(leftBy.current, email)) return;
    const other = !joining && owner.current !== null && !same(owner.current, email);
    if (other) return void (await save({ email: null, pressed: false }));
    const theirs = mine.current || leftBy.current !== null;
    await save({ email: email.trim(), ...(theirs ? {} : { pressed: false }) });
  };

  /** Who signs in is only known on the way back: `/auth/return` gives the words out. */
  async function onProvider(provider: SocialProvider, from: 'join' | 'login') {
    if (leaving.current) return;
    leaving.current = true;
    setProblem(null);
    const { pathname, search } = window.location;
    const what = await leaveFor({
      provider,
      step: from,
      from: `${pathname}${search}`,
      next: safeNextPath(new URLSearchParams(search).get('next')),
      words: {
        any: text.trim() !== '' || hand.items.length > 0,
        mine: mine.current,
        leftBy: leftBy.current,
        givenTo: owner.current,
      },
    });
    if (!what) return;
    leaving.current = false;
    endTrip();
    setProblem({ provider, what });
  }

  // The password is not kept: after a reload it is asked for once more.
  const step: Step = asked === 'mail' && (!password || !isValidEmail(email)) ? 'maillogin' : asked;
  if (!api) return null;

  if (step === 'manual') {
    const { start_day, end_day } = startChoice(localClock());
    return (
      <ManualScreen
        guest
        hand={hand}
        onHand={changeHand}
        line={lineOver(text)}
        start={start_day}
        end={end_day}
        onSubmit={() => press('hand')}
        onBack={() => back('line')}
      />
    );
  }
  if (step === 'join' || step === 'login') {
    return (
      <WaysScreen
        key={step}
        returning={step === 'login'}
        kept={kept}
        notice={notice}
        problem={problem}
        onProvider={(provider) => void onProvider(provider, step)}
        onLogin={step === 'join' ? () => go('login') : undefined}
        onBack={() => back('line')}
      />
    );
  }
  if (step === 'mailjoin') {
    return (
      <MailJoinScreen
        api={api}
        email={email}
        onEmail={setEmail}
        kept={kept}
        beforeSignIn={beforeSignIn}
        onJoined={(chosen) => {
          setPassword(chosen);
          owner.current = email.trim();
          go('mail');
        }}
        onLogin={() => go(LOGIN)}
        onBack={() => back(HAS_PROVIDERS ? 'join' : 'line')}
      />
    );
  }
  if (step === 'mail') {
    return (
      <MailScreen
        api={api}
        email={email}
        password={password}
        onFix={() => {
          setPassword('');
          back('mailjoin');
        }}
        onLogin={() => go(LOGIN)}
        onBack={() => back('mailjoin')}
      />
    );
  }
  if (step === 'maillogin') {
    return (
      <MailLoginScreen
        api={api}
        email={email}
        onEmail={setEmail}
        kept={kept}
        notice={notice}
        beforeSignIn={beforeSignIn}
        onOtherWay={() => replace(LOGIN)}
        onBack={() => back(HAS_PROVIDERS ? 'login' : 'line')}
      />
    );
  }
  return (
    <LineScreen
      guest
      text={text}
      onText={changeText}
      onSubmit={() => press('line')}
      onMove={() => {
        changeHand(moveToHand(hand, text));
        go('manual');
      }}
      onByHand={() => go('manual')}
      onLogin={() => toLogin('line')}
    />
  );
}
