import { ERROR_MESSAGES, START_COPY } from '@blueprint/client';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { useAccount } from '../src/account';
import {
  AgreeSheet,
  JoinScreen,
  LoginScreen,
  MailJoinScreen,
  MailLoginScreen,
  MailScreen,
} from '../src/flow/account-screens';
import { goneCount, onGone } from '../src/flow/drafts';
import { MakingScreen } from '../src/flow/making-screen';
import { ManualScreen } from '../src/flow/manual-screen';
import { PickScreen } from '../src/flow/pick-screen';
import { ThreeScreen } from '../src/flow/three-screen';
import { useFlow } from '../src/flow/use-flow';
import { WriteScreen } from '../src/flow/write-screen';
import { safeNextPath } from '../src/next-path';
import { extra } from '../src/lib/supabase';
import { useBack } from '../src/lib/use-back';
import { LoadingScreen, SetupNeeded } from '../src/screen';
import { IconButton, MainButton, Screen, TitleRow } from '../src/start';

/** Flow ①, from the first line to a started plan. Only with the build switch. */
export default function StartRoute() {
  const { status, user, expired } = useAccount();
  const visit = useVisit(user?.id ?? null);
  if (!extra.startFlow) return <Redirect href="/" />;
  if (status === 'unconfigured') return <SetupNeeded />;
  if (status === 'loading') return <LoadingScreen />;
  return (
    <StartFlow key={visit} again={visit !== FIRST_VISIT} expired={status === 'guest' && expired} />
  );
}

const FIRST_VISIT = '0.0';

/**
 * Another one for each person who left, before and after what they typed is
 * gone from the device: nothing of theirs stays in the memory of the flow.
 */
function useVisit(userId: string | null): string {
  const gone = useSyncExternalStore(onGone, goneCount, goneCount);
  const [began] = useState(gone);
  const [seen, setSeen] = useState({ userId, left: 0 });
  if (seen.userId !== userId) {
    setSeen({ userId, left: seen.left + (seen.userId === null ? 0 : 1) });
  }
  return `${gone - began}.${seen.left}`;
}

const SCREENS = {
  write: WriteScreen,
  join: JoinScreen,
  mailJoin: MailJoinScreen,
  mail: MailScreen,
  making: MakingScreen,
  three: ThreeScreen,
  pick: PickScreen,
  manual: ManualScreen,
};

/**
 * `expired`: the login ended by itself. What was typed stays on the device for
 * that person, who gets it back after signing in; nobody else sees it.
 */
function StartFlow({ again, expired }: { again: boolean; expired: boolean }) {
  const params = useLocalSearchParams<{ step?: string; next?: string; reason?: string }>();
  const { step } = params;
  const flow = useFlow({
    first: expired
      ? 'login'
      : again
        ? undefined
        : step === 'mailJoin'
          ? 'join'
          : step === 'mailLogin'
            ? 'login'
            : undefined,
    next: safeNextPath(params.next),
  });
  const { screen, hasPlan, write } = flow;
  // The first screen of someone without a plan is the first of the app.
  useBack(screen !== 'write' || hasPlan || write.redo !== null || !!flow.unknown, flow.back);
  if (!flow.ready) return <LoadingScreen />;
  if (flow.unknown) {
    const { retry, close } = flow.unknown;
    return (
      <Screen buttons={<MainButton onPress={retry}>{START_COPY.common.retry}</MainButton>}>
        <TitleRow
          action={<IconButton icon="close" name={START_COPY.common.close} onPress={close} />}
        >
          {START_COPY.common.loadFailed}
        </TitleRow>
      </Screen>
    );
  }
  const notice = expired || params.reason === 'expired' ? ERROR_MESSAGES.session_expired : null;
  if (screen === 'mailLogin') return <MailLoginScreen flow={flow} notice={notice} />;
  if (screen === 'login') {
    return (
      <>
        <LoginScreen flow={flow} notice={notice} />
        <AgreeSheet flow={flow} />
      </>
    );
  }
  const Shown = SCREENS[screen];
  return (
    <>
      <Shown key={screen} flow={flow} />
      <AgreeSheet flow={flow} />
    </>
  );
}
