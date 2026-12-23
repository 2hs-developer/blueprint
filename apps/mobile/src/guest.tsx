import { EXAMPLE_BOARD, exampleProjection, radius, spacing } from '@blueprint/client';
import { MANDALART_TOTAL_CELLS } from '@blueprint/shared-types';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from './account';
import {
  AppButton,
  Badge,
  Brand,
  Card,
  List,
  ListRow,
  ProgressBar,
  Screen,
  Sheet,
  T,
  layout,
} from './ui';

/**
 * S-07G: read-only tour of the example board. Nothing is saved on the device;
 * anything that needs an account opens the login gate.
 */
export function GuestTour() {
  const c = useColors();
  const router = useRouter();
  const projection = useMemo(() => exampleProjection(), []);
  const [gate, setGate] = useState(false);
  const [openArea, setOpenArea] = useState<number | null>(null);
  const area = projection.areas.find((item) => item.position_index === openArea) ?? null;

  function go(path: '/login' | '/signup') {
    setGate(false);
    router.push(path);
  }

  return (
    <Screen>
      <View style={layout.spread}>
        <Brand />
        <Badge label="둘러보기 중" />
      </View>

      <Card>
        <View style={layout.spread}>
          <T bold style={layout.grow}>
            예시 보드 · {EXAMPLE_BOARD.title}
          </T>
          <Badge label="예시" />
        </View>
        <T size="small" tone="muted">
          {EXAMPLE_BOARD.format} · {EXAMPLE_BOARD.year} · {MANDALART_TOTAL_CELLS}칸
        </T>
        <View style={layout.row}>
          <T bold>{projection.achievement_pct}%</T>
          <View style={layout.grow}>
            <ProgressBar value={projection.achievement_pct} label="전체 달성률" />
          </View>
        </View>
      </Card>

      <View style={styles.grid}>
        {Array.from({ length: 9 }, (_, index) => {
          if (index === 4) {
            return (
              <View
                key="core"
                style={[styles.cell, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}
              >
                <Text style={[styles.cellTitle, { color: c.text }]}>
                  {projection.core.goal?.title}
                </Text>
                <Text style={[styles.cellPct, { color: c.textMuted }]}>
                  {projection.core.progress_pct}%
                </Text>
              </View>
            );
          }
          const item = projection.areas.find((candidate) => candidate.position_index === index);
          const selected = openArea === index;
          return (
            <Pressable
              key={index}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={`${item?.sub.goal?.title} ${item?.sub.progress_pct}%`}
              onPress={() => setOpenArea(selected ? null : index)}
              style={[
                styles.cell,
                {
                  backgroundColor: selected ? c.accentSoft : c.surface,
                  borderColor: selected ? c.accent : c.border,
                },
              ]}
            >
              <Text style={[styles.cellTitle, { color: c.text }]}>{item?.sub.goal?.title}</Text>
              <Text style={[styles.cellPct, { color: c.textMuted }]}>
                {item?.sub.progress_pct}%
              </Text>
            </Pressable>
          );
        })}
      </View>

      {area ? (
        <List>
          {area.actions.map((cell, index) =>
            cell.goal ? (
              <ListRow key={cell.goal.id} first={index === 0}>
                <T style={layout.grow}>{cell.goal.title}</T>
                <T size="small" tone="muted">
                  {cell.status === 'done' ? '✓ 완료' : `${cell.progress_pct}%`}
                </T>
              </ListRow>
            ) : null,
          )}
        </List>
      ) : (
        <T size="caption" center>
          영역을 누르면 실행 목표를 볼 수 있어요.
        </T>
      )}

      <View style={layout.bottom}>
        <AppButton label="＋ 새 계획" onPress={() => setGate(true)} />
        <AppButton label="로그인" variant="ghost" onPress={() => router.push('/login')} />
      </View>

      <Sheet open={gate} onClose={() => setGate(false)} title="저장하려면 로그인이 필요해요">
        <T tone="muted">
          내 계획은 계정에 저장돼요. 이메일로 로그인해요. 둘러보기는 로그인 없이 계속 볼 수 있고,
          둘러보는 동안에는 아무것도 저장되지 않아요.
        </T>
        <View style={layout.gapMd}>
          <AppButton label="로그인하고 계속하기" onPress={() => go('/login')} />
          <AppButton label="회원가입" variant="secondary" onPress={() => go('/signup')} />
          <AppButton
            label="계속 둘러보기 (저장 안 됨)"
            variant="ghost"
            onPress={() => setGate(false)}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: {
    // Three per row with two 6px gaps.
    width: '31.9%',
    aspectRatio: 1,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  cellTitle: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  cellPct: { fontSize: 11, fontWeight: '600' },
});
