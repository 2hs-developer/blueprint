'use client';

import {
  DRAFT_FALLBACK_MESSAGES,
  openBoard,
  targetOfSquare,
  toAppError,
  type BoardDetail,
  type BoardSquare,
  type SquareTarget,
} from '@blueprint/client';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRequireUser } from '../../../components/account';
import { BoardMenu } from '../../../components/board-menu';
import { GoalSheet } from '../../../components/goal-sheet';
import {
  Button,
  ButtonLink,
  ErrorBanner,
  Header,
  InfoBanner,
  LoadingScreen,
  OfflineBanner,
  ProgressBar,
  Sheet,
  useToast,
} from '../../../components/ui';
import { useBoardsApi, viewRegistry } from '../../../lib/boards';

/** What is open in the goal sheet, kept by id so it follows reloads. */
type Selection = { kind: 'goal'; goalId: string } | Exclude<SquareTarget, { kind: 'edit' }> | null;

/** S-03: one board through its view, the hub for editing goals. */
export default function BoardPage() {
  const ready = useRequireUser();
  const api = useBoardsApi();
  const router = useRouter();
  const { boardId } = useParams<{ boardId: string }>();
  const { toast, show } = useToast();
  const [detail, setDetail] = useState<BoardDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [menu, setMenu] = useState(false);
  const [formats, setFormats] = useState(false);
  const deepLinked = useRef(false);
  const [notice, setNotice] = useState<string | null>(null);

  // A board that could not get an AI draft says so once (S-02 fallback).
  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get('notice');
    if (reason && reason in DRAFT_FALLBACK_MESSAGES) {
      setNotice(DRAFT_FALLBACK_MESSAGES[reason as keyof typeof DRAFT_FALLBACK_MESSAGES]);
    }
  }, []);

  const load = useCallback(async () => {
    if (!api || !boardId) return;
    setError(null);
    try {
      const data = await api.getBoard(boardId);
      if (data) setDetail(data);
      else setMissing(true);
    } catch (cause) {
      setError(toAppError(cause).message);
    }
  }, [api, boardId]);

  useEffect(() => {
    if (ready) void load();
  }, [ready, load]);

  // Deep link: /b/<id>?goal=<goal id> opens that goal's sheet once (S-03 Must 7).
  useEffect(() => {
    if (!detail || deepLinked.current) return;
    deepLinked.current = true;
    const goalId = new URLSearchParams(window.location.search).get('goal');
    if (goalId && detail.goals.some((goal) => goal.id === goalId)) {
      setSelection({ kind: 'goal', goalId });
    }
  }, [detail]);

  const open = useMemo(() => (detail ? openBoard(detail, viewRegistry) : null), [detail]);

  const target = useMemo<SquareTarget | null>(() => {
    if (!detail || !selection) return null;
    if (selection.kind !== 'goal') return selection;
    const goal = detail.goals.find((item) => item.id === selection.goalId);
    const cell = detail.cells.find((item) => item.goal_node_id === selection.goalId);
    if (!goal || !cell) return null;
    const derived = detail.goals.some((item) => item.parent_goal_id === goal.id);
    return { kind: 'edit', goal, cell, derived };
  }, [detail, selection]);

  if (!ready) return <LoadingScreen />;

  if (missing) {
    return (
      <main className="screen">
        <Header title="보드" backHref="/" />
        <section className="card stack">
          <strong>보드를 찾을 수 없어요</strong>
          <p className="muted">지워졌거나 주소가 잘못됐을 수 있어요.</p>
        </section>
        <ButtonLink href="/">홈으로</ButtonLink>
      </main>
    );
  }

  if (!detail) {
    return (
      <main className="screen">
        <Header title="보드" backHref="/" />
        {error ? (
          <ErrorBanner message={`보드를 불러오지 못했어요. ${error}`} onRetry={() => void load()} />
        ) : (
          <div className="stack" aria-busy="true" aria-label="보드를 불러오는 중">
            <div className="skeleton" style={{ height: 56 }} />
            <div className="skeleton" style={{ aspectRatio: '1' }} />
          </div>
        )}
      </main>
    );
  }

  const { board } = detail;
  const View = open?.renderer.component;

  function onSquare(square: BoardSquare) {
    if (!detail || !open) return;
    const next = targetOfSquare(detail, open.projection, square);
    setSelection(next.kind === 'edit' ? { kind: 'goal', goalId: next.goal.id } : next);
  }

  return (
    <main className="screen">
      <Header
        title={board.title}
        backHref="/"
        right={
          <button
            type="button"
            className="icon-btn"
            aria-label="보드 관리"
            onClick={() => setMenu(true)}
          >
            ⋯
          </button>
        }
      />
      <OfflineBanner />
      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
      {notice ? <InfoBanner>{notice}</InfoBanner> : null}

      <section className="stack" aria-label="전체 달성률">
        <div className="row">
          <span className="small muted grow">
            {board.year} · 전체 달성률
            {board.is_archived ? (
              <span className="badge" style={{ marginLeft: 8 }}>
                보관됨
              </span>
            ) : null}
          </span>
          <strong>{open?.projection.achievement_pct ?? 0}%</strong>
        </div>
        <ProgressBar value={open?.projection.achievement_pct ?? 0} label="전체 달성률" />
      </section>

      <div>
        <button
          type="button"
          className="chip"
          aria-haspopup="dialog"
          onClick={() => setFormats(true)}
        >
          {viewRegistry.catalog().find((entry) => entry.viewType === open?.renderer.viewType)
            ?.name ?? '보기'}{' '}
          ▾
        </button>
      </div>

      {open && View ? (
        <View projection={open.projection} focus={focus} onFocus={setFocus} onSquare={onSquare} />
      ) : (
        <section className="card stack">
          <strong>이 보기는 아직 준비 중이에요</strong>
          <p className="muted">목표 데이터는 그대로 있어요. 만다라트로 볼 수 있어요.</p>
        </section>
      )}

      <Sheet open={formats} onClose={() => setFormats(false)} title="보기 바꾸기">
        <p className="small muted">보기를 바꿔도 목표 데이터는 그대로예요.</p>
        <ul className="list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {viewRegistry.catalog().map((entry) => (
            <li key={entry.viewType} className="list-row" aria-disabled={!entry.available}>
              <div className="grow stack" style={{ gap: 2, opacity: entry.available ? 1 : 0.6 }}>
                <strong>{entry.name}</strong>
                <span className="small muted">{entry.description}</span>
              </div>
              <span className="badge">
                {entry.viewType === open?.renderer.viewType
                  ? '지금 보기'
                  : entry.available
                    ? '바꾸기'
                    : 'Phase 3 예정'}
              </span>
            </li>
          ))}
        </ul>
        <Button variant="secondary" onClick={() => setFormats(false)}>
          닫기
        </Button>
      </Sheet>

      {api ? (
        <GoalSheet
          target={target}
          detail={detail}
          api={api}
          onSaved={load}
          onClose={() => setSelection(null)}
        />
      ) : null}

      <BoardMenu
        board={menu ? board : null}
        api={api}
        showSettings
        onClose={() => setMenu(false)}
        onChanged={(message) => {
          setMenu(false);
          show(message);
          void load();
        }}
        onDeleted={() => router.replace('/')}
        onDuplicated={(id) => {
          setMenu(false);
          router.push(`/b/${id}`);
        }}
      />
      {toast}
    </main>
  );
}
