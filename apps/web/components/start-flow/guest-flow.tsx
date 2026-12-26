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
  type StartDraftEdit,
  type StartProvider,
  type StartWay,
} from '@blueprint/client';
import { checkPlanText, startChoice } from '@blueprint/core';
import { useEffect, useRef, useState } from 'react';
import { startDrafts } from '../../lib/start-flow';
import { getSupabase } from '../../lib/supabase';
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
const STEPS = HAS_PROVIDERS ? ALL : ALL.filter((step) => step !== 'join' && step !== 'login');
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

  useEffect(() => {
    let gone = false;
    void startDrafts.read(null).then((read) => {
      if (gone || read.state !== 'own') return;
      const { draft } = read;
      if (!touched.current.text) setText(draft.line);
      if (!touched.current.hand && draft.hand) setHand(draft.hand);
      if (draft.email) {
        leftBy.current = draft.email;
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

  async function onProvider(provider: StartProvider) {
    const client = getSupabase();
    if (!client) return;
    const { error } = await client.auth.signInWithOAuth({
      provider: provider as Parameters<typeof client.auth.signInWithOAuth>[0]['provider'],
      options: { redirectTo: `${window.location.origin}/` },
    });
    if (error) throw error;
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
        onProvider={onProvider}
        onMail={() => go(step === 'login' ? 'maillogin' : 'mailjoin')}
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
