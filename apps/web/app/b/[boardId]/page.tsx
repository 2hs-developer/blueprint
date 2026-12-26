'use client';

import {
  COPY,
  deviceClock,
  openBoard,
  targetOfSquare,
  type BoardDetail,
  type BoardSquare,
  type HabitWeek,
} from '@blueprint/client';
import { summarizeHabits } from '@blueprint/core';
import type { GoalNode } from '@blueprint/shared-types';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useRequireUser } from '../../../components/account';
import { BoardMenu } from '../../../components/board-menu';
import { AreaScreen, SummaryCard } from '../../../components/board-parts';
import { useCompletion } from '../../../components/completion';
import { GoalSheet, type SheetTarget } from '../../../components/goal-sheet';
import { DotsIcon, LeftIcon } from '../../../components/icons';
import { FormatSwitch, useBoardFormat, withDefaultView } from '../../../components/plan-formats';
import {
  Button,
  ButtonLink,
  ErrorBanner,
  Header,
  LoadingScreen,
  Message,
  OfflineBanner,
  useToast,
} from '../../../components/ui';
import { usePlanApis, viewRegistry } from '../../../lib/boards';

interface Loaded {
  detail: BoardDetail;
  week: HabitWeek;
  /** The local date the week was read for. */
  today: string;
}

/** Reads a square of the 3×3 board from the address, e.g. `?area=2`. */
function areaParam(value: string | null): number | null {
  return value !== null && /^[0-35-8]$/.test(value) ? Number(value) : null;
}

/** S-03: one board through its view, the hub for editing goals. */
function BoardScreen() {
  const ready = useRequireUser();
  const apis = usePlanApis();
  const router = useRouter();
  const { boardId } = useParams<{ boardId: string }>();
  const params = useSearchParams();
  const { toast, show } = useToast();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<SheetTarget | null>(null);
  const [menu, setMenu] = useState(false);
  /** Mind map: the area whose actions are shown. */
  const [openAreaId, setOpenAreaId] = useState<string | null>(null);
  const deepLinked = useRef(false);
  /** The newest load wins when several overlap. */
  const run = useRef(0);
  /** The area was opened from the overview, so "back" is one step in history. */
  const cameFromOverview = useRef(false);
  /** Where the overview was scrolled to when an area was opened. */
  const overviewScroll = useRef(0);

  const load = useCallback(async () => {
    if (!apis || !boardId) return;
    run.current += 1;
    const mine = run.current;
    const { today } = deviceClock();
    try {
      const detail = await apis.boards.getBoard(boardId);
      const week = detail ? await apis.habits.listWeek(boardId, today) : null;
      if (mine !== run.current) return;
      if (detail && week) setLoaded({ detail, week, today });
      setMissing(!detail);
      setFailed(false);
    } catch {
      if (mine === run.current) setFailed(true);
    }
  }, [apis, boardId]);

  useEffect(() => {
    if (!ready) return;
    void load();
    // Coming back to the tab: another device, an AI or midnight may have changed it.
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [ready, load]);

  // Deep link: /b/<id>?goal=<goal id> opens that goal's sheet once (S-03 Must 7).
  useEffect(() => {
    if (!loaded || deepLinked.current) return;
    deepLinked.current = true;
    const goalId = new URLSearchParams(window.location.search).get('goal');
    if (goalId && loaded.detail.goals.some((goal) => goal.id === goalId)) {
      setTarget({ kind: 'goal', goalId });
    }
  }, [loaded]);

  /** The board in the address: an answer for another one is dropped. */
  const shownId = useRef(boardId);
  useEffect(() => {
    shownId.current = boardId;
  }, [boardId]);
  const { format, choose } = useBoardFormat(
    loaded?.detail ?? null,
    apis?.formats ?? null,
    (id, view) => {
      setLoaded((current) =>
        current?.detail.board.id === id
          ? {
              ...current,
              detail: { ...current.detail, views: withDefaultView(current.detail.views, view) },
            }
          : current,
      );
      // A read that began before the save still has the old format: replace it.
      if (id === shownId.current) void load();
    },
    show,
  );
  const open = useMemo(
    () => (loaded ? openBoard(loaded.detail, viewRegistry, format) : null),
    [loaded, format],
  );
  const habits = useMemo(
    () =>
      loaded
        ? summarizeHabits(loaded.week.rules, loaded.week.checks, loaded.detail.board, loaded.today)
        : new Map(),
    [loaded],
  );
  const { pending, toggle } = useCompletion(apis?.today ?? null, load, show);

  // Back from an area: the overview is where it was left.
  const focused = params.get('area');
  useLayoutEffect(() => {
    if (focused !== null || overviewScroll.current === 0) return;
    window.scrollTo(0, overviewScroll.current);
    overviewScroll.current = 0;
  }, [focused]);

  if (!ready || !apis) return <LoadingScreen />;

  if (missing) {
    return (
      <main className="screen is-plain">
        <Header title="" backHref="/" />
        <Message title={COPY.board.missing} help={COPY.board.missingHelp} />
        <div className="bottom">
          <ButtonLink href="/">{COPY.board.goHome}</ButtonLink>
        </div>
      </main>
    );
  }

  if (!loaded) {
    return failed ? (
      <main className="screen is-plain">
        <div className="nav">
          <ButtonBack onClick={() => router.push('/')} />
        </div>
        <Message title={COPY.board.loadFailed} help={COPY.common.loadFailedHelp} />
        <div className="bottom">
          <Button onClick={() => void load()}>{COPY.common.retry}</Button>
        </div>
      </main>
    ) : (
      <main className="screen is-plain" aria-busy="true" aria-label={COPY.common.loading}>
        <div className="nav">
          <ButtonBack onClick={() => router.push('/')} />
        </div>
        <div className="is-late">
          <div className="lead">
            <span className="skeleton" style={{ width: 240, height: 32 }} />
          </div>
          <div className="tiles">
            {Array.from({ length: 9 }, (_, index) => (
              <span key={index} className="tile skeleton" />
            ))}
          </div>
        </div>
      </main>
    );
  }

  const { detail, week } = loaded;
  const { board } = detail;
  const View = open?.renderer.component;
  const wanted = areaParam(focused);
  const area = open?.projection.areas.find((item) => item.position_index === wanted) ?? null;
  const areaGoal = area?.sub.goal ?? null;
  const empty = open?.projection.areas.every((item) => !item.sub.goal) ?? true;

  function onFocus(position: number | null) {
    if (position === null) {
      if (cameFromOverview.current) window.history.back();
      else window.history.replaceState(null, '', `/b/${board.id}`);
      cameFromOverview.current = false;
      return;
    }
    window.history.pushState(null, '', `/b/${board.id}?area=${position}`);
    cameFromOverview.current = true;
    if (!areaGoal) overviewScroll.current = window.scrollY;
    window.scrollTo(0, 0);
  }

  function onSquare(square: BoardSquare) {
    if (!open) return;
    const next = targetOfSquare(detail, open.projection, square);
    if (next.kind === 'blocked') show(next.reason);
    else setTarget(next.kind === 'edit' ? { kind: 'goal', goalId: next.goal.id } : next);
  }

  function onToggle(goalId: string, cellId: string | null, done: boolean) {
    const habit = habits.get(goalId);
    if (habit && !habit.scheduled) {
      show(COPY.toast.notToday);
      return;
    }
    toggle({ kind: habit ? 'habit' : 'goal', goal_id: goalId, cell_id: cellId }, done);
  }

  function onGoal(goal: GoalNode) {
    const square = open?.projection.cells.find((item) => item.goal?.id === goal.id);
    if (square) onSquare(square);
  }

  const shared = {
    habits,
    pending,
    openAreaId,
    onOpenArea: setOpenAreaId,
    onFocus,
    onGoal,
    onEmpty: onSquare,
    onToggle: (goal: GoalNode, done: boolean) => {
      const cell = detail.cells.find((item) => item.goal_node_id === goal.id);
      onToggle(goal.id, cell?.id ?? null, done);
    },
  };

  return (
    <main className="screen is-plain">
      <div className="nav">
        <ButtonBack
          onClick={() => {
            if (areaGoal) onFocus(null);
            else router.push(board.is_archived ? '/' : `/?board=${board.id}`);
          }}
        />
        {areaGoal ? null : (
          <FormatSwitch
            value={format}
            onChoose={(next) => {
              choose(next);
              window.scrollTo(0, 0);
            }}
          />
        )}
        <button
          type="button"
          className="icon-btn end"
          aria-label={areaGoal ? COPY.board.areaMenu : COPY.board.menu}
          onClick={() => {
            if (areaGoal) setTarget({ kind: 'goal', goalId: areaGoal.id, start: 'more' });
            else setMenu(true);
          }}
        >
          <DotsIcon />
        </button>
      </div>
      <OfflineBanner />
      {failed ? <ErrorBanner message={COPY.common.loadFailed} onRetry={() => void load()} /> : null}
      {board.is_archived ? <p className="caption">{COPY.board.archived}</p> : null}

      {area && areaGoal ? (
        <AreaScreen area={area} {...shared} />
      ) : open && View ? (
        <>
          <div className="lead">
            <h1 className="title">{open.projection.core.goal?.title}</h1>
            {empty ? (
              <p>{format === 'mandalart' ? COPY.board.emptyHelp : COPY.board.emptyHelpOutline}</p>
            ) : null}
          </div>
          <View layout={open.layout} board={open.projection} {...shared} />
          {empty ? null : (
            <div className="bottom is-sticky">
              <SummaryCard projection={open.projection} />
            </div>
          )}
        </>
      ) : null}

      <GoalSheet
        target={target}
        detail={detail}
        week={week}
        habitDays={habits}
        apis={apis}
        onSaved={load}
        onToggle={(item, done) => onToggle(item.goal_id, item.cell_id, done)}
        onAdded={(place) => {
          // A new area opens, ready for its first goals.
          if (place.level === 'sub') onFocus(place.position);
        }}
        onClose={() => setTarget(null)}
        show={show}
      />
      {menu ? (
        <BoardMenu
          board={board}
          api={apis.boards}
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
      ) : null}
      {toast}
    </main>
  );
}

function ButtonBack({ onClick }: { onClick(): void }) {
  return (
    <button type="button" className="icon-btn" aria-label={COPY.common.back} onClick={onClick}>
      <LeftIcon />
    </button>
  );
}

export default function BoardPage() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <BoardScreen />
    </Suspense>
  );
}
