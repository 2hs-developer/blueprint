'use client';

import {
  COPY,
  HOME_PICK_LIMIT,
  START_COPY,
  allAreas,
  chooseHomeBoard,
  clockOfPlan,
  currentRule,
  deviceClock,
  goalSaves,
  habitDaysOf,
  layoutOf,
  startWordOf,
  toggleGoal,
  withShown,
  type BoardSummary,
  type Completable,
  type GoalShown,
  type PlanRead,
  type TodayClock,
} from '@blueprint/client';
import type { GoalNode } from '@blueprint/shared-types';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { usePlanApis, type PlanApis } from '../../lib/boards';
import {
  boardChanges,
  goOffline,
  lastWork,
  openOffline,
  useOfflineStatus,
} from '../../lib/offline';
import { BackClosesSheets, afterSheets, pushStep } from '../../lib/sheet-back';
import { useLatestLoad } from '../../lib/use-latest-load';
import { useSlow } from '../../lib/use-slow';
import { useAccount } from '../account';
import { BoardMenu } from '../board-menu';
import { GoalSheet, type SheetTarget } from '../goal-sheet';
import { useBoardFormat, withDefaultView } from '../plan-formats';
import { BottomTabs, Card, MainButton, Screen, Title, focusHeading, type StartTab } from '../start';
import { SlowScreen } from '../slow-screen';
import { useToast } from '../ui';
import { AddSheet, AreaSheet, EditSheet, WishSheet } from './item-sheets';
import './plan.css';
import { PlanTab } from './plan-tab';
import { TodayTab } from './today-tab';

interface Loaded {
  /** The address this was read for. */
  key: string;
  boards: BoardSummary[];
  /** What today's list is made of. */
  today: PlanRead[];
  /** What the plan tab shows. */
  plan: PlanRead;
  clock: TodayClock;
}

/** A sheet of this screen; the last one is on top. */
type OpenSheet =
  | { kind: 'area'; id: string }
  | { kind: 'edit'; id: string }
  | { kind: 'add'; areaId: string }
  | { kind: 'wish' };

/** One tick says enough on today's list: pressing it again takes it back. */
const TICK_MESSAGES: readonly string[] = [
  COPY.toast.habitDone,
  COPY.toast.habitUndone,
  COPY.toast.completed,
  COPY.toast.uncompleted,
  COPY.toast.undone,
];

const NOTHING = new Map<string, never>();

/** A plan with a first day is one of the new kind: all of them are in today's list. */
const isCurrent = ({ board }: BoardSummary, today: string) =>
  board.period_start != null && (board.period_end == null || board.period_end >= today);

function useScreenReader() {
  const [said, setSaid] = useState({ text: '', turn: 0 });
  const say = useCallback(
    (text: string) => setSaid((before) => ({ text, turn: before.turn + 1 })),
    [],
  );
  // A sentence said twice is a new one, or it would not be read.
  const region = (
    <div className="sr-only" role="status">
      <span key={said.turn}>{said.text}</span>
    </div>
  );
  return { say, region };
}

const areaPosition = (value: string | null) =>
  value !== null && /^[0-35-8]$/.test(value) ? Number(value) : null;

/**
 * "오늘" and "계획" (S-start-13, 14). One read feeds both, so changing tabs
 * needs no connection and never shows an empty screen.
 */
export function Main({
  boardId,
  empty,
  missing,
}: {
  /** `/b/<id>`: opens on the plan tab of this plan. */
  boardId?: string;
  /** What is shown to a person without a plan. */
  empty: (boards: readonly BoardSummary[], reload: () => Promise<void>) => ReactNode;
  missing?: ReactNode;
}) {
  const apis = usePlanApis();
  const router = useRouter();
  const pathname = usePathname();
  const userId = useAccount().user?.id;
  const params = useSearchParams();
  const wanted = boardId ?? params.get('board');
  const asked = params.get('tab');
  const tab: StartTab = asked === 'plan' || (boardId && asked !== 'today') ? 'plan' : 'today';
  const key = wanted ?? '';

  const [read, setRead] = useState<Loaded | null>(null);
  const [none, setNone] = useState<{ key: string; boards: BoardSummary[]; gone: boolean } | null>(
    null,
  );
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [sheets, setSheets] = useState<{ plan: string; open: OpenSheet[] }>({ plan: '', open: [] });
  const [target, setTarget] = useState<{ plan: string; sheet: SheetTarget } | null>(null);
  const [managing, setManaging] = useState(false);
  const { toast, show } = useToast();
  const { say, region } = useScreenReader();

  const readAll = useCallback(async () => {
    if (!apis || !userId) throw new Error('not signed in');
    const offline = await openOffline(userId);
    const clock = deviceClock();
    const [{ data: boards, saved_at }, last] = await Promise.all([
      offline.listBoards(),
      // Only decides which plan opens first; not worth failing for.
      wanted ? null : lastWork(userId, apis.today),
    ]);
    const active = boards.filter(({ board }) => !board.is_archived);
    const current = active.filter((item) => isCurrent(item, clock.today));
    const old = active.filter(({ board }) => board.period_start == null);
    const main = chooseHomeBoard(boards, wanted, last)?.board.id ?? null;
    const oldOne = chooseHomeBoard(old, wanted, last)?.board.id ?? null;
    const today =
      current.length > 0
        ? [...current.map(({ board }) => board.id), ...(oldOne ? [oldOne] : [])]
        : main
          ? [main]
          : [];
    const shown = boardId ?? main;
    const plans = await Promise.all(
      [...new Set([...today, ...(shown ? [shown] : [])])].map((id) =>
        offline.readPlan(id, clock, HOME_PICK_LIMIT, {
          saved_only: saved_at !== null,
          counts: id === shown,
        }),
      ),
    );
    const found = plans.flatMap((plan) => (plan ? [plan.data] : []));
    const byId = (id: string | null) => found.find(({ detail }) => detail.board.id === id);
    return {
      key,
      boards,
      clock,
      today: today.flatMap((id) => byId(id) ?? []),
      plan: byId(shown) ?? null,
    };
  }, [apis, userId, wanted, boardId, key]);

  /** The plan as read last, for what goes on after an answer. */
  const newest = useRef<PlanRead | null>(null);
  const load = useLatestLoad(apis && userId ? readAll : null, {
    loaded(value) {
      const { plan } = value;
      newest.current = plan;
      if (plan) setRead({ ...value, plan });
      setNone(plan ? null : { key, boards: value.boards, gone: boardId !== undefined });
      setFailedKey(null);
    },
    failed: () => setFailedKey(key),
  });

  const onToday = useRef(tab === 'today');
  useEffect(() => {
    onToday.current = tab === 'today';
  }, [tab]);
  useEffect(
    () =>
      goalSaves.attach({
        reload: load,
        show(message, action) {
          if (!onToday.current || !TICK_MESSAGES.includes(message)) show(message, action);
        },
      }),
    [load, show],
  );
  const shown = useSyncExternalStore(goalSaves.subscribe, goalSaves.getShown, () => NOTHING);

  // The plan before stays until the chosen one is here, but not in its place.
  const failed = failedKey === key;
  const loaded = failed && read?.key !== key ? null : read;
  const withSaves = useCallback(
    (plan: PlanRead): PlanRead => ({
      ...plan,
      detail: {
        ...plan.detail,
        goals: plan.detail.goals.map((goal) => withShown(goal, shown.get(goal.id))),
      },
    }),
    [shown],
  );
  const plan = useMemo(() => loaded && withSaves(loaded.plan), [loaded, withSaves]);
  const todayPlans = useMemo(() => loaded?.today.map(withSaves) ?? [], [loaded, withSaves]);

  const shownId = useRef<string | null>(null);
  useEffect(() => {
    shownId.current = plan?.detail.board.id ?? null;
  }, [plan]);
  const { format, choose } = useBoardFormat(
    loaded?.plan.detail ?? null,
    apis?.formats ?? null,
    (id, view) => {
      setRead(
        (current) =>
          current && {
            ...current,
            plan:
              current.plan.detail.board.id === id
                ? {
                    ...current.plan,
                    detail: {
                      ...current.plan.detail,
                      views: withDefaultView(current.plan.detail.views, view),
                    },
                  }
                : current.plan,
          },
      );
      // A read that began before the save still has the old shape: replace it.
      if (id === shownId.current) void load();
    },
    show,
  );

  // Each tab is where it was left.
  const scrolled = useRef<Record<StartTab, number>>({ today: 0, plan: 0 });
  const lastTab = useRef(tab);
  useLayoutEffect(() => {
    if (lastTab.current === tab) return;
    lastTab.current = tab;
    window.scrollTo(0, scrolled.current[tab]);
    focusHeading();
  }, [tab]);

  // Links into the plan: `?goal=` opens the item, `?area=` its area. Once.
  const linked = useRef(false);
  useEffect(() => {
    if (!loaded || linked.current) return;
    linked.current = true;
    const { detail } = loaded.plan;
    const search = new URLSearchParams(window.location.search);
    const goalId = search.get('goal');
    if (goalId && detail.goals.some(({ id }) => id === goalId)) {
      setTarget({ plan: detail.board.id, sheet: { kind: 'goal', goalId } });
    }
    openAreaAt(detail, areaPosition(search.get('area')));
  }, [loaded]);

  function openAreaAt({ board, cells }: PlanRead['detail'], position: number | null) {
    const cell = cells.find((item) => item.level === 'sub' && item.position_index === position);
    if (cell?.goal_node_id) {
      setSheets({ plan: board.id, open: [{ kind: 'area', id: cell.goal_node_id }] });
    }
  }

  function go(href: string) {
    if (!navigator.onLine && !goOffline(href)) show(COPY.common.offline);
    else if (navigator.onLine) afterSheets(() => router.push(href));
  }

  /** In place: asking the server for the same page needs a connection. */
  function setAddress(change: Record<string, string>) {
    const next = new URLSearchParams(window.location.search);
    for (const name of ['goal', 'area']) next.delete(name);
    for (const [name, value] of Object.entries(change)) next.set(name, value);
    pushStep(null, `${pathname}?${next}`);
  }

  if (!loaded || !plan || !apis || (none && none.key === key)) {
    if (none?.key === key) return none.gone ? missing : empty(none.boards, load);
    return failed ? <Failed onRetry={load} /> : <Waiting tab={tab} />;
  }

  const { board } = plan.detail;
  const tabs = (
    <BottomTabs
      active={tab}
      onSelect={(next) => {
        if (next === tab) return window.scrollTo(0, 0);
        // An archived plan is not in today's list.
        if (board.is_archived) return go('/');
        scrolled.current[tab] = window.scrollY;
        setAddress({ tab: next });
      }}
    />
  );
  const planOf = (id: string | undefined) =>
    [plan, ...todayPlans].find(({ detail }) => detail.board.id === id) ?? null;

  function onToggle({ detail, home }: PlanRead, item: Completable, done: boolean) {
    const changes = boardChanges(detail);
    if (!changes) return;
    toggleGoal(goalSaves, changes, item, done, {
      today: clockOfPlan(deviceClock(), detail.board).today,
      screen: home.day,
    });
  }

  /** A plan from before: made without choosing what to begin with. */
  const isOlder = ({ home, detail }: PlanRead) => !home.chosen && !detail.board.period_start;

  /** A plan from before keeps the sheet it had; the new kind has its own. */
  function openItem(of: PlanRead, goal: Pick<GoalNode, 'id'>) {
    const { id } = of.detail.board;
    if (isOlder(of)) {
      setTarget({ plan: id, sheet: { kind: 'goal', goalId: goal.id } });
    } else {
      setSheets((before) => ({
        plan: id,
        open: [...(before.plan === id ? before.open : []), { kind: 'edit', id: goal.id }],
      }));
    }
  }

  return (
    <BackClosesSheets value>
      {tab === 'today' ? (
        <TodayTab
          plans={todayPlans}
          clock={loaded.clock}
          pending={shown}
          failed={failed}
          onRetry={load}
          tabs={tabs}
          onSettings={() => go('/settings')}
          onNew={() => go('/new')}
          onOpen={openItem}
          onToggle={(of, pick, done) => {
            onToggle(of, pick, done);
            say(
              done
                ? START_COPY.today.tickName(pick.title, true)
                : START_COPY.today.saidUndone(pick.title),
            );
          }}
        />
      ) : (
        <PlanTab
          plan={plan}
          boards={loaded.boards}
          format={format}
          onFormat={choose}
          failed={failed}
          onRetry={load}
          tabs={tabs}
          onSettings={() => go('/settings')}
          onArea={(id) => setSheets({ plan: board.id, open: [{ kind: 'area', id }] })}
          onWish={() => {
            const core = plan.detail.goals.find((goal) => goal.level === 'core');
            if (board.period_start) setSheets({ plan: board.id, open: [{ kind: 'wish' }] });
            else if (core) {
              setTarget({ plan: board.id, sheet: { kind: 'goal', goalId: core.id } });
            }
          }}
          onAddArea={(position) => {
            const core = plan.detail.cells.find((cell) => cell.level === 'core');
            if (!core) return;
            setTarget({
              plan: board.id,
              sheet: { kind: 'add', level: 'sub', parentCellId: core.id, position },
            });
          }}
          onChoose={(item) => {
            if (boardId || item.board.is_archived) go(`/b/${item.board.id}`);
            else {
              setAddress({ board: item.board.id });
              window.scrollTo(0, 0);
            }
          }}
          onNew={() => go('/new')}
          onManage={() => setManaging(true)}
        />
      )}
      <Sheets
        key={sheets.plan}
        plan={planOf(sheets.plan)}
        open={sheets.open}
        clock={loaded.clock}
        pending={shown}
        toast={toast}
        onToggle={(of, goal, done) =>
          onToggle(
            of,
            {
              kind: currentRule(of.habits.rules, goal.id, of.home.day) ? 'habit' : 'goal',
              goal_id: goal.id,
              cell_id: of.detail.cells.find((cell) => cell.goal_node_id === goal.id)?.id ?? null,
              progress_pct: goal.progress_pct,
            },
            done,
          )
        }
        isOlder={isOlder}
        apis={apis}
        reload={load}
        say={say}
        push={(sheet) => setSheets({ ...sheets, open: [...sheets.open, sheet] })}
        pop={() => setSheets((before) => ({ ...before, open: before.open.slice(0, -1) }))}
        onGoal={(sheet) => setTarget({ plan: sheets.plan, sheet })}
        openItem={openItem}
      />
      <OlderSheet
        plan={planOf(target?.plan)}
        target={target?.sheet ?? null}
        apis={apis}
        reload={load}
        onToggle={onToggle}
        onAdded={(position) => {
          // Read again by now: the new area opens, ready for its first items.
          if (newest.current) openAreaAt(newest.current.detail, position);
        }}
        onClose={() => setTarget(null)}
      />
      {managing ? (
        <BoardMenu
          board={board}
          api={apis.boards}
          onClose={() => setManaging(false)}
          onChanged={(message) => {
            setManaging(false);
            show(message);
            void load();
          }}
          onDeleted={() => {
            setManaging(false);
            afterSheets(() => {
              router.replace('/');
              void load();
            });
          }}
          onDuplicated={(id) => {
            setManaging(false);
            afterSheets(() => router.push(`/b/${id}`));
          }}
        />
      ) : null}
      {region}
      {sheets.open.at(-1)?.kind === 'area' && !target ? null : toast}
    </BackClosesSheets>
  );
}

/** The sheets of the new look for one plan; only the one on top is open. */
function Sheets({
  plan,
  open,
  clock,
  pending,
  isOlder,
  toast,
  onToggle,
  apis,
  reload,
  say,
  push,
  pop,
  onGoal,
  openItem,
}: {
  plan: PlanRead | null;
  open: readonly OpenSheet[];
  clock: TodayClock;
  /** Ticks that are still being saved. */
  pending: ReadonlyMap<string, GoalShown>;
  isOlder(plan: PlanRead): boolean;
  /** Shown in the area sheet while it is open: a page behind a sheet cannot be pressed. */
  toast: ReactNode;
  onToggle(plan: PlanRead, goal: GoalNode, done: boolean): void;
  apis: PlanApis;
  reload(): Promise<void>;
  say(message: string): void;
  push(sheet: OpenSheet): void;
  pop(): void;
  onGoal(sheet: SheetTarget): void;
  openItem(plan: PlanRead, goal: GoalNode): void;
}) {
  const top = open.at(-1);
  if (!plan || !top) return null;
  const { detail, home } = plan;
  const shared = {
    plan,
    apis,
    say,
    onClose: pop,
    when: (home.starts_on ? startWordOf(home, clock.today) : null) ?? ('today' as const),
  };
  if (top.kind === 'wish') {
    const core = detail.goals.find((goal) => goal.level === 'core');
    const cell = detail.cells.find((item) => item.level === 'core');
    if (!core || !cell) return null;
    return (
      <WishSheet
        wish={core.title}
        onClose={pop}
        onSave={(title) =>
          goalSaves
            .add(core.id, () => apis.boards.saveGoal(detail.board.id, cell.id, { title }))
            .then(({ kind }) => kind !== 'failed')
        }
      />
    );
  }
  if (top.kind === 'edit') {
    const goal = detail.goals.find(({ id }) => id === top.id);
    if (!goal) return null;
    return (
      <EditSheet
        key={goal.id}
        {...shared}
        goal={goal}
        onMore={() => onGoal({ kind: 'goal', goalId: goal.id, start: 'more' })}
      />
    );
  }
  const areaId = top.kind === 'add' ? top.areaId : top.id;
  const area = allAreas(layoutOf(plan)).find(({ goal }) => goal.id === areaId);
  if (!area) return null;
  if (top.kind === 'add') return <AddSheet {...shared} area={area} onSaved={reload} />;
  return (
    <AreaSheet
      plan={plan}
      area={area}
      ticks={
        isOlder(plan)
          ? {
              habits: habitDaysOf(detail.board, plan.habits, home.day),
              pending,
              onToggle: (goal, done) => onToggle(plan, goal, done),
            }
          : undefined
      }
      onItem={(goal) => openItem(plan, goal)}
      onAdd={() => {
        if (home.chosen || detail.board.period_start) push({ kind: 'add', areaId });
        else if (area.cellId && area.freeSlot !== null) {
          onGoal({
            kind: 'add',
            level: 'action',
            parentCellId: area.cellId,
            position: area.freeSlot,
          });
        }
      }}
      toast={toast}
      onEdit={() => onGoal({ kind: 'goal', goalId: areaId, start: 'more' })}
      onClose={pop}
    />
  );
}

/** S-04 as before: notes, history, colour, delete, and all of an older plan. */
function OlderSheet({
  plan,
  target,
  apis,
  reload,
  onToggle,
  onAdded,
  onClose,
}: {
  plan: PlanRead | null;
  target: SheetTarget | null;
  apis: PlanApis;
  reload(): Promise<void>;
  onToggle(plan: PlanRead, item: Completable, done: boolean): void;
  onAdded(position: number): void;
  onClose(): void;
}) {
  const changes = useMemo(() => boardChanges(plan?.detail), [plan]);
  const days = useMemo(
    () => (plan ? habitDaysOf(plan.detail.board, plan.habits, plan.home.day) : NOTHING),
    [plan],
  );
  if (!plan) return null;
  return (
    <GoalSheet
      target={target}
      detail={plan.detail}
      week={plan.habits}
      habitDays={days}
      apis={apis}
      changes={changes}
      onSaved={reload}
      onToggle={(item, done) => onToggle(plan, item, done)}
      onAdded={(place) => place.level === 'sub' && onAdded(place.position)}
      onClose={onClose}
    />
  );
}

function Failed({ onRetry }: { onRetry(): Promise<void> }) {
  const connected = useOfflineStatus()?.online ?? true;
  return (
    <Screen>
      <div className="st-bar" />
      <Title help={connected ? COPY.common.loadFailedHelp : COPY.offline.nothingSavedHelp}>
        {connected ? START_COPY.common.loadFailed : COPY.offline.nothingSaved}
      </Title>
      <MainButton top={24} onClick={() => void onRetry()}>
        {START_COPY.common.retry}
      </MainButton>
    </Screen>
  );
}

/** Where things will stand, in grey; after a long wait the way to try again. */
export function Waiting({ tab = 'today' }: { tab?: StartTab }) {
  if (useSlow()) return <SlowScreen />;
  return (
    <Screen>
      <div className="st-waiting" aria-busy="true" role="status" aria-label={COPY.common.loading}>
        <div className="st-bar" />
        {tab === 'today' ? (
          <Card top={24}>
            <span className="skeleton" style={{ height: 316 }} />
          </Card>
        ) : (
          <div className="st-nine" style={{ marginTop: 40 }}>
            {Array.from({ length: 9 }, (_, index) => (
              <span key={index} className="skeleton" style={{ minHeight: 88 }} />
            ))}
          </div>
        )}
      </div>
    </Screen>
  );
}
