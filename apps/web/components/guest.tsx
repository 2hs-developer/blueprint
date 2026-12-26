'use client';

import { COPY, exampleProjection } from '@blueprint/client';
import { useMemo, useState } from 'react';
import { useAccount } from './account';
import { ReadOnlyBoard } from './plan-preview';
import { Brand, Button, ButtonLink, InfoBanner, Sheet } from './ui';

/**
 * S-07G: read-only tour of the example board. Nothing is saved on the device;
 * anything that needs an account opens the login gate.
 */
export function GuestTour() {
  const { deleted } = useAccount();
  const projection = useMemo(() => exampleProjection(), []);
  const [gate, setGate] = useState(false);

  return (
    <main className="screen is-plain">
      <div className="nav">
        <Brand />
        <span className="badge">예시 보드</span>
      </div>
      {deleted ? <InfoBanner>{COPY.deleteAccount.done}</InfoBanner> : null}

      <div className="lead">
        <h1 className="title">{projection.core.goal?.title}</h1>
        <p>{COPY.newPlan.previewHelp}</p>
      </div>
      <ReadOnlyBoard
        core={COPY.newPlan.previewCore}
        areas={projection.areas.map((area) => ({
          position: area.position_index,
          title: area.sub.goal?.title ?? '',
          actions: area.actions.flatMap((cell) => (cell.goal ? [cell.goal.title] : [])),
        }))}
      />

      <div className="bottom">
        <Button onClick={() => setGate(true)}>{COPY.home.newPlan}</Button>
        <ButtonLink href="/login" variant="ghost">
          로그인
        </ButtonLink>
      </div>

      <Sheet open={gate} onClose={() => setGate(false)} title="저장하려면 로그인이 필요해요">
        <div className="sheet-content">
          <p className="muted">내 계획은 계정에 저장돼요. 둘러보는 동안에는 저장되지 않아요.</p>
          <div className="stack-sm">
            <ButtonLink href="/login">로그인하고 계속하기</ButtonLink>
            <ButtonLink href="/signup" variant="secondary">
              회원가입
            </ButtonLink>
            <Button variant="ghost" onClick={() => setGate(false)}>
              계속 둘러보기
            </Button>
          </div>
        </div>
      </Sheet>
    </main>
  );
}
