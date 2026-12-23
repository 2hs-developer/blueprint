'use client';

import { EXAMPLE_BOARD, exampleProjection } from '@blueprint/client';
import { MANDALART_TOTAL_CELLS } from '@blueprint/shared-types';
import { useMemo, useState } from 'react';
import { Brand, Button, ButtonLink, ProgressBar, Sheet } from './ui';

/**
 * S-07G: read-only tour of the example board. Nothing is saved on the device;
 * anything that needs an account opens the login gate.
 */
export function GuestTour() {
  const projection = useMemo(() => exampleProjection(), []);
  const [gate, setGate] = useState(false);
  const [openArea, setOpenArea] = useState<number | null>(null);
  const area = projection.areas.find((item) => item.position_index === openArea) ?? null;

  // 3x3 overview: the core goal in the middle, the eight areas around it.
  const overview = Array.from({ length: 9 }, (_, index) =>
    index === 4 ? null : (projection.areas.find((item) => item.position_index === index) ?? null),
  );

  return (
    <main className="screen">
      <div className="row spread">
        <Brand />
        <span className="badge">둘러보기 중</span>
      </div>

      <section className="card stack" aria-label="예시 보드">
        <div className="row spread">
          <strong>예시 보드 · {EXAMPLE_BOARD.title}</strong>
          <span className="badge">예시</span>
        </div>
        <p className="small muted">
          {EXAMPLE_BOARD.format} · {EXAMPLE_BOARD.year} · {MANDALART_TOTAL_CELLS}칸
        </p>
        <div className="row">
          <strong>{projection.achievement_pct}%</strong>
          <div className="grow">
            <ProgressBar value={projection.achievement_pct} label="전체 달성률" />
          </div>
        </div>
      </section>

      <section className="stack" aria-label="예시 보드 미리보기">
        <div className="grid9">
          {overview.map((item, index) =>
            index === 4 ? (
              <div key="core" className="is-core">
                {projection.core.goal?.title}
                <small>{projection.core.progress_pct}%</small>
              </div>
            ) : (
              <button
                key={index}
                type="button"
                aria-pressed={openArea === index}
                onClick={() => setOpenArea(openArea === index ? null : index)}
              >
                {item?.sub.goal?.title}
                <small>{item?.sub.progress_pct}%</small>
              </button>
            ),
          )}
        </div>
        {area ? (
          <div className="list" aria-label={`${area.sub.goal?.title} 영역의 실행 목표`}>
            {area.actions.map((cell) =>
              cell.goal ? (
                <div key={cell.goal.id} className="list-row" style={{ minHeight: 44 }}>
                  <span className="grow">{cell.goal.title}</span>
                  <span className="small muted">
                    {cell.status === 'done' ? '✓ 완료' : `${cell.progress_pct}%`}
                  </span>
                </div>
              ) : null,
            )}
          </div>
        ) : (
          <p className="caption center">영역을 누르면 실행 목표를 볼 수 있어요.</p>
        )}
      </section>

      <div className="stack push-bottom">
        <Button onClick={() => setGate(true)}>＋ 새 계획</Button>
        <ButtonLink href="/login" variant="ghost">
          로그인
        </ButtonLink>
      </div>

      <Sheet open={gate} onClose={() => setGate(false)} title="저장하려면 로그인이 필요해요">
        <p className="muted">
          내 계획은 계정에 저장돼요. 이메일로 로그인해요. 둘러보기는 로그인 없이 계속 볼 수 있고,
          둘러보는 동안에는 아무것도 저장되지 않아요.
        </p>
        <div className="stack">
          <ButtonLink href="/login">로그인하고 계속하기</ButtonLink>
          <ButtonLink href="/signup" variant="secondary">
            회원가입
          </ButtonLink>
          <Button variant="ghost" onClick={() => setGate(false)}>
            계속 둘러보기 (저장 안 됨)
          </Button>
        </div>
      </Sheet>
    </main>
  );
}
