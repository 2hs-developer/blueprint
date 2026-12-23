import {
  DRAFT_FALLBACK_MESSAGES,
  VIEW_LABELS,
  openBoard,
  toAppError,
  type BoardDetail,
  type BoardSquare,
} from '@blueprint/client';
import { findMandalartCell } from '@blueprint/core';
import type { GoalLevel } from '@blueprint/shared-types';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { BoardMenu, type BoardMenuResult } from '../../src/board-menu';
import { FormatSheet, Pill, Skeleton } from '../../src/board-ui';
import { registry, useBoardsApi } from '../../src/boards';
import { GoalSheet } from '../../src/goal-sheet';
import { useRequireUser } from '../../src/guard';
import {
  AppButton,
  Badge,
  Card,
  ErrorBanner,
  Header,
  IconButton,
  InfoBanner,
  LoadingScreen,
  ProgressBar,
  Screen,
  T,
  layout,
  useToast,
} from '../../src/ui';

/** Address of a square; survives a reload, unlike the square object. */
interface SquareAddress {
  level: GoalLevel;
  position_index: number;
  parent_position: number | null;
}

type Load =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'error'; message: string }
  | { state: 'ready'; detail: BoardDetail };

/** S-03: one board through its active view, plus the goal sheet (S-04). */
export default function BoardScreen() {
  const ready = useRequireUser();
  const router = useRouter();
  const api = useBoardsApi();
  const params = useLocalSearchParams<{ boardId: string; goal?: string; notice?: string }>();
  const draftNotice =
    params.notice && params.notice in DRAFT_FALLBACK_MESSAGES
      ? DRAFT_FALLBACK_MESSAGES[params.notice as keyof typeof DRAFT_FALLBACK_MESSAGES]
      : null;
  const boardId = params.boardId;
  const { toast, show } = useToast();

  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [selected, setSelected] = useState<SquareAddress | null>(null);
  const [menu, setMenu] = useState(false);
  const [formats, setFormats] = useState(false);
  const openedGoal = useRef<string | null>(null);

  const reload = useCallback(async () => {
    if (!api || !boardId) return;
    setRefreshError(null);
    try {
      const detail = await api.getBoard(boardId);
      setLoad(detail ? { state: 'ready', detail } : { state: 'missing' });
    } catch (cause) {
      const message = toAppError(cause).message;
      // Keep showing the board when only a refresh failed.
      setLoad((current) => (current.state === 'ready' ? current : { state: 'error', message }));
      setRefreshError(message);
    }
  }, [api, boardId]);

  useEffect(() => {
    if (ready) void reload();
  }, [ready, reload]);

  const detail = load.state === 'ready' ? load.detail : null;
  const open = useMemo(() => (detail ? openBoard(detail, registry) : null), [detail]);
  const projection = open?.projection ?? null;

  // Deep link `?goal=<goalNodeId>`: open that goal's sheet once the board is in.
  const goalParam = typeof params.goal === 'string' ? params.goal : null;
  useEffect(() => {
    if (!projection || !goalParam || openedGoal.current === goalParam) return;
    openedGoal.current = goalParam;
    const square = projection.cells.find((cell) => cell.goal?.id === goalParam);
    if (!square) return;
    if (square.level !== 'core') {
      setFocus(square.level === 'sub' ? square.position_index : square.parent_position);
    }
    setSelected(addressOf(square));
  }, [projection, goalParam]);

  // A focused area can lose its sub goal (deleted): go back to the whole board.
  useEffect(() => {
    if (focus === null || !projection) return;
    const area = projection.areas.find((item) => item.position_index === focus);
    if (!area?.sub.goal) setFocus(null);
  }, [focus, projection]);

  if (!ready) return <LoadingScreen />;

  function home() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  const square =
    projection && selected
      ? (findMandalartCell(
          projection,
          selected.level,
          selected.position_index,
          selected.parent_position,
        ) ?? null)
      : null;

  function menuDone(result: BoardMenuResult) {
    setMenu(false);
    if (result.kind === 'deleted') {
      router.replace('/');
      return;
    }
    show(
      {
        renamed: '이름을 바꿨어요',
        duplicated: '복제했어요. 홈에서 볼 수 있어요',
        archived: '보관했어요',
        restored: '복원했어요',
      }[result.kind],
    );
    void reload();
  }

  if (load.state !== 'ready' || !detail) {
    return (
      <Screen>
        <Header title="" onBack={home} />
        {load.state === 'missing' ? (
          <Card>
            <T bold>보드를 찾을 수 없어요</T>
            <T size="small" tone="muted">
              이미 지워졌거나 주소가 달라졌을 수 있어요.
            </T>
            <AppButton label="홈으로" onPress={() => router.replace('/')} />
          </Card>
        ) : load.state === 'error' ? (
          <Card>
            <T bold>⚠ 보드를 불러오지 못했어요</T>
            <T size="small" tone="muted">
              {load.message}
            </T>
            <AppButton
              label="다시 시도"
              variant="secondary"
              onPress={() => {
                setLoad({ state: 'loading' });
                void reload();
              }}
            />
          </Card>
        ) : (
          <View accessibilityLabel="불러오는 중" style={layout.gapMd}>
            <Skeleton height={44} />
            <Skeleton height={320} />
          </View>
        )}
      </Screen>
    );
  }

  const { board } = detail;
  const ViewComponent = open?.renderer.component;
  const currentView = open?.renderer.viewType ?? 'mandalart';

  return (
    <>
      <Screen>
        <Header
          title={board.title}
          onBack={home}
          right={<IconButton icon="⋯" label="보드 관리" onPress={() => setMenu(true)} />}
        />

        <View style={layout.gapSm}>
          <View style={layout.spread}>
            <T size="small" tone="muted">
              {board.year} · 전체 달성률 {projection?.achievement_pct ?? 0}%
            </T>
            {board.is_archived ? <Badge label="보관됨" /> : null}
          </View>
          <ProgressBar value={projection?.achievement_pct ?? 0} label="전체 달성률" />
        </View>

        {refreshError ? <ErrorBanner message={refreshError} onRetry={() => void reload()} /> : null}
        {draftNotice ? <InfoBanner message={draftNotice} /> : null}

        <View style={layout.centerItems}>
          <Pill
            role="button"
            label={`${VIEW_LABELS[currentView].name} ▾`}
            accessibilityLabel={`보기: ${VIEW_LABELS[currentView].name}, 바꾸기`}
            onPress={() => setFormats(true)}
          />
        </View>

        {ViewComponent && projection ? (
          <ViewComponent
            projection={projection}
            focus={focus}
            onFocus={setFocus}
            onSquare={(item) => setSelected(addressOf(item))}
          />
        ) : (
          <InfoBanner message="이 보기는 아직 준비 중이에요. 목표 데이터는 그대로 있어요." />
        )}
      </Screen>

      {projection ? (
        <GoalSheet
          api={api}
          detail={detail}
          projection={projection}
          square={square}
          onClose={() => setSelected(null)}
          onChanged={reload}
          onDone={(message) => {
            setSelected(null);
            show(message);
            void reload();
          }}
        />
      ) : null}
      <BoardMenu
        api={api}
        board={menu ? board : null}
        onClose={() => setMenu(false)}
        onDone={menuDone}
        onSettings={() => {
          setMenu(false);
          router.push('/settings');
        }}
      />
      <FormatSheet
        open={formats}
        onClose={() => setFormats(false)}
        title="보기 바꾸기"
        note="보기를 바꿔도 목표 데이터는 그대로예요"
        catalog={registry.catalog()}
        current={currentView}
        onSelect={() => setFormats(false)}
      />
      {toast}
    </>
  );
}

function addressOf(square: BoardSquare): SquareAddress {
  return {
    level: square.level,
    position_index: square.position_index,
    parent_position: square.parent_position,
  };
}
