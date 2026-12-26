'use client';

import {
  START_COPY,
  TERMS_VERSION,
  agreedAtSignUp,
  createStartApi,
  giveWords,
  readSocialReturn,
  toAppError,
  wayOf,
  wordsOf,
  type SocialProblem,
  type SocialProvider,
  type StartViewer,
} from '@blueprint/client';
import { isCurrentTerms } from '@blueprint/shared-types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isOnline } from '../../lib/offline';
import { afterSheets } from '../../lib/sheet-back';
import { leaveFor } from '../../lib/social';
import { endTrip, readTrip, writeTrip, type Trip } from '../../lib/social-trip';
import { startDrafts, wantsPlan } from '../../lib/start-flow';
import { getSupabase } from '../../lib/supabase';
import { useAccount } from '../account';
import { Screen, Title, TopRow } from '../start';
import { SetupNeeded } from '../ui';
import { WaysScreen, type Kept } from './account-screens';
import { AgreeSheet } from './agreement';
import './start-flow.css';

const NOTHING = { any: false, mine: false, leftBy: null, givenTo: null };

/**
 * `/auth/return`: the way back from Kakao or Google. Who agreed before goes
 * straight on. A new person agrees first (S-start-06), over the screen they
 * came from; until then their words belong to nobody and nothing is sent.
 */
export function ReturnPage() {
  const { api: account, setProfile, status } = useAccount();
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [viewer, setViewer] = useState<NonNullable<StartViewer> | null>(null);
  const [asking, setAsking] = useState(false);
  const [kept, setKept] = useState<Kept>(null);
  const [problem, setProblem] = useState<{
    provider: SocialProvider;
    what: SocialProblem;
  } | null>(null);

  /** The words get their owner, and what was asked for goes on. */
  const finish = useCallback(
    async (who: NonNullable<StartViewer>, from: Trip | null) => {
      endTrip();
      await giveWords(startDrafts, from?.words ?? NOTHING, who);
      const wants = await wantsPlan(who);
      // The sheet has an entry of its own in the history: first that one goes.
      afterSheets(() => router.replace(wants && isOnline() ? '/new' : (from?.next ?? '/')));
    },
    [router],
  );

  const begun = useRef(false);
  useEffect(() => {
    const client = getSupabase();
    if (!client || !account || begun.current) return;
    begun.current = true;
    const from = readTrip();
    void (async () => {
      // The client takes the code out of the address once it worked.
      const { error } = await client.auth.initialize();
      const said = readSocialReturn(window.location.href);
      const { data } = await client.auth.getSession();
      const user = data.session?.user;
      if (error || said || !user) {
        const what =
          said && 'problem' in said
            ? said.problem
            : error && toAppError(error).code === 'offline'
              ? 'offline'
              : 'failed';
        if (from) writeTrip({ ...from, problem: what });
        return router.replace(from?.from ?? '/');
      }
      const who = { id: user.id, email: user.email ?? null };
      const agreed = await (async () => {
        const profile = await account.getProfile();
        if (isCurrentTerms(profile?.agreed_version)) return true;
        if (!agreedAtSignUp(user.user_metadata)) return false;
        setProfile(await createStartApi(client).agreeToTerms(TERMS_VERSION));
        return true;
        // Not known: the next screen asks before anything is sent, and so does the server.
      })().catch(() => true);
      if (agreed || !from) return finish(who, from);
      const read = await startDrafts.read(null);
      if (read.state === 'own' && wordsOf(from.words, who) === 'theirs') {
        const { line, hand, pressed } = read.draft;
        if (pressed && wayOf(read.draft) === 'hand' && hand?.items.length) {
          setKept({ kind: 'items', count: hand.items.length });
        } else if (pressed && line.trim()) setKept({ kind: 'text', text: line.trim() });
      }
      setTrip(from);
      setViewer(who);
      setAsking(true);
    })();
  }, [account, finish, router, setProfile]);

  /** Another way after all: this login has agreed to nothing and is left. */
  async function leave(path: string) {
    if (trip) writeTrip({ ...trip, problem: null });
    await getSupabase()
      ?.auth.signOut({ scope: 'local' })
      .catch(() => undefined);
    afterSheets(() => router.replace(path));
  }

  if (status === 'unconfigured') return <SetupNeeded />;
  if (!viewer || !trip) {
    return (
      <Screen top={<TopRow />}>
        <Title>{START_COPY.join.returning}</Title>
      </Screen>
    );
  }
  const returning = trip.step === 'login';
  return (
    <>
      <WaysScreen
        returning={returning}
        kept={kept}
        problem={problem}
        onProvider={(provider) => {
          // Signed in already: only the agreement is missing.
          if (provider === trip.provider) return setAsking(true);
          setProblem(null);
          void leaveFor({ ...trip, provider }).then(
            (what) => what && setProblem({ provider, what }),
          );
        }}
        onMail={() => void leave(returning ? '/?step=maillogin' : '/?step=mailjoin')}
        onLogin={returning ? undefined : () => void leave('/?step=login')}
        onBack={() => void leave('/')}
      />
      <AgreeSheet
        open={asking}
        hand={kept?.kind !== 'text'}
        onClose={() => setAsking(false)}
        onAgree={async () => {
          const client = getSupabase();
          if (!client) return START_COPY.common.offline;
          try {
            setProfile(await createStartApi(client).agreeToTerms(TERMS_VERSION));
          } catch (cause) {
            const { code, message } = toAppError(cause);
            return code === 'offline' ? START_COPY.common.offline : message;
          }
          setAsking(false);
          await finish(viewer, trip);
          return null;
        }}
      />
    </>
  );
}
