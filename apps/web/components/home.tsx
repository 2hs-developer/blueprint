'use client';

import { VIEW_LABELS, shelveBoards, toAppError, type BoardSummary } from '@blueprint/client';
import type { Board } from '@blueprint/shared-types';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useBoardsApi } from '../lib/boards';
import { BoardMenu } from './board-menu';
import { Brand, ButtonLink, ErrorBanner, OfflineBanner, ProgressBar, useToast } from './ui';

function BoardCard({ item, onMenu }: { item: BoardSummary; onMenu(board: Board): void }) {
  const { board, achievement_pct } = item;
  return (
    <li className="board-card">
      <Link href={`/b/${board.id}`}>
        <strong>{board.title}</strong>
        <span className="small muted">
          {VIEW_LABELS.mandalart.name} · {board.year}
        </span>
        <strong>{achievement_pct}%</strong>
        <ProgressBar value={achievement_pct} label={`${board.title} 전체 달성률`} />
      </Link>
      <button
        type="button"
        className="icon-btn"
        aria-label={`${board.title} 보드 관리`}
        onClick={() => onMenu(board)}
      >
        ⋯
      </button>
    </li>
  );
}

/** S-01: every board at a glance, and the one way to start a new plan. */
export function Home() {
  const api = useBoardsApi();
  const { toast, show } = useToast();
  const [boards, setBoards] = useState<BoardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [menu, setMenu] = useState<Board | null>(null);

  const load = useCallback(async () => {
    if (!api) return;
    setError(null);
    try {
      setBoards(await api.listBoards());
    } catch (cause) {
      setError(toAppError(cause).message);
    }
  }, [api]);

  useEffect(() => {
    void load();
  }, [load]);

  const shelf = shelveBoards(boards ?? [], year);
  const done = (message: string) => {
    setMenu(null);
    show(message);
    void load();
  };

  return (
    <main className="screen">
      <div className="row spread">
        <Brand />
        <Link href="/settings" className="icon-btn" aria-label="설정">
          ⚙
        </Link>
      </div>
      <OfflineBanner />

      {error ? (
        <ErrorBanner message={`보드를 불러오지 못했어요. ${error}`} onRetry={() => void load()} />
      ) : boards === null ? (
        <div className="stack" aria-busy="true" aria-label="보드를 불러오는 중">
          <div className="skeleton" style={{ height: 112 }} />
          <div className="skeleton" style={{ height: 112 }} />
        </div>
      ) : (
        <>
          {shelf.showYearFilter ? (
            <div className="chips" role="group" aria-label="연도">
              {[null, ...shelf.years].map((value) => (
                <button
                  key={value ?? 'all'}
                  type="button"
                  className="chip"
                  aria-pressed={year === value}
                  onClick={() => setYear(value)}
                >
                  {value ?? '전체'}
                </button>
              ))}
            </div>
          ) : null}

          {boards.length === 0 ? (
            <section className="card stack">
              <strong>아직 계획이 없어요</strong>
              <p className="muted">한두 줄로 계획을 시작해 보세요.</p>
            </section>
          ) : shelf.active.length === 0 ? (
            <p className="muted">이 연도에는 진행 중인 보드가 없어요.</p>
          ) : (
            <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
              {shelf.active.map((item) => (
                <BoardCard key={item.board.id} item={item} onMenu={setMenu} />
              ))}
            </ul>
          )}

          <ButtonLink href="/new">＋ 새 계획</ButtonLink>

          {shelf.archived.length > 0 ? (
            <details className="fold">
              <summary>보관된 보드 ({shelf.archived.length})</summary>
              <ul className="stack" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
                {shelf.archived.map((item) => (
                  <BoardCard key={item.board.id} item={item} onMenu={setMenu} />
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}

      <BoardMenu
        board={menu}
        api={api}
        onClose={() => setMenu(null)}
        onChanged={done}
        onDeleted={done}
        onDuplicated={(_id, message) => done(message)}
      />
      {toast}
    </main>
  );
}
