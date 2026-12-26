'use client';

import { COPY } from '@blueprint/client';
import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { useRequireUser } from '../../../components/account';
import { Main, Waiting } from '../../../components/plan/main';
import { MANAGE_WORDS } from '../../../components/plan/manage-words';
import { ButtonLink, Header, Message } from '../../../components/ui';

/** One plan by its address, opened on its plan tab. */
function PlanScreen() {
  const ready = useRequireUser();
  const { boardId } = useParams<{ boardId: string }>();
  if (!ready) return <Waiting tab="plan" />;
  return (
    <Main
      key={boardId}
      boardId={boardId}
      empty={() => null}
      missing={
        <main className="screen is-plain">
          <Header title="" backHref="/" />
          <Message title={MANAGE_WORDS.missing} help={COPY.board.missingHelp} />
          <div className="bottom">
            <ButtonLink href="/">{COPY.board.goHome}</ButtonLink>
          </div>
        </main>
      }
    />
  );
}

export default function PlanPage() {
  return (
    <Suspense fallback={<Waiting tab="plan" />}>
      <PlanScreen />
    </Suspense>
  );
}
