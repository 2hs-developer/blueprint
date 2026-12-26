'use client';

import { useRequireUser } from '../../components/account';
import { NewPlan } from '../../components/new-plan';
import { NewPlanFlow } from '../../components/start-flow/pages';
import { LoadingScreen } from '../../components/ui';
import { usePlanApis } from '../../lib/boards';
import { START_FLOW } from '../../lib/start-flow';

/** S-02: a new plan next to the boards that already exist. */
function NewPlanPage() {
  const ready = useRequireUser();
  const apis = usePlanApis();
  if (!ready || !apis) return <LoadingScreen />;
  return <NewPlan apis={apis} />;
}

export default function Page() {
  return START_FLOW ? <NewPlanFlow /> : <NewPlanPage />;
}
