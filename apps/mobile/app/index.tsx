import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useAccount } from '../src/account';
import { GuestTour } from '../src/guest';
import {
  Brand,
  Card,
  ErrorBanner,
  IconButton,
  LoadingScreen,
  Screen,
  SetupNeeded,
  T,
  layout,
} from '../src/ui';

/** `/` — guests see the example board (S-07G); signed-in users see home (S-01). */
export default function RootScreen() {
  const account = useAccount();
  const router = useRouter();
  const needsOnboarding =
    account.status === 'signed_in' && account.profileLoaded && !account.profile?.onboarded_at;

  useEffect(() => {
    if (needsOnboarding) router.replace('/onboarding/profile');
  }, [needsOnboarding, router]);

  if (account.status === 'unconfigured') return <SetupNeeded />;
  if (account.status === 'guest') return <GuestTour />;
  if (account.status === 'loading' || needsOnboarding) return <LoadingScreen />;
  if (!account.profileLoaded && !account.profileError) return <LoadingScreen />;

  return (
    <Screen>
      <View style={layout.spread}>
        <Brand />
        <IconButton icon="⚙" label="설정" onPress={() => router.push('/settings')} />
      </View>
      {account.profileError ? (
        <ErrorBanner
          message={account.profileError.message}
          onRetry={() => void account.reloadProfile()}
        />
      ) : null}
      <View style={layout.gapSm}>
        <T size="title" accessibilityRole="header">
          {account.user?.name ? `${account.user.name}님, 반가워요` : '반가워요'}
        </T>
        <T tone="muted">생각을 구조로, 목표를 실행으로</T>
      </View>
      {/* The board list and "new plan" arrive with issue #4. */}
      <Card>
        <T bold>아직 계획이 없어요</T>
        <T tone="muted">
          계획 만들기 화면을 준비하고 있어요. 곧 여기서 새 계획을 시작할 수 있어요.
        </T>
      </Card>
    </Screen>
  );
}
