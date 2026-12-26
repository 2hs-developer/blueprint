import { useRouter } from 'expo-router';
import { usePlanApis } from '../src/boards';
import { useRequireUser } from '../src/guard';
import { NewPlan } from '../src/new-plan';
import { LoadingScreen } from '../src/screen';

/** S-02: a new plan next to the boards that already exist. */
export default function NewPlanScreen() {
  const ready = useRequireUser();
  const apis = usePlanApis();
  const router = useRouter();
  if (!ready || !apis) return <LoadingScreen />;
  return (
    <NewPlan
      apis={apis}
      onLeave={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      onCreated={(boardId, drafted) =>
        drafted
          ? router.dismissTo({ pathname: '/', params: { board: boardId } })
          : router.dismissTo({ pathname: '/', params: { board: boardId, tab: 'plan' } })
      }
    />
  );
}
