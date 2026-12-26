import { redirect } from 'next/navigation';
import { ReturnPage } from '../../../components/start-flow/return-page';
import { PROVIDERS, START_FLOW } from '../../../lib/start-flow';

/** Where a simple login comes back to (issue #13). Without one there is nothing here. */
export default function Page() {
  if (!START_FLOW || PROVIDERS.length === 0) redirect('/');
  return <ReturnPage />;
}
