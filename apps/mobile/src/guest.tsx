import { COPY, exampleProjection } from '@blueprint/client';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useAccount } from './account';
import { AreaSheet, ReadOnlyBoard, type ReadOnlyArea } from './plan-preview';
import { Screen, Sheet, SheetContent } from './screen';
import { AppButton, Badge, Brand, InfoBanner, Lead, T, layout } from './ui';

/**
 * S-07G: read-only tour of the example board. Nothing is saved on the device;
 * anything that needs an account opens the login gate.
 */
export function GuestTour() {
  const router = useRouter();
  const { deleted } = useAccount();
  const projection = useMemo(() => exampleProjection(), []);
  const [gate, setGate] = useState(false);
  const [area, setArea] = useState<ReadOnlyArea | null>(null);

  function go(path: '/login' | '/signup') {
    setGate(false);
    router.push(path);
  }

  return (
    <Screen
      nav={
        <>
          <Brand />
          <Badge label="예시 계획" />
        </>
      }
      footer={
        <>
          <AppButton label={COPY.home.newPlan} onPress={() => setGate(true)} />
          <AppButton label="로그인" variant="ghost" onPress={() => go('/login')} />
        </>
      }
      overlay={
        <>
          <AreaSheet area={area} onClose={() => setArea(null)} />
          <Sheet open={gate} onClose={() => setGate(false)} title="계획을 만들려면 계정이 필요해요">
            <SheetContent>
              <T tone="muted">내 계획은 계정에 저장돼요. 둘러보는 동안에는 저장되지 않아요.</T>
              <View style={layout.gapSm}>
                <AppButton label="회원가입" onPress={() => go('/signup')} />
                <AppButton label="로그인" variant="secondary" onPress={() => go('/login')} />
                <AppButton label="계속 둘러보기" variant="ghost" onPress={() => setGate(false)} />
              </View>
            </SheetContent>
          </Sheet>
        </>
      }
    >
      {deleted ? <InfoBanner message={COPY.deleteAccount.done} /> : null}
      <Lead title={projection.core.goal?.title ?? ''} help={COPY.newPlan.previewHelp} />
      <ReadOnlyBoard projection={projection} onArea={setArea} />
    </Screen>
  );
}
