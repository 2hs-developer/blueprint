import {
  radius,
  spacing,
  type BoardArea,
  type BoardProjection,
  type BoardSquare,
} from '@blueprint/client';
import { focusBlock } from '@blueprint/core';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from './account';
import { miniGrid, squareLabel, squareStatusText } from './lib/board-logic';
import { AppButton, ProgressBar, T, layout } from './ui';

export interface MandalartViewProps {
  projection: BoardProjection;
  /** Slot of the area being edited; null shows the whole board. */
  focus: number | null;
  onFocus: (position: number | null) => void;
  /** A square was tapped: edit its goal, or add one there. */
  onSquare: (square: BoardSquare) => void;
  readOnly?: boolean;
}

/** Mandalart (View #1): the 3×3 of areas, and one area's 3×3 when focused. */
export function MandalartView({
  projection,
  focus,
  onFocus,
  onSquare,
  readOnly,
}: MandalartViewProps) {
  const area =
    focus === null
      ? null
      : (projection.areas.find((item) => item.position_index === focus) ?? null);
  if (area) {
    return (
      <FocusView
        projection={projection}
        area={area}
        onBack={() => onFocus(null)}
        onSquare={onSquare}
        readOnly={readOnly}
      />
    );
  }
  return (
    <View style={layout.gapMd}>
      <View style={styles.grid}>
        {Array.from({ length: 9 }, (_, index) => {
          if (index === 4) {
            return <CoreTile key="core" square={projection.core} onPress={onSquare} />;
          }
          const item = projection.areas.find((candidate) => candidate.position_index === index);
          if (!item) return <View key={index} style={styles.tile} />;
          return (
            <AreaTile
              key={index}
              area={item}
              readOnly={readOnly}
              // An area without a sub goal has nothing to zoom into yet.
              onPress={() => (item.sub.goal ? onFocus(index) : onSquare(item.sub))}
            />
          );
        })}
      </View>
      <T size="caption" center>
        영역을 탭하면 그 영역을 크게 편집해요
      </T>
    </View>
  );
}

function ColorBar({ color }: { color: string | null | undefined }) {
  if (!color) return null;
  return <View style={[styles.colorBar, { backgroundColor: color }]} />;
}

function CoreTile({
  square,
  onPress,
}: {
  square: BoardSquare;
  onPress: (square: BoardSquare) => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={squareLabel(square)}
      onPress={() => onPress(square)}
      style={[styles.tile, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}
    >
      <ColorBar color={square.goal?.color} />
      <Text numberOfLines={3} style={[styles.tileTitle, { color: c.text }]}>
        {square.goal?.title ?? '핵심 목표'}
      </Text>
      <Text style={[styles.tilePct, { color: c.text }]}>{square.progress_pct}%</Text>
    </Pressable>
  );
}

function AreaTile({
  area,
  onPress,
  readOnly,
}: {
  area: BoardArea;
  onPress: () => void;
  readOnly?: boolean;
}) {
  const c = useColors();
  const goal = area.sub.goal;
  const empty = !goal;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={squareLabel(area.sub)}
      accessibilityState={{ disabled: empty && !!readOnly }}
      disabled={empty && readOnly}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: c.surface, borderColor: c.border },
        empty ? styles.dashed : null,
        pressed ? styles.pressed : null,
      ]}
    >
      <ColorBar color={goal?.color} />
      {goal ? (
        <>
          <Text numberOfLines={2} style={[styles.tileTitle, { color: c.text }]}>
            {goal.title}
          </Text>
          <Text style={[styles.tilePct, { color: c.textMuted }]}>
            {area.sub.status === 'done' ? '✓ ' : ''}
            {area.achievement_pct}%
          </Text>
          <View style={styles.dots}>
            {miniGrid(area).map((dot, index) => (
              <View
                key={index}
                style={[
                  styles.dot,
                  dot === 'done'
                    ? { backgroundColor: c.accent, borderColor: c.accent }
                    : dot === 'filled'
                      ? { backgroundColor: c.textMuted, borderColor: c.textMuted }
                      : { backgroundColor: 'transparent', borderColor: c.border },
                ]}
              />
            ))}
          </View>
        </>
      ) : (
        <Text style={[styles.placeholder, { color: c.textMuted }]}>
          {readOnly ? '빈 영역' : '＋ 목표 추가'}
        </Text>
      )}
    </Pressable>
  );
}

function FocusView({
  projection,
  area,
  onBack,
  onSquare,
  readOnly,
}: {
  projection: BoardProjection;
  area: BoardArea;
  onBack: () => void;
  onSquare: (square: BoardSquare) => void;
  readOnly?: boolean;
}) {
  const squares = focusBlock(projection, area.position_index);
  return (
    <View style={layout.gapMd}>
      <View style={layout.gapSm}>
        <View style={layout.spread}>
          <T bold numberOfLines={1} style={layout.grow} accessibilityRole="header">
            {area.sub.goal?.title ?? '영역'}
          </T>
          <T size="small" tone="muted">
            영역 달성률 {area.achievement_pct}%
          </T>
        </View>
        <ProgressBar value={area.achievement_pct} label="영역 달성률" />
      </View>
      <View style={styles.grid}>
        {squares.map((square, index) =>
          square ? (
            <Square
              key={index}
              square={square}
              centre={index === 4}
              readOnly={readOnly}
              onPress={() => onSquare(square)}
            />
          ) : (
            <View key={index} style={styles.tile} />
          ),
        )}
      </View>
      <AppButton label="← 전체 보기" variant="secondary" onPress={onBack} />
    </View>
  );
}

function Square({
  square,
  centre,
  onPress,
  readOnly,
}: {
  square: BoardSquare;
  centre: boolean;
  onPress: () => void;
  readOnly?: boolean;
}) {
  const c = useColors();
  const goal = square.goal;
  const done = !!goal && square.status === 'done';
  const active = !!goal && square.status === 'in_progress';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={squareLabel(square)}
      accessibilityState={{ disabled: !goal && !!readOnly }}
      disabled={!goal && readOnly}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: done ? c.accentSoft : centre ? c.surfaceAlt : c.surface,
          borderColor: done || active ? c.accent : c.border,
        },
        goal ? null : styles.dashed,
        pressed ? styles.pressed : null,
      ]}
    >
      <ColorBar color={goal?.color} />
      {goal ? (
        <>
          <Text numberOfLines={3} style={[styles.tileTitle, { color: c.text }]}>
            {goal.title}
          </Text>
          <Text style={[styles.tilePct, { color: done || active ? c.accent : c.textMuted }]}>
            {squareStatusText(square)}
          </Text>
        </>
      ) : (
        <Text style={[styles.placeholder, { color: c.textMuted }]}>
          {readOnly ? '빈 칸' : '＋ 목표 추가'}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tile: {
    // Three per row with two 6px gaps.
    width: '31.9%',
    aspectRatio: 1,
    padding: 6,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    overflow: 'hidden',
  },
  dashed: { borderStyle: 'dashed' },
  pressed: { opacity: 0.8 },
  colorBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  tileTitle: { fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'center' },
  tilePct: { fontSize: 11, fontWeight: '700' },
  placeholder: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  dots: { width: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 2, marginTop: spacing.xs },
  dot: { width: 6, height: 6, borderRadius: 2, borderWidth: 1 },
});
