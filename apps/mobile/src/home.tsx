import {
  COPY,
  HOME_PICK_LIMIT,
  PLAN_WORDS,
  START_COPY,
  allAreas,
  chooseHomeBoard,
  createStartApi,
  deviceClock,
  goalSaves,
  habitDaysOf,
  layoutOf,
  planReadOf,
  radius,
  shownProgress,
  spacing,
  startWordOf,
  toAppError,
  wishOf,
  withShown,
  type BoardSummary,
  type OpenedHome,
  type PlanRead,
  type SavesPage,
} from '@blueprint/client';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from './account';
import { BoardMenu } from './board-menu';
import { BoardSwitcher } from './board-switcher';
import { usePlanApis } from './boards';
import { useCompletion } from './completion';
import { GoalSheet, type SheetTarget } from './goal-sheet';
import { DownIcon, GearIcon } from './icons';
import { isOnline } from './lib/network';
import { extra } from './lib/supabase';
import { useBack } from './lib/use-back';
import { useLatestLoad } from './lib/use-latest-load';
import { NewPlan } from './new-plan';
import { useBoardFormat, withDefaultView } from './plan-formats';
import { PlanTab } from './plan/plan-tab';
import { ShapeSheet } from './plan/shapes';
import {
  AreaContent,
  ItemSheet,
  WishSheet,
  announce,
  type PlanSheet,
  type Save,
} from './plan/sheets';
import { TodayTab } from './plan/today-tab';
import { useAlarm } from './plan/use-alarm';
import { LoadNotice, LoadingScreen, OverlayHost, useToast } from './screen';
import {
  BottomTabs,
  tabsBelow,
  IconButton as StartIconButton,
  MainButton,
  Screen,
  Sheet as StartSheet,
  Text,
  TitleRow,
  type StartTab,
} from './start';
import { Brand, IconButton, Late, Skeleton, T } from './ui';

interface Loaded {
  /** The board the address asked for when this was read. */
  wanted: string | null;
  boards: BoardSummary[];
  /** That board is not there: removed, or a wrong address. */
  missing: boolean;
  /** The plans that are on today, each with its own list. */
  today: OpenedHome[];
  /** The plan of the second tab. Null when there is none: then the new-plan input. */
  plan: OpenedHome | null;
  deviceDay: string;
}

/** Ticking says it by itself on Today; these messages would only cover the tabs. */
const TICK_MESSAGES: readonly string[] = [
  COPY.toast.completed,
  COPY.toast.habitDone,
  COPY.toast.uncompleted,
  COPY.toast.habitUndone,
];

/** A plan made here is on until its last day; of the older ones the one worked on last. */
const isOn = ({ board }: BoardSummary, today: string) =>
  board.period_start != null && (board.period_end == null || board.period_end >= today);

/** A plan from before keeps the sheet it had; one made here has the new ones. */
const isOld = ({ model, detail }: OpenedHome) => !model.chosen && !detail.board.period_start;

const areaOf = (plan: PlanRead, goalId: string) =>
  allAreas(layoutOf(plan)).find(({ goal }) => goal.id === goalId) ?? null;

/** The two tabs: what to do today, and the whole plan. */
export function Home() {
  const apis = usePlanApis();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  /** `goal`, `tab`: what a notification or another screen asks to be opened, once. */
  const params = useLocalSearchParams<{ board?: string; goal?: string; tab?: string }>();
  const wanted = params.board || null;
  const linked = params.goal || null;
  const toPlan = linked !== null || params.tab === 'plan';
  const { toast, show } = useToast();
  const [read, setRead] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ wanted: string | null } | null>(null);
  const [tab, setTab] = useState<StartTab>('today');
  const [switcher, setSwitcher] = useState(false);
  const [menu, setMenu] = useState(false);
  const [shapes, setShapes] = useState(false);
  /** The sheets of the new look, the one in front last. They belong to one plan. */
  const [sheets, setSheets] = useState<{ boardId: string; open: PlanSheet[] } | null>(null);
  /** The sheet with everything else about one goal. */
  const [target, setTarget] = useState<{ boardId: string; sheet: SheetTarget } | null>(null);
  const [counts, setCounts] = useState<{
    boardId: string;
    values: ReadonlyMap<string, number>;
  } | null>(null);
  const start = useMemo(() => (apis ? createStartApi(apis.client) : null), [apis]);

  const readHome = useCallback(async (): Promise<Loaded> => {
    if (!apis) throw new Error('not configured');
    const clock = deviceClock();
    const [boards, last] = await Promise.all([
      apis.boards.listBoards(),
      // Only decides which board opens first; not worth failing the home for.
      wanted ? null : apis.today.lastWorkedOnBoard().catch(() => null),
    ]);
    const usual = chooseHomeBoard(boards, wanted, last)?.board.id ?? null;
    // An archived plan is only looked at when it is asked for, never on Today.
    const kept = boards.some(({ board }) => board.id === wanted && board.is_archived);
    const main = kept ? wanted : usual;
    const active = boards.filter(({ board }) => !board.is_archived);
    const on = active.filter((item) => isOn(item, clock.today)).map(({ board }) => board.id);
    const before = active.filter(({ board }) => board.period_start == null);
    const old = chooseHomeBoard(before, wanted, last)?.board.id;
    const today = on.length > 0 ? [...on, ...(old ? [old] : [])] : usual ? [usual] : [];
    const homes = await Promise.all(
      [...new Set([...today, ...(main ? [main] : [])])].map((id) =>
        apis.today.openHome(id, clock, HOME_PICK_LIMIT),
      ),
    );
    const byId = (id: string | null) => homes.find((home) => home?.detail.board.id === id) ?? null;
    return {
      wanted,
      boards,
      missing: wanted !== null && !boards.some(({ board }) => board.id === wanted),
      today: today.flatMap((id) => byId(id) ?? []),
      plan: byId(main),
      deviceDay: clock.today,
    };
  }, [apis, wanted]);
  const load = useLatestLoad(apis ? readHome : null, {
    loaded(value) {
      setRead(value);
      setFailure(null);
    },
    failed: () => setFailure({ wanted }),
  });
  const failed = failure !== null && failure.wanted === wanted;
  // The board before stays until the chosen one is here, but not in its place.
  const loaded = failed && read?.wanted !== wanted ? null : read;

  const onToday = tab === 'today';
  const tell = useCallback<SavesPage['show']>(
    (message, action) => {
      if (!onToday || !TICK_MESSAGES.includes(message)) show(message, action);
    },
    [onToday, show],
  );
  const { toggle, pending, shown } = useCompletion(apis?.today ?? null, load, tell);

  /** With the changes that are still being saved. */
  const { today, plan } = useMemo(() => {
    const now = (home: OpenedHome): OpenedHome => ({
      ...home,
      detail: {
        ...home.detail,
        goals: home.detail.goals.map((goal) => withShown(goal, shown.get(goal.id))),
      },
      model: {
        ...home.model,
        picks: home.model.picks.map((pick) => ({
          ...pick,
          done: pending.get(pick.goal_id) ?? pick.done,
          progress_pct: shownProgress(pick.progress_pct, shown.get(pick.goal_id)),
        })),
      },
    });
    return { today: (loaded?.today ?? []).map(now), plan: loaded?.plan ? now(loaded.plan) : null };
  }, [loaded, pending, shown]);
  const deviceDay = loaded?.deviceDay ?? '';
  const words = today.map((home) => startWordOf(home.model, deviceDay));
  const newest = words.every((word) => word !== null) ? (today[0] ?? null) : null;
  const alarm = useAlarm(newest, words[0] ?? null, show);

  const planId = plan?.detail.board.id ?? null;
  const readPlan = loaded?.plan ?? null;
  const habits = apis?.habits;
  useEffect(() => {
    if (onToday || !readPlan || !habits) return;
    let current = true;
    const boardId = readPlan.detail.board.id;
    // Without the numbers the rows only lack "12일".
    habits.listCheckCounts(boardId).then(
      (values) => current && setCounts({ boardId, values }),
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [onToday, readPlan, habits]);

  useEffect(() => {
    if (!toPlan || !loaded || loaded.missing || loaded.wanted !== wanted) return;
    setTab('plan');
    router.setParams({ goal: undefined, tab: undefined });
    const goal = loaded.plan?.detail.goals.find(({ id }) => id === linked);
    if (!loaded.plan || !goal) return;
    const boardId = loaded.plan.detail.board.id;
    if (goal.level === 'sub') setSheets({ boardId, open: [{ kind: 'area', goalId: goal.id }] });
    else if (isOld(loaded.plan)) {
      setTarget({ boardId, sheet: { kind: 'goal', goalId: goal.id } });
    } else {
      setSheets({
        boardId,
        open: [goal.level === 'core' ? { kind: 'wish' } : { kind: 'item', goalId: goal.id }],
      });
    }
  }, [toPlan, linked, loaded, wanted, router]);

  const { format, choose } = useBoardFormat(
    readPlan?.detail ?? null,
    apis?.formats ?? null,
    (id, view) => {
      setRead((current) =>
        current?.plan?.detail.board.id === id
          ? {
              ...current,
              plan: {
                ...current.plan,
                detail: {
                  ...current.plan.detail,
                  views: withDefaultView(current.plan.detail.views, view),
                },
              },
            }
          : current,
      );
      // A read that began before the save still has the old shape: replace it.
      void load();
    },
    show,
  );
  const archived = plan?.detail.board.is_archived ?? false;
  function toTab(next: StartTab) {
    // Away from an archived plan: back to the ones that are on.
    if (next === 'today' && archived) router.setParams({ board: undefined });
    setTab(next);
  }
  useBack(!onToday && !!plan, () => toTab('today'));

  if (!apis || !start) return <LoadingScreen />;

  const settings = () => router.push('/settings');
  if (!loaded) {
    return (
      <Screen
        buttons={
          failed ? (
            <MainButton onPress={() => void load()}>{START_COPY.common.retry}</MainButton>
          ) : undefined
        }
      >
        {failed ? (
          <>
            <TitleRow
              action={
                <StartIconButton
                  icon="settings"
                  name={START_COPY.plan.settings}
                  onPress={settings}
                />
              }
            >
              {START_COPY.common.loadFailed}
            </TitleRow>
            <Text tone="muted">{COPY.common.loadFailedHelp}</Text>
          </>
        ) : (
          <Late>
            <View style={{ paddingTop: spacing.sm, paddingBottom: 48 }}>
              <Skeleton width={200} height={32} />
            </View>
            <View style={{ gap: spacing.sm }}>
              {[0, 1, 2].map((line) => (
                <Skeleton key={line} height={112} round={radius.md} />
              ))}
            </View>
          </Late>
        )}
      </Screen>
    );
  }

  // Said, instead of opening another plan in its place.
  if (loaded.missing && loaded.wanted === wanted) {
    const goHome = () => {
      setTab('today');
      router.setParams({ board: undefined, goal: undefined, tab: undefined });
    };
    return (
      <Screen buttons={<MainButton onPress={goHome}>{COPY.board.goHome}</MainButton>}>
        <TitleRow>{COPY.board.missing}</TitleRow>
        <Text tone="muted">{COPY.board.missingHelp}</Text>
      </Screen>
    );
  }

  /** Leaves the switcher for another screen. */
  const go = (action: () => void) => {
    setSwitcher(false);
    action();
  };
  const newPlan = () => router.push(extra.startFlow ? '/start' : '/new');
  const switcherSheet = (
    <BoardSwitcher
      open={switcher}
      boards={loaded.boards}
      currentId={planId}
      currentPct={plan?.model.progress_pct ?? 0}
      onChoose={(id) =>
        go(() => (isOnline() ? router.setParams({ board: id }) : show(COPY.common.offline)))
      }
      onArchived={(id) =>
        go(() =>
          isOnline() ? router.setParams({ board: id, tab: 'plan' }) : show(COPY.common.offline),
        )
      }
      onNew={() => go(newPlan)}
      onClose={() => setSwitcher(false)}
    />
  );

  // Without a plan the first flow is the home.
  if (!plan && extra.startFlow) return <Redirect href="/start" />;
  if (!plan) {
    return (
      <NewPlan
        apis={apis}
        nav={
          <>
            {loaded.boards.length > 0 ? (
              <BoardButton label={PLAN_WORDS.plans} onPress={() => setSwitcher(true)}>
                {PLAN_WORDS.plans}
              </BoardButton>
            ) : (
              <Brand />
            )}
            <IconButton label={COPY.common.settings} end onPress={settings}>
              <GearIcon />
            </IconButton>
          </>
        }
        sheet={switcherSheet}
        onCreated={(boardId, drafted) => {
          router.setParams({ board: boardId });
          setTab(drafted ? 'today' : 'plan');
        }}
      />
    );
  }

  // Only an archived plan is there, and it is being left.
  if (onToday && today.length === 0) return <LoadingScreen />;

  const homeOf = (boardId: string | undefined) =>
    [plan, ...today].find((home) => home.detail.board.id === boardId) ?? null;
  function push(home: OpenedHome, sheet: PlanSheet) {
    const boardId = home.detail.board.id;
    setSheets((now) => ({
      boardId,
      open: [...(now?.boardId === boardId ? now.open : []), sheet],
    }));
  }
  const pop = () =>
    setSheets((now) =>
      now && now.open.length > 1 ? { ...now, open: now.open.slice(0, -1) } : null,
    );
  function openGoal(home: OpenedHome, sheet: SheetTarget) {
    setTarget({ boardId: home.detail.board.id, sheet });
  }
  function openItem(home: OpenedHome, goalId: string) {
    if (isOld(home)) openGoal(home, { kind: 'goal', goalId });
    else push(home, { kind: 'item', goalId });
  }

  const save: Save = async (goalId, run) => {
    const result = await goalSaves.add(goalId, run);
    if (result.kind === 'saved') await result.reloaded;
    if (result.kind === 'failed') {
      const { code, message } = toAppError(result.error);
      return code === 'unknown' || code === 'offline' ? COPY.toast.saveFailed : message;
    }
    return null;
  };

  // Behind the old sheet the new one waits: a window would lie over it.
  const sheetHome = target ? null : homeOf(sheets?.boardId);
  // What was removed meanwhile has no sheet any more.
  const there = (id: string) => sheetHome?.detail.goals.some((goal) => goal.id === id);
  const sheet =
    sheets?.open
      .filter((one) =>
        one.kind === 'wish' ? sheetHome : there(one.kind === 'new' ? one.areaId : one.goalId),
      )
      .at(-1) ?? null;
  const sheetPlan = sheetHome ? planReadOf(sheetHome) : null;
  const area = sheetPlan && sheet?.kind === 'area' ? areaOf(sheetPlan, sheet.goalId) : null;
  const newIn = sheetPlan && sheet?.kind === 'new' ? areaOf(sheetPlan, sheet.areaId) : null;
  const item =
    sheetHome && sheet?.kind === 'item'
      ? (sheetHome.detail.goals.find((goal) => goal.id === sheet.goalId) ?? null)
      : null;
  const itemSheet =
    sheetHome && sheetPlan && (item || newIn) ? (
      <ItemSheet
        key={item?.id ?? 'new'}
        goal={item}
        area={newIn}
        plan={sheetPlan}
        before={startWordOf(sheetHome.model, deviceDay)}
        apis={apis}
        start={start}
        save={save}
        onMore={(goalId) => openGoal(sheetHome, { kind: 'goal', goalId, start: 'more' })}
        onClose={pop}
      />
    ) : null;
  const hasCell = (home: OpenedHome, goalId: string) =>
    home.detail.cells.some((cell) => cell.goal_node_id === goalId);
  const areaAdd = area?.add;

  const targetHome = homeOf(target?.boardId);
  const tabs = <BottomTabs active={tab} onSelect={toTab} />;
  const notice = <LoadNotice failed={failed} onRetry={load} />;

  return (
    <OverlayHost
      footerHeight={64 + tabsBelow(insets.bottom)}
      overlay={
        <>
          {targetHome ? (
            <GoalSheet
              target={target?.sheet ?? null}
              detail={targetHome.detail}
              week={targetHome.week}
              habitDays={habitDaysOf(
                targetHome.detail.board,
                targetHome.week,
                targetHome.model.day,
              )}
              apis={apis}
              say={show}
              onSaved={load}
              onToggle={(goal, done) =>
                toggle(goal, done, {
                  day: targetHome.model.day,
                  board: targetHome.detail.board,
                })
              }
              onClose={() => setTarget(null)}
            />
          ) : null}
          {switcherSheet}
          {menu ? (
            <BoardMenu
              board={plan.detail.board}
              api={apis.boards}
              onClose={() => setMenu(false)}
              onChanged={(message) => {
                setMenu(false);
                show(message);
                void load();
              }}
              onDeleted={() => {
                setMenu(false);
                router.setParams({ board: undefined });
                void load();
              }}
              onDuplicated={(id) => {
                setMenu(false);
                router.setParams({ board: id });
              }}
            />
          ) : null}
          {toast}
        </>
      }
    >
      {onToday ? (
        <TodayTab
          plans={today.map(planReadOf)}
          alarm={alarm}
          notice={notice}
          tabs={tabs}
          onToggle={({ home, detail }, pick) => {
            toggle(pick, !pick.done, { day: home.day, board: detail.board });
            if (pick.done) announce(START_COPY.today.saidUndone(pick.title));
          }}
          onOpen={({ detail }, pick) => {
            const home = homeOf(detail.board.id);
            if (home) openItem(home, pick.goal_id);
          }}
          onWrite={() => setTab('plan')}
          onNew={newPlan}
          onSettings={settings}
        />
      ) : (
        <PlanTab
          plan={planReadOf(plan)}
          shape={format}
          counts={counts?.boardId === planId ? counts.values : null}
          notice={notice}
          boards={loaded.boards.length}
          tabs={tabs}
          onWish={() => {
            const core = plan.detail.goals.find((goal) => goal.level === 'core');
            if (isOld(plan) && core) openGoal(plan, { kind: 'goal', goalId: core.id });
            else push(plan, { kind: 'wish' });
          }}
          onShape={() => setShapes(true)}
          onArea={(goalId) => push(plan, { kind: 'area', goalId })}
          onAdd={(place) => openGoal(plan, place)}
          onBoards={() => setSwitcher(true)}
          onNew={newPlan}
          onMenu={() => setMenu(true)}
          onSettings={settings}
        />
      )}
      <ShapeSheet open={shapes} shape={format} onChoose={choose} onClose={() => setShapes(false)} />
      {area && sheetHome && sheetPlan ? (
        <StartSheet open title={area.goal.title} color={area.goal.color} onClose={pop}>
          <AreaContent
            area={area}
            plan={sheetPlan}
            onItem={(goalId) => openItem(sheetHome, goalId)}
            onAdd={
              areaAdd
                ? () =>
                    isOld(sheetHome)
                      ? openGoal(sheetHome, areaAdd)
                      : push(sheetHome, { kind: 'new', areaId: area.goal.id })
                : undefined
            }
            onMenu={
              hasCell(sheetHome, area.goal.id)
                ? () => openGoal(sheetHome, { kind: 'goal', goalId: area.goal.id, start: 'more' })
                : undefined
            }
          />
        </StartSheet>
      ) : null}
      {itemSheet}
      {sheet?.kind === 'wish' && sheetHome ? (
        <WishSheet
          wish={wishOf(sheetHome)}
          onClose={pop}
          onSave={async (title) => {
            const core = sheetHome.detail.goals.find((goal) => goal.level === 'core');
            const cell = sheetHome.detail.cells.find((one) => one.goal_node_id === core?.id);
            if (!core || !cell) return COPY.toast.saveFailed;
            return save(core.id, () =>
              apis.boards.saveGoal(sheetHome.detail.board.id, cell.id, { title }),
            );
          }}
        />
      ) : null}
    </OverlayHost>
  );
}

/** The board's name in the top bar: opens the list of boards. */
function BoardButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress(): void;
  children: string;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.boardButton, pressed ? { opacity: 0.6 } : null]}
    >
      <T tone="muted" style={{ flexShrink: 1 }}>
        {children}
      </T>
      <DownIcon color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  boardButton: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
  },
});
