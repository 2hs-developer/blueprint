import {
  VIEW_LABELS,
  radius,
  shelveBoards,
  spacing,
  toAppError,
  touchTarget,
  type BoardSummary,
} from '@blueprint/client';
import type { Board } from '@blueprint/shared-types';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../src/account';
import { BoardMenu, type BoardMenuResult } from '../src/board-menu';
import { Collapsible, Pill, Skeleton } from '../src/board-ui';
import { useBoardsApi } from '../src/boards';
import { GuestTour } from '../src/guest';
import {
  AppButton,
  Brand,
  Card,
  ErrorBanner,
  IconButton,
  LoadingScreen,
  ProgressBar,
  Screen,
  SetupNeeded,
  T,
  layout,
  useToast,
} from '../src/ui';

/** `/` — guests see the example board (S-07G); signed-in users see home (S-01). */
export default function RootScreen() {
  const account = useAccount();
  const router = useRouter();
  const needsOnboarding =
    account.status === 'signed_in' && account.profileLoaded && !account.profile?.onboarded_at;

  useEffect(() => {
    if (needsOnboarding) router.replace('/onboarding/profile');
  }, [needsOnboarding, router]);

  if (account.status === 'unconfigured') return <SetupNeeded />;
  if (account.status === 'guest') return <GuestTour />;
  if (account.status === 'loading' || needsOnboarding) return <LoadingScreen />;
  if (!account.profileLoaded && !account.profileError) return <LoadingScreen />;

  return <Home />;
}

const DONE_MESSAGES: Record<BoardMenuResult['kind'], string> = {
  renamed: '이름을 바꿨어요',
  duplicated: '복제했어요',
  archived: '보관했어요',
  restored: '복원했어요',
  deleted: '삭제했어요',
};

/** S-01: my boards. The one main action is "＋ 새 계획". */
function Home() {
  const account = useAccount();
  const router = useRouter();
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

  // Also runs when coming back from a board or from "new plan".
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const shelf = useMemo(() => shelveBoards(boards ?? [], year), [boards, year]);

  useEffect(() => {
    // The chosen year can disappear (its last board was deleted).
    if (year !== null && !shelf.years.includes(year)) setYear(null);
  }, [year, shelf.years]);

  function done(result: BoardMenuResult) {
    setMenu(null);
    show(DONE_MESSAGES[result.kind]);
    void load();
  }

  const card = (item: BoardSummary) => (
    <BoardCard
      key={item.board.id}
      item={item}
      onOpen={() => router.push(`/b/${item.board.id}`)}
      onMenu={() => setMenu(item.board)}
    />
  );

  const newPlan = <AppButton label="＋ 새 계획" onPress={() => router.push('/new')} />;

  return (
    <>
      <Screen>
        <View style={layout.spread}>
          <Brand />
          <IconButton icon="⚙" label="설정" onPress={() => router.push('/settings')} />
        </View>
        {account.profileError ? (
          <ErrorBanner
            message={account.profileError.message}
            onRetry={() => void account.reloadProfile()}
          />
        ) : null}

        {boards === null ? (
          error ? (
            <Card>
              <T bold>⚠ 보드를 불러오지 못했어요</T>
              <T size="small" tone="muted">
                {error}
              </T>
              <AppButton label="다시 시도" variant="secondary" onPress={() => void load()} />
            </Card>
          ) : (
            <View accessibilityLabel="불러오는 중" style={layout.gapMd}>
              <Skeleton height={112} />
              <Skeleton height={112} />
              <Skeleton height={44} />
            </View>
          )
        ) : boards.length === 0 ? (
          <>
            <Card>
              <T bold>아직 계획이 없어요</T>
              <T tone="muted">한두 줄로 계획을 시작해 보세요</T>
            </Card>
            {newPlan}
          </>
        ) : (
          <>
            {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}
            {shelf.showYearFilter ? (
              <View accessibilityRole="radiogroup" accessibilityLabel="연도" style={layout.wrap}>
                <Pill label="전체" selected={year === null} onPress={() => setYear(null)} />
                {shelf.years.map((item) => (
                  <Pill
                    key={item}
                    label={String(item)}
                    selected={year === item}
                    onPress={() => setYear(item)}
                  />
                ))}
              </View>
            ) : null}
            {shelf.active.length > 0 ? (
              <View style={layout.gapMd}>{shelf.active.map(card)}</View>
            ) : (
              <T tone="muted">진행 중인 계획이 없어요.</T>
            )}
            {newPlan}
            {shelf.archived.length > 0 ? (
              <Collapsible title={`보관된 보드 (${shelf.archived.length})`}>
                <View style={layout.gapMd}>{shelf.archived.map(card)}</View>
              </Collapsible>
            ) : null}
          </>
        )}
      </Screen>
      <BoardMenu api={api} board={menu} onClose={() => setMenu(null)} onDone={done} />
      {toast}
    </>
  );
}

function BoardCard({
  item,
  onOpen,
  onMenu,
}: {
  item: BoardSummary;
  onOpen: () => void;
  onMenu: () => void;
}) {
  const { colors } = useAccount();
  const { board, achievement_pct } = item;
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      {board.theme_color ? (
        <View style={[styles.cardAccent, { backgroundColor: board.theme_color }]} />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${board.title}, 만다라트, ${board.year}, ${achievement_pct}%`}
        onPress={onOpen}
        style={({ pressed }) => [styles.cardBody, pressed ? styles.pressed : null]}
      >
        <T bold numberOfLines={2} style={styles.cardTitle}>
          {board.title}
        </T>
        <T size="small" tone="muted">
          {VIEW_LABELS.mandalart.name} · {board.year}
        </T>
        <T bold>{achievement_pct}%</T>
        <ProgressBar value={achievement_pct} label="전체 달성률" />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${board.title} 보드 관리`}
        onPress={onMenu}
        style={styles.cardMenu}
      >
        <Text style={[styles.cardMenuIcon, { color: colors.textMuted }]}>⋯</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, overflow: 'hidden' },
  cardAccent: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 4 },
  cardBody: { padding: spacing.lg, gap: spacing.sm },
  // Leaves room for the menu button in the corner.
  cardTitle: { paddingRight: touchTarget },
  cardMenu: {
    position: 'absolute',
    top: spacing.xs,
    right: spacing.xs,
    width: touchTarget,
    height: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardMenuIcon: { fontSize: 22, fontWeight: '800' },
  pressed: { opacity: 0.85 },
});
