import {
  COPY,
  HOME_PICK_LIMIT,
  chooseHomeBoard,
  deviceClock,
  homeHeadline,
  pickMeta,
  shownProgress,
  spacing,
  type BoardSummary,
  type HomePick,
  type OpenedHome,
} from '@blueprint/client';
import { summarizeHabits, type HabitDay } from '@blueprint/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from './account';
import { CheckButton } from './board-parts';
import { usePlanApis } from './boards';
import { useCompletion } from './completion';
import { GoalSheet } from './goal-sheet';
import { CheckIcon, DownIcon, GearIcon, Mascot, PlusIcon, RightIcon } from './icons';
import { isOnline } from './lib/network';
import { useLatestLoad } from './lib/use-latest-load';
import { NewPlan } from './new-plan';
import { LoadNotice, LoadingScreen, Screen, Sheet, useToast } from './screen';
import {
  AppButton,
  Brand,
  IconButton,
  Late,
  Lead,
  Message,
  ProgressBar,
  Row,
  SectionTitle,
  Skeleton,
  T,
  layout,
} from './ui';

function PickRow({
  pick,
  onToggle,
  onOpen,
}: {
  pick: HomePick;
  onToggle(done: boolean): void;
  onOpen(): void;
}) {
  const meta = pickMeta(pick);
  return (
    <View style={styles.pick}>
      <CheckButton title={pick.title} done={pick.done} inset={spacing.lg} onToggle={onToggle} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          meta ? `${COPY.row.open(pick.title)}, ${meta.text}` : COPY.row.open(pick.title)
        }
        onPress={onOpen}
        style={({ pressed }) => [styles.pickMain, pressed ? { opacity: 0.6 } : null]}
      >
        <T tone={pick.done ? 'muted' : 'text'}>{pick.title}</T>
        {meta ? (
          <T size="caption" tone={meta.urgent ? 'danger' : 'muted'}>
            {meta.text}
          </T>
        ) : null}
      </Pressable>
    </View>
  );
}

/** Every board, the archived ones last, and the way to a new plan. */
function BoardSwitcher({
  open,
  boards,
  currentId,
  currentPct,
  onChoose,
  onArchived,
  onNew,
  onClose,
}: {
  open: boolean;
  boards: readonly BoardSummary[];
  currentId: string | null;
  currentPct: number;
  onChoose(boardId: string): void;
  onArchived(boardId: string): void;
  onNew(): void;
  onClose(): void;
}) {
  const c = useColors();
  const active = boards.filter((item) => !item.board.is_archived);
  const archived = boards.filter((item) => item.board.is_archived);
  const years = new Set(boards.map((item) => item.board.year)).size > 1;
  const row = (item: BoardSummary, onPress: () => void) => {
    const { board, achievement_pct } = item;
    const current = board.id === currentId;
    const pct = `${current ? currentPct : achievement_pct}%`;
    const detail = years ? `${board.year}년 · ${pct}` : pct;
    return (
      <Row
        key={board.id}
        minHeight={72}
        label={`${board.title}, ${detail}${current ? ', 지금 보는 보드' : ''}`}
        onPress={onPress}
      >
        <View style={layout.grow}>
          <T>{board.title}</T>
          <T size="caption" tone="muted">
            {detail}
          </T>
        </View>
        {current ? <CheckIcon color={c.accent} /> : null}
      </Row>
    );
  };
  return (
    <Sheet open={open} onClose={onClose} title={COPY.home.boards}>
      {active.map((item) => row(item, () => onChoose(item.board.id)))}
      <Row label={COPY.home.newPlan} onPress={onNew}>
        <PlusIcon />
        <T style={layout.grow}>{COPY.home.newPlan}</T>
      </Row>
      {archived.length > 0 ? (
        <View style={{ marginTop: spacing.md }}>
          <SectionTitle>{COPY.home.archived}</SectionTitle>
          {archived.map((item) => row(item, () => onArchived(item.board.id)))}
        </View>
      ) : null}
    </Sheet>
  );
}

interface Loaded {
  /** The board the address asked for when this was read. */
  wanted: string | null;
  boards: BoardSummary[];
  /** Null when there is no board to show: the home is then the new-plan input. */
  home: OpenedHome | null;
  today: string;
}

/** S-01: what to do today on one board, and the way to the whole plan. */
export function Home() {
  const c = useColors();
  const apis = usePlanApis();
  const router = useRouter();
  const wanted = useLocalSearchParams<{ board?: string }>().board || null;
  const { toast, show, visible: toastVisible } = useToast();
  const [read, setRead] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ wanted: string | null } | null>(null);
  const [switcher, setSwitcher] = useState(false);
  const [goalId, setGoalId] = useState<string | null>(null);

  const readHome = useCallback(async (): Promise<Loaded> => {
    if (!apis) throw new Error('not configured');
    const clock = deviceClock();
    const [boards, last] = await Promise.all([
      apis.boards.listBoards(),
      // Only decides which board opens first; not worth failing the home for.
      wanted ? null : apis.today.lastWorkedOnBoard().catch(() => null),
    ]);
    const chosen = chooseHomeBoard(boards, wanted, last);
    const home = chosen ? await apis.today.openHome(chosen.board.id, clock, HOME_PICK_LIMIT) : null;
    return { wanted, boards, home, today: clock.today };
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

  const { toggle, pending, shown } = useCompletion(apis?.today ?? null, load, show, loaded?.today);
  const home = loaded?.home ?? null;
  const today = loaded?.today ?? '';
  const habitDays = useMemo<ReadonlyMap<string, HabitDay>>(
    () =>
      home
        ? summarizeHabits(home.week.rules, home.week.checks, home.detail.board, today)
        : new Map(),
    [home, today],
  );

  if (!apis) return <LoadingScreen />;

  const gear = (
    <IconButton label={COPY.common.settings} end onPress={() => router.push('/settings')}>
      <GearIcon />
    </IconButton>
  );

  if (!loaded) {
    return failed ? (
      <Screen
        nav={
          <>
            <Brand />
            {gear}
          </>
        }
        footer={<AppButton label={COPY.common.retry} onPress={() => void load()} />}
      >
        <Message title={COPY.common.loadFailed} help={COPY.common.loadFailedHelp} />
      </Screen>
    ) : (
      <Screen nav={<View />}>
        <Late style={{ flexGrow: 1 }}>
          <View style={{ paddingTop: spacing.lg, paddingBottom: spacing.md }}>
            <Skeleton width={240} height={32} />
          </View>
          {[200, 168, 216].map((width) => (
            <View key={width} style={[layout.row, { minHeight: 72 }]}>
              <Skeleton width={24} height={24} round={12} />
              <Skeleton width={width} height={24} />
            </View>
          ))}
          <View style={layout.bottom}>
            <Skeleton height={96} round={24} />
          </View>
        </Late>
      </Screen>
    );
  }

  /** Leaves the switcher for another screen. */
  const go = (action: () => void) => {
    setSwitcher(false);
    action();
  };
  const switcherSheet = (
    <BoardSwitcher
      open={switcher}
      boards={loaded.boards}
      currentId={home?.detail.board.id ?? null}
      currentPct={home?.model.progress_pct ?? 0}
      onChoose={(id) =>
        go(() => (isOnline() ? router.setParams({ board: id }) : show(COPY.common.offline)))
      }
      onArchived={(id) => go(() => router.push(`/b/${id}`))}
      onNew={() => go(() => router.push('/new'))}
      onClose={() => setSwitcher(false)}
    />
  );

  if (!home) {
    return (
      <NewPlan
        apis={apis}
        nav={
          <>
            {loaded.boards.length > 0 ? (
              <BoardButton label={COPY.home.boards} onPress={() => setSwitcher(true)}>
                {COPY.home.boards}
              </BoardButton>
            ) : (
              <Brand />
            )}
            {gear}
          </>
        }
        sheet={switcherSheet}
        onCreated={(boardId, drafted) => {
          router.setParams({ board: boardId });
          if (!drafted) router.push(`/b/${boardId}`);
        }}
      />
    );
  }

  const { model, detail, week } = home;
  const picks = model.picks.map((pick) => ({
    ...pick,
    done: pending.get(pick.goal_id) ?? pick.done,
    progress_pct: shownProgress(pick.progress_pct, shown.get(pick.goal_id)),
  }));
  const headline = homeHeadline({ ...model, picks });
  // The last row stays while its undo is on offer; then the message takes over.
  const listed = headline.kind === 'list' || (picks.length > 0 && toastVisible);
  const openBoard = () => router.push(`/b/${model.board.id}`);

  return (
    <Screen
      nav={
        <>
          <BoardButton
            label={COPY.home.switchBoard(model.board.title)}
            onPress={() => setSwitcher(true)}
          >
            {model.board.title}
          </BoardButton>
          {gear}
        </>
      }
      footer={
        <>
          {headline.kind === 'empty' ? (
            <AppButton label={COPY.home.writeGoals} onPress={openBoard} />
          ) : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={COPY.home.openBoard(model.progress_pct)}
              onPress={openBoard}
              style={({ pressed }) => [
                styles.door,
                { backgroundColor: c.surface },
                pressed ? { opacity: 0.6 } : null,
              ]}
            >
              <View style={[layout.row, { gap: spacing.sm }]}>
                <T>{COPY.home.overall}</T>
                <T tone="accent" medium style={layout.grow}>
                  {model.progress_pct}%
                </T>
                <RightIcon color={c.textMuted} />
              </View>
              <ProgressBar value={model.progress_pct} label={COPY.home.overall} />
            </Pressable>
          )}
          {headline.kind === 'complete' && !listed ? (
            <AppButton label={COPY.home.newPlan} onPress={() => router.push('/new')} />
          ) : null}
        </>
      }
      overlay={
        <>
          <GoalSheet
            target={goalId ? { kind: 'goal', goalId } : null}
            detail={detail}
            week={week}
            habitDays={habitDays}
            apis={apis}
            say={show}
            onSaved={load}
            onToggle={toggle}
            onClose={() => setGoalId(null)}
          />
          {switcherSheet}
          {toast}
        </>
      }
    >
      <LoadNotice failed={failed} onRetry={load} />
      {listed ? (
        <>
          <Lead title={headline.title} />
          <View style={{ marginHorizontal: -spacing.lg }}>
            {picks.map((pick) => (
              <PickRow
                key={pick.goal_id}
                pick={pick}
                onToggle={(done) => toggle(pick, done)}
                onOpen={() => setGoalId(pick.goal_id)}
              />
            ))}
          </View>
        </>
      ) : (
        <Message title={headline.title} help={headline.help}>
          <Mascot />
        </Message>
      )}
    </Screen>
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
  pick: { flexDirection: 'row', minHeight: 72 },
  pickMain: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingRight: spacing.lg,
  },
  boardButton: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
  },
  door: { gap: spacing.md, padding: spacing.lg, borderRadius: 24 },
});
