import { COPY, spacing } from '@blueprint/client';
import { View } from 'react-native';
import { useColors } from './account';
import { ColorDot, NineSquares, Tile } from './board-parts';
import type { ViewProps } from './boards';
import { PlusIcon } from './icons';
import { T } from './ui';

/** 9칸 표: the core goal in the middle, one square per area around it. */
export function MandalartView({ board, onFocus, onGoal, onEmpty }: ViewProps) {
  const c = useColors();
  const core = board.core.goal;
  return (
    <View style={{ flexGrow: 1, justifyContent: 'center' }}>
      <NineSquares
        square={(index) => {
          if (index === 4) {
            return (
              <Tile
                core
                label={COPY.board.openCore(board.achievement_pct)}
                onPress={() => (core ? onGoal(core) : onEmpty(board.core))}
              >
                <T size="title">{board.achievement_pct}%</T>
              </Tile>
            );
          }
          const area = board.areas.find((item) => item.position_index === index);
          if (!area) return <Tile />;
          const { goal } = area.sub;
          return goal ? (
            <Tile
              label={COPY.board.openArea(goal.title, area.achievement_pct)}
              onPress={() => onFocus(index)}
            >
              {goal.color ? (
                <View style={{ marginBottom: spacing.sm }}>
                  <ColorDot color={goal.color} />
                </View>
              ) : null}
              <T center>{goal.title}</T>
              <T size="caption" tone="muted">
                {area.achievement_pct}%
              </T>
            </Tile>
          ) : (
            <Tile
              label={COPY.board.emptyArea(board.areas.indexOf(area) + 1)}
              onPress={() => onEmpty(area.sub)}
            >
              <PlusIcon color={c.textMuted} />
            </Tile>
          );
        }}
      />
    </View>
  );
}
