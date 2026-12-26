import { ERROR_MESSAGES } from '@blueprint/client';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useAccount } from '../src/account';
import {
  AgreeSheet,
  MailJoinScreen,
  MailLoginScreen,
  MailScreen,
} from '../src/flow/account-screens';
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

/** Flow ①, from the first line to a started plan. Only with the build switch. */
export default function StartRoute() {
  const { status } = useAccount();
  if (!extra.startFlow) return <Redirect href="/" />;
  if (status === 'unconfigured') return <SetupNeeded />;
  return <StartFlow />;
}

const SCREENS = {
  write: WriteScreen,
  mailJoin: MailJoinScreen,
  mail: MailScreen,
  making: MakingScreen,
  three: ThreeScreen,
  pick: PickScreen,
  manual: ManualScreen,
};

function StartFlow() {
  const params = useLocalSearchParams<{ step?: string; next?: string; reason?: string }>();
  const { step } = params;
  const flow = useFlow({
    first: step === 'mailJoin' || step === 'mailLogin' ? step : undefined,
    next: safeNextPath(params.next),
  });
  const { screen, hasPlan, write } = flow;
  // The first screen of someone without a plan is the first of the app.
  useBack(screen !== 'write' || hasPlan || write.redo !== null, flow.back);
  if (!flow.ready) return <LoadingScreen />;
  if (screen === 'mailLogin') {
    return (
      <MailLoginScreen
        flow={flow}
        notice={params.reason === 'expired' ? ERROR_MESSAGES.session_expired : null}
      />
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
