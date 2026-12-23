import { createDefaultViewRegistry, projectMandalart } from '@blueprint/core';
import { MANDALART_TOTAL_CELLS } from '@blueprint/shared-types';

// Placeholder home. Issue #7 adds sign-in and settings; issue #4 adds the board UI.
export default function HomePage() {
  const projection = projectMandalart([]);
  const views = createDefaultViewRegistry().implemented();

  return (
    <main>
      <h1>Blueprint</h1>
      <p className="muted">생각을 구조로, 목표를 실행으로</p>
      <section className="card" aria-label="개발 상태">
        <p>
          개발 환경이 준비됐어요. 만다라트 보드는 <strong>{MANDALART_TOTAL_CELLS}칸</strong>으로
          구성되고, 지금은 {projection.filled_cells}칸이 채워져 있어요.
        </p>
        <div
          className="bar"
          role="progressbar"
          aria-label="전체 달성률"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={projection.achievement_pct}
        >
          <span style={{ width: `${projection.achievement_pct}%` }} />
        </div>
        <p className="muted">
          전체 달성률 {projection.achievement_pct}% · 사용할 수 있는 보기: {views.join(', ')}
        </p>
      </section>
    </main>
  );
}
