import {
  COPY,
  clockOfPlan,
  deviceClock,
  openBoard,
  spacing,
  targetOfSquare,
  withShown,
  type BoardDetail,
  type BoardSquare,
  type HabitWeek,
} from '@blueprint/client';
import type { GoalNode } from '@blueprint/shared-types';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { View, type ScrollView } from 'react-native';
import { BoardMenu } from '../../src/board-menu';
import { AreaScreen, NineSquares, SummaryCard } from '../../src/board-parts';
import { usePlanApis, viewRegistry } from '../../src/boards';
import { useCompletion } from '../../src/completion';
import { GoalSheet, type SheetTarget } from '../../src/goal-sheet';
import { useRequireUser } from '../../src/guard';
import { DotsIcon } from '../../src/icons';
import { useBack } from '../../src/lib/use-back';
import { useLatestLoad } from '../../src/lib/use-latest-load';
import { habitDaysOf } from '../../src/plan/days';
import { FormatButton, FormatSheet, useBoardFormat, withDefaultView } from '../../src/plan-formats';
import { BackButton, LoadNotice, LoadingScreen, Screen, useToast } from '../../src/screen';
import { AppButton, IconButton, Late, Lead, Message, Skeleton, T } from '../../src/ui';

interface Loaded {
  detail: BoardDetail;
  week: HabitWeek;
  /** The local date the week was read for. */
  today: string;
}

/** S-03: one board through its view, the hub for editing goals. */
export default function BoardScreen() {
  const ready = useRequireUser();
  const apis = usePlanApis();
  const router = useRouter();
  const { boardId, goal: linkedGoal } = useLocalSearchParams<{ boardId: string; goal?: string }>();
  const { toast, show } = useToast();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [missing, setMissing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [target, setTarget] = useState<SheetTarget | null>(null);
  const [menu, setMenu] = useState(false);
  const [formats, setFormats] = useState(false);
  /** The area on screen (its square); null for the whole board. */
  const [focused, setFocused] = useState<number | null>(null);
  /** Mind map: the area whose actions are shown. */
  const [openAreaId, setOpenAreaId] = useState<string | null>(null);
  const deepLinked = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  /** Where the overview was scrolled to when an area was opened. */
  const overviewScroll = useRef<number | null>(null);

  const readBoard = useCallback(async () => {
    const detail = apis && boardId ? await apis.boards.getBoard(boardId) : null;
    if (!detail || !apis) return null;
    const { today } = clockOfPlan(deviceClock(), detail.board);
    return { detail, week: await apis.habits.listWeek(boardId, today), today };
  }, [apis, boardId]);
  const load = useLatestLoad(ready && apis ? readBoard : null, {
    loaded(value) {
      if (value) setLoaded(value);
      setMissing(!value);
      setFailed(false);
    },
    failed: () => setFailed(true),
  });

  // Deep link: /b/<id>?goal=<goal id> opens that goal's sheet once (S-03 Must 7).
  useEffect(() => {
    if (!loaded || deepLinked.current) return;
    deepLinked.current = true;
    if (linkedGoal && loaded.detail.goals.some((goal) => goal.id === linkedGoal)) {
      setTarget({ kind: 'goal', goalId: linkedGoal });
    }
  }, [loaded, linkedGoal]);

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
      void load();
    },
    show,
  );
  const habits = useMemo(
    () => (loaded ? habitDaysOf(loaded.detail.board, loaded.week, loaded.today) : new Map()),
    [loaded],
  );
  const { pending, shown, toggle } = useCompletion(apis?.today ?? null, load, show);
  const open = useMemo(() => {
    if (!loaded) return null;
    const goals = loaded.detail.goals.map((goal) => withShown(goal, shown.get(goal.id)));
    return openBoard({ ...loaded.detail, goals }, viewRegistry, format);
  }, [loaded, shown, format]);

  const area = open?.projection.areas.find((item) => item.position_index === focused) ?? null;
  const areaGoal = area?.sub.goal ?? null;
  useBack(areaGoal !== null, () => onFocus(null));

  const goHome = (boardToShow?: string) =>
    router.dismissTo({ pathname: '/', params: boardToShow ? { board: boardToShow } : {} });
  const leave = () =>
    goHome(loaded && !loaded.detail.board.is_archived ? loaded.detail.board.id : undefined);

  if (!ready || !apis) return <LoadingScreen />;

  if (missing) {
    return (
      <Screen
        nav={<BackButton onPress={() => goHome()} />}
        footer={<AppButton label={COPY.board.goHome} onPress={() => goHome()} />}
      >
        <Message title={COPY.board.missing} help={COPY.board.missingHelp} />
      </Screen>
    );
  }

  if (!loaded) {
    return failed ? (
      <Screen
        nav={<BackButton onPress={() => goHome()} />}
        footer={<AppButton label={COPY.common.retry} onPress={() => void load()} />}
      >
        <Message title={COPY.board.loadFailed} help={COPY.common.loadFailedHelp} />
      </Screen>
    ) : (
      <Screen nav={<BackButton onPress={() => goHome()} />}>
        <Late>
          <View style={{ paddingTop: spacing.lg, paddingBottom: spacing.md }}>
            <Skeleton width={240} height={32} />
          </View>
          <NineSquares square={() => <Skeleton height={104} round={16} />} />
        </Late>
      </Screen>
    );
  }

  const { detail, week } = loaded;
  const { board } = detail;
  const BoardView = open?.renderer.component;
  const empty = open?.projection.areas.every((item) => !item.sub.goal) ?? true;

  function onFocus(position: number | null) {
    if (position !== null && !areaGoal) overviewScroll.current = scrollY.current;
    setFocused(position);
    if (position !== null) scroll.current?.scrollTo({ y: 0, animated: false });
  }

  /** Back from an area: the overview is where it was left, once it is tall enough. */
  function restoreScroll() {
    if (focused !== null || overviewScroll.current === null) return;
    scroll.current?.scrollTo({ y: overviewScroll.current, animated: false });
    overviewScroll.current = null;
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
    const progress_pct = detail.goals.find((goal) => goal.id === goalId)?.progress_pct;
    toggle(
      { kind: habit ? 'habit' : 'goal', goal_id: goalId, cell_id: cellId, progress_pct },
      done,
      { day: loaded!.today, board },
    );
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
    <Screen
      // Not the screen that said "loading": the scroll view takes its ref only when it is made.
      key="board"
      scrollRef={scroll}
      onScroll={(event) => {
        scrollY.current = event.nativeEvent.contentOffset.y;
      }}
      onContentSizeChange={restoreScroll}
      // From an area, "back" is the board and not the screen before it.
      swipeBack={!areaGoal}
      nav={
        <>
          <BackButton onPress={() => (areaGoal ? onFocus(null) : leave())} />
          {areaGoal ? null : <FormatButton value={format} onPress={() => setFormats(true)} />}
          <IconButton
            label={areaGoal ? COPY.board.areaMenu : COPY.board.menu}
            end
            onPress={() => {
              if (areaGoal) setTarget({ kind: 'goal', goalId: areaGoal.id, start: 'more' });
              else setMenu(true);
            }}
          >
            <DotsIcon />
          </IconButton>
        </>
      }
      footer={
        open && !areaGoal && !empty ? <SummaryCard projection={open.projection} /> : undefined
      }
      overlay={
        <>
          <GoalSheet
            target={target}
            detail={detail}
            week={week}
            habitDays={habits}
            apis={apis}
            say={show}
            onSaved={load}
            onToggle={(item, done) => onToggle(item.goal_id, item.cell_id, done)}
            onAdded={(place) => {
              // A new area opens, ready for its first goals.
              if (place.level === 'sub') onFocus(place.position);
            }}
            onClose={() => setTarget(null)}
          />
          <FormatSheet
            open={formats}
            value={format}
            onChoose={(next) => {
              choose(next);
              scroll.current?.scrollTo({ y: 0, animated: false });
            }}
            onClose={() => setFormats(false)}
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
              onDeleted={() => goHome()}
              onDuplicated={(id) => {
                setMenu(false);
                router.push(`/b/${id}`);
              }}
            />
          ) : null}
          {toast}
        </>
      }
    >
      <LoadNotice failed={failed} onRetry={load} />
      {board.is_archived ? (
        <T size="caption" tone="muted">
          {COPY.board.archived}
        </T>
      ) : null}

      {area && areaGoal ? (
        <AreaScreen area={area} {...shared} />
      ) : open && BoardView ? (
        <>
          <Lead
            title={open.projection.core.goal?.title ?? ''}
            help={
              empty
                ? format === 'mandalart'
                  ? COPY.board.emptyHelp
                  : COPY.board.emptyHelpOutline
                : null
            }
          />
          <BoardView layout={open.layout} board={open.projection} {...shared} />
        </>
      ) : null}
    </Screen>
  );
}
