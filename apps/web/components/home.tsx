'use client';

import {
  COPY,
  HOME_PICK_LIMIT,
  chooseHomeBoard,
  deviceClock,
  homeHeadline,
  pickMeta,
  shownProgress,
  type BoardSummary,
  type HomePick,
  type HomeHabits,
  type HomeModel,
  type BoardDetail,
} from '@blueprint/client';
import { summarizeHabits, type HabitDay } from '@blueprint/core';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { usePlanApis } from '../lib/boards';
import { boardChanges, lastWork, openOffline, useOfflineStatus } from '../lib/offline';
import { useLatestLoad } from '../lib/use-latest-load';
import { useAccount } from './account';
import { CheckButton } from './check-button';
import { useCompletion } from './completion';
import { GoalSheet } from './goal-sheet';
import { CheckIcon, DownIcon, GearIcon, Mascot, PlusIcon, RightIcon } from './icons';
import { NewPlan } from './new-plan';
import { OfflineLine } from './offline-line';
import {
  Brand,
  Button,
  ButtonLink,
  LoadingScreen,
  Message,
  ProgressBar,
  Sheet,
  useToast,
} from './ui';

const Gear = () => (
  <Link href="/settings" className="icon-btn end" aria-label={COPY.common.settings}>
    <GearIcon />
  </Link>
);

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
    <li className={`goal-row${pick.done ? ' is-done' : ''}`}>
      <CheckButton goalId={pick.goal_id} title={pick.title} done={pick.done} onToggle={onToggle} />
      <button
        type="button"
        className="goal-main"
        aria-label={meta ? `${COPY.row.open(pick.title)}, ${meta.text}` : COPY.row.open(pick.title)}
        onClick={onOpen}
      >
        <span className="goal-title">{pick.title}</span>
        {meta ? (
          <span className={`caption${meta.urgent ? ' is-urgent' : ''}`}>{meta.text}</span>
        ) : null}
      </button>
    </li>
  );
}

/** Every board, the archived ones last, and the way to a new plan. */
function BoardSwitcher({
  open,
  boards,
  currentId,
  currentPct,
  onChoose,
  onClose,
}: {
  open: boolean;
  boards: readonly BoardSummary[];
  currentId: string | null;
  currentPct: number;
  onChoose(boardId: string): void;
  onClose(): void;
}) {
  const active = boards.filter((item) => !item.board.is_archived);
  const archived = boards.filter((item) => item.board.is_archived);
  const years = new Set(boards.map((item) => item.board.year)).size > 1;
  const detail = ({ board, achievement_pct }: BoardSummary) => {
    const pct = `${board.id === currentId ? currentPct : achievement_pct}%`;
    return years ? `${board.year}년 · ${pct}` : pct;
  };
  return (
    <Sheet open={open} onClose={onClose} title={COPY.home.boards}>
      <ul>
        {active.map((item) => (
          <li key={item.board.id}>
            <button
              type="button"
              className="board-row"
              aria-current={item.board.id === currentId || undefined}
              onClick={() => onChoose(item.board.id)}
            >
              <span>
                {item.board.title}
                <span className="caption">{detail(item)}</span>
              </span>
              {item.board.id === currentId ? <CheckIcon /> : null}
            </button>
          </li>
        ))}
        <li>
          <Link href="/new" className="board-row is-add">
            <PlusIcon />
            {COPY.home.newPlan}
          </Link>
        </li>
      </ul>
      {archived.length > 0 ? (
        <>
          <h3 className="section-title" style={{ marginTop: 16 }}>
            {COPY.home.archived}
          </h3>
          <ul>
            {archived.map((item) => (
              <li key={item.board.id}>
                <Link href={`/b/${item.board.id}`} className="board-row">
                  <span>
                    {item.board.title}
                    <span className="caption">{detail(item)}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Sheet>
  );
}

interface Loaded {
  /** The board the address asked for when this was read. */
  wanted: string | null;
  boards: BoardSummary[];
  /** Null when there is no board to show: the home is then the new-plan input. */
  home: { model: HomeModel; detail: BoardDetail; week: HomeHabits } | null;
  today: string;
}

/** S-01: what to do today on one board, and the way to the whole plan. */
export function Home() {
  const apis = usePlanApis();
  const userId = useAccount().user?.id;
  const connected = useOfflineStatus()?.online ?? true;
  const wanted = useSearchParams().get('board');
  const { toast, show, visible: toastVisible } = useToast();
  const [read, setRead] = useState<Loaded | null>(null);
  const [failure, setFailure] = useState<{ wanted: string | null } | null>(null);
  const [switcher, setSwitcher] = useState(false);
  const [goalId, setGoalId] = useState<string | null>(null);

  const readHome = useCallback(async (): Promise<Loaded> => {
    if (!apis || !userId) throw new Error('not signed in');
    const offline = await openOffline(userId);
    const clock = deviceClock();
    const [{ data: boards, saved_at }, last] = await Promise.all([
      offline.listBoards(),
      // Only decides which board opens first; not worth failing the home for.
      wanted ? null : lastWork(userId, apis.today),
    ]);
    const chosen = chooseHomeBoard(boards, wanted, last);
    const plan = chosen
      ? await offline.readPlan(chosen.board.id, clock, HOME_PICK_LIMIT, {
          saved_only: saved_at !== null,
        })
      : null;
    const home = plan && {
      model: plan.data.home,
      detail: plan.data.detail,
      week: plan.data.habits,
    };
    return { wanted, boards, home, today: clock.today };
  }, [apis, userId, wanted]);
  const load = useLatestLoad(apis ? readHome : null, {
    loaded(value) {
      setRead(value);
      setFailure(null);
    },
    failed: () => setFailure({ wanted }),
  });
  const failed = failure?.wanted === wanted;
  // The board before stays until the chosen one is here, but not in its place.
  const loaded = failed && read?.wanted !== wanted ? null : read;

  const home = loaded?.home ?? null;
  const changes = useMemo(() => boardChanges(home?.detail), [home]);
  const { toggle, pending, shown } = useCompletion(changes, load, show, loaded?.today);
  const today = loaded?.today ?? '';
  const habitDays = useMemo<ReadonlyMap<string, HabitDay>>(
    () =>
      home
        ? summarizeHabits(home.week.rules, home.week.checks, home.detail.board, today)
        : new Map(),
    [home, today],
  );

  if (!apis) return <LoadingScreen />;

  if (!loaded) {
    return failed ? (
      <main className="screen is-plain">
        <div className="nav">
          <Brand />
          <Gear />
        </div>
        <Message
          title={connected ? COPY.common.loadFailed : COPY.offline.nothingSaved}
          help={connected ? COPY.common.loadFailedHelp : COPY.offline.nothingSavedHelp}
        />
        <div className="bottom">
          <Button onClick={() => void load()}>{COPY.common.retry}</Button>
        </div>
      </main>
    ) : (
      <main className="screen is-plain" aria-busy="true" aria-label={COPY.common.loading}>
        <div className="nav" />
        <div className="is-late">
          <div className="lead">
            <span className="skeleton" style={{ width: 240, height: 32 }} />
          </div>
          {[200, 168, 216].map((width) => (
            <div key={width} className="row" style={{ minHeight: 72 }}>
              <span className="skeleton" style={{ width: 24, height: 24, borderRadius: '50%' }} />
              <span className="skeleton" style={{ width, height: 24 }} />
            </div>
          ))}
        </div>
        <div className="bottom is-late">
          <span className="skeleton" style={{ height: 96, borderRadius: 24 }} />
        </div>
      </main>
    );
  }

  const switcherSheet = (
    <BoardSwitcher
      open={switcher}
      boards={loaded.boards}
      currentId={home?.detail.board.id ?? null}
      currentPct={home?.model.progress_pct ?? 0}
      onChoose={(id) => {
        setSwitcher(false);
        // In place: asking the server for the same page needs a connection.
        window.history.replaceState(null, '', `/?board=${id}`);
      }}
      onClose={() => setSwitcher(false)}
    />
  );

  if (!home) {
    return (
      <>
        <NewPlan
          apis={apis}
          nav={
            <div className="nav">
              {loaded.boards.length > 0 ? (
                <button type="button" className="board-btn" onClick={() => setSwitcher(true)}>
                  {COPY.home.boards}
                  <DownIcon />
                </button>
              ) : (
                <Brand />
              )}
              <Gear />
            </div>
          }
        />
        {switcherSheet}
      </>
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

  return (
    <main className="screen is-plain">
      <div className="nav">
        <button
          type="button"
          className="board-btn"
          aria-label={COPY.home.switchBoard(model.board.title)}
          aria-haspopup="dialog"
          onClick={() => setSwitcher(true)}
        >
          <span>{model.board.title}</span>
          <DownIcon />
        </button>
        <Gear />
      </div>
      <OfflineLine failed={failed} onRetry={load} />

      {listed ? (
        <>
          <div className="lead">
            <h1 className="title">{headline.title}</h1>
          </div>
          <ul className="goal-rows">
            {picks.map((pick) => (
              <PickRow
                key={pick.goal_id}
                pick={pick}
                onToggle={(done) => toggle(pick, done)}
                onOpen={() => setGoalId(pick.goal_id)}
              />
            ))}
          </ul>
        </>
      ) : (
        <Message title={headline.title} help={headline.help}>
          <Mascot />
        </Message>
      )}

      <div className="bottom">
        {headline.kind === 'empty' ? (
          <ButtonLink href={`/b/${model.board.id}`}>{COPY.home.writeGoals}</ButtonLink>
        ) : (
          <Link
            href={`/b/${model.board.id}`}
            className="card door"
            aria-label={COPY.home.openBoard(model.progress_pct)}
          >
            <span className="door-top">
              {COPY.home.overall}
              <em>{model.progress_pct}%</em>
              <RightIcon />
            </span>
            <ProgressBar value={model.progress_pct} label={COPY.home.overall} />
          </Link>
        )}
        {headline.kind === 'complete' && !listed ? (
          <ButtonLink href="/new">{COPY.home.newPlan}</ButtonLink>
        ) : null}
      </div>

      <GoalSheet
        target={goalId ? { kind: 'goal', goalId } : null}
        detail={detail}
        week={week}
        habitDays={habitDays}
        apis={apis}
        changes={changes}
        onSaved={load}
        onToggle={toggle}
        onClose={() => setGoalId(null)}
      />
      {switcherSheet}
      {toast}
    </main>
  );
}
