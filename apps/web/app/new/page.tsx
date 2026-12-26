'use client';

import { useRequireUser } from '../../components/account';
import { NewPlan } from '../../components/new-plan';
import { LoadingScreen } from '../../components/ui';
import { usePlanApis } from '../../lib/boards';

/** S-02: a new plan next to the boards that already exist. */
export default function NewPlanPage() {
  const ready = useRequireUser();
  const apis = usePlanApis();
  if (!ready || !apis) return <LoadingScreen />;
  return <NewPlan apis={apis} />;
}
