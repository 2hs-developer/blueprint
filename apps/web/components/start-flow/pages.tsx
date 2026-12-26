'use client';

import { START_COPY, type BoardSummary } from '@blueprint/client';
import { useRouter } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { readAuthLink } from '../../app/auth/confirm/link';
import { usePlanApis } from '../../lib/boards';
import { isOnline } from '../../lib/offline';
import { safeNextPath } from '../../lib/paths';
import { wantsPlan } from '../../lib/start-flow';
import { useAccount, useRequireUser } from '../account';
import { Waiting } from '../plan/main';
import { ButtonArea, MainButton, RoundPicture, Screen, Text, Title, TopRow } from '../start';
import { SetupNeeded } from '../ui';
import { GuestFlow } from './guest-flow';
import { MemberFlow } from './member-flow';
import { UnknownScreen } from './unknown-screen';

/** `/new`: another plan, or going on with one that was asked for before signing in. */
export function NewPlanFlow() {
  const ready = useRequireUser();
  const apis = usePlanApis();
  const router = useRouter();
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!ready || !apis) return;
    let gone = false;
    // Only says whether there is another plan; the new one does not wait for more.
    apis.boards.listBoards().then(
      (list) => !gone && setBoards(list),
      () => !gone && setFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [ready, apis, attempt]);

  const onStarted = useCallback(() => router.replace('/'), [router]);
  const onClose = useCallback(() => router.push('/'), [router]);
  if (ready && failed) {
    return (
      <UnknownScreen
        onRetry={() => {
          setFailed(false);
          setAttempt(attempt + 1);
        }}
        onClose={onClose}
      />
    );
  }
  if (!ready || !boards) return <Waiting />;
  return (
    <Suspense fallback={<Waiting />}>
      <MemberFlow boards={boards} waiting={<Waiting />} onStarted={onStarted} onClose={onClose} />
    </Suspense>
  );
}

/** `/login` and `/signup`: the same screens, opened in the middle. */
export function AccountPage({ start }: { start: 'join' | 'login' }) {
  const { status, user } = useAccount();
  const router = useRouter();
  const [expired, setExpired] = useState(false);
  const email = user?.email ?? null;

  useEffect(() => {
    setExpired(new URLSearchParams(window.location.search).get('reason') === 'expired');
  }, []);
  useEffect(() => {
    if (status !== 'signed_in') return;
    const next = safeNextPath(new URLSearchParams(window.location.search).get('next'));
    void wantsPlan({ email }).then((wants) => router.replace(wants && isOnline() ? '/new' : next));
  }, [status, email, router]);

  if (status === 'unconfigured') return <SetupNeeded />;
  if (status !== 'guest') return <Waiting />;
  return (
    <Suspense fallback={<Waiting />}>
      <GuestFlow start={start} notice={expired ? START_WORDS.expired : null} />
    </Suspense>
  );
}

/** Words without a place in docs/screens yet. */
const START_WORDS = { expired: '로그인이 만료됐어요. 다시 로그인해 주세요.' } as const;

/**
 * S-start-08: the mail was pressed. In the browser that signed up the login is
 * there and it goes straight on; anywhere else this only says where to go.
 */
export function ConfirmedPage() {
  const { status } = useAccount();
  const router = useRouter();
  const [link, setLink] = useState<'ok' | 'old' | null>(null);
  const [online, setOnline] = useState(true);
  const c = START_COPY.confirmed;

  useEffect(() => {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
    setLink(url.searchParams.get('error') || hash.get('error') ? 'old' : 'ok');
    setOnline(isOnline());
    const { cleanUrl } = readAuthLink(window.location.href);
    if (cleanUrl) window.history.replaceState(window.history.state, '', cleanUrl);
  }, []);
  useEffect(() => {
    if (status === 'signed_in' && link === 'ok') router.replace('/');
  }, [status, link, router]);

  if (status === 'unconfigured') return <SetupNeeded />;
  const checking =
    link === null || status === 'loading' || (status === 'signed_in' && link === 'ok');
  const said = !online ? c.offline : link === 'old' ? c.oldLink : null;
  if (checking && online) {
    return (
      <Screen white top={<TopRow />}>
        <Title>{c.checking}</Title>
      </Screen>
    );
  }
  return (
    <Screen
      white
      top={<TopRow />}
      buttons={
        said ? (
          <ButtonArea>
            <MainButton onClick={() => router.push('/login')}>
              {START_COPY.mailLogin.submit}
            </MainButton>
          </ButtonArea>
        ) : (
          <ButtonArea>
            <MainButton onClick={() => router.push('/login')}>{c.submit}</MainButton>
            <Text small center top={12}>
              {c.note}
            </Text>
          </ButtonArea>
        )
      }
    >
      {said ? (
        <Title>{said}</Title>
      ) : (
        <>
          <RoundPicture icon="finished" />
          <Title>{c.title}</Title>
          <Text top={12}>{c.help}</Text>
        </>
      )}
    </Screen>
  );
}
