import { START_COPY, fitsNineBoxes, radius, spacing, spacingFine } from '@blueprint/client';
import type { PlanFormat } from '@blueprint/shared-types';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useColors } from '../account';
import { Card, ColorDot, NineBoxes, Row, Sheet, Text, useLargeText } from '../start';

/** One area in any of the shapes. Before the start its value is a count, later a percent. */
export interface ShapeArea {
  key: string;
  title: string;
  value: string;
  /** Nothing done yet: the value is grey. */
  zero: boolean;
  color?: string | null;
  /** For a screen reader, with the name of the colour. */
  name: string;
  /** What the list shows under the area. `mark`: a blue word, `value`: how far. */
  items: readonly {
    key: string;
    title: string;
    /** For a screen reader, when it is more than the title. */
    name?: string;
    value?: string;
    zero?: boolean;
    mark?: string;
    color?: string | null;
  }[];
  /** Left out: the area cannot be opened. */
  onPress?: () => void;
}

/** An empty place that may be filled. */
export interface EmptyPlace {
  name: string;
  onPress(): void;
}

export interface PlanShapeProps {
  shape: PlanFormat;
  /** The eight places around the middle, in board order. */
  areas: readonly (ShapeArea | EmptyPlace | null)[];
  /** Areas for which the board has no place: they come below it. */
  more?: readonly ShapeArea[];
  whole: Omit<ShapeArea, 'key' | 'items'>;
  look: 'plan' | 'start';
}

const isArea = (place: ShapeArea | EmptyPlace | null): place is ShapeArea =>
  place !== null && 'key' in place;

/** The shape that is really drawn: large text leaves no room for the others. */
export function useShape({ shape, areas }: Pick<PlanShapeProps, 'shape' | 'areas'>): PlanFormat {
  const large = useLargeText();
  if (shape === 'mindmap') return large ? 'task_list' : shape;
  if (shape !== 'mandalart') return shape;
  const names = areas.filter(isArea).map((area) => area.title);
  return fitsNineBoxes(names, large) ? shape : 'task_list';
}

/** The whole plan as nine boxes, a list or a mind map: the same areas in each (D-48). */
export function PlanShape(props: PlanShapeProps) {
  const { areas, more = [], whole, look } = props;
  const shape = useShape(props);
  if (shape === 'task_list') return <ListShape {...props} />;
  return (
    <>
      {shape === 'mindmap' ? (
        <MapShape {...props} />
      ) : (
        <NineBoxes
          look={look}
          cells={areas.map((place) =>
            isArea(place) ? place : place ? { title: '+', ...place } : null,
          )}
          centre={whole}
        />
      )}
      {more.length > 0 ? (
        <Card top={spacing.sm}>
          {more.map((area, index) => (
            <Row
              key={area.key}
              size="snug"
              first={index === 0}
              value={area.value}
              color={area.color}
              name={area.name}
              onPress={area.onPress}
            >
              {area.title}
            </Row>
          ))}
        </Card>
      ) : null}
    </>
  );
}

function ListShape({ areas, more = [] }: PlanShapeProps) {
  const c = useColors();
  const all = [...areas.filter(isArea), ...more];
  return (
    <View style={styles.list}>
      {all.map((area) => (
        <Pressable
          key={area.key}
          accessibilityRole="button"
          accessibilityLabel={[
            area.name,
            ...area.items.map((item) => item.name ?? item.title),
          ].join(', ')}
          disabled={!area.onPress}
          onPress={area.onPress}
          style={({ pressed }) => [
            styles.area,
            { backgroundColor: pressed ? c.surfaceAlt : c.surface },
          ]}
        >
          <View style={styles.line}>
            <ColorDot color={area.color} />
            <Text style={styles.grow}>{area.title}</Text>
            <Text medium={!area.zero} tone={area.zero ? 'small' : 'accent'}>
              {area.value}
            </Text>
          </View>
          {area.items.map((item) => (
            <View key={item.key} style={styles.item}>
              <ColorDot color={item.color} />
              <Text tone="muted" style={styles.grow}>
                {item.title}
              </Text>
              {item.mark ? (
                <Text small tone="accent">
                  {item.mark}
                </Text>
              ) : item.value ? (
                <Text tone={item.zero ? 'muted' : 'accent'}>{item.value}</Text>
              ) : null}
            </View>
          ))}
        </Pressable>
      ))}
    </View>
  );
}

const HIGH = 64;
const ROWS = 4;
/** In a square of 100 by 100 that is stretched over the whole map. */
const rowMiddle = (row: number) => 11 + row * 26;

function MapShape({ areas, whole, look }: PlanShapeProps) {
  const c = useColors();
  const column = (from: number) => (
    <View style={[styles.column, { flex: 95 }]}>
      {Array.from({ length: ROWS }, (_, row) => {
        const place = areas[from + row] ?? null;
        if (!place) return <View key={row} style={styles.branch} />;
        const area = isArea(place) ? place : null;
        return (
          <Pressable
            key={row}
            accessibilityRole="button"
            accessibilityLabel={place.name}
            disabled={!place.onPress}
            onPress={place.onPress}
            style={({ pressed }) => [
              styles.branch,
              { backgroundColor: pressed ? c.surfaceAlt : c.surface },
            ]}
          >
            <ColorDot color={area?.color} />
            <Text center>{area ? area.title : '+'}</Text>
            {area ? (
              <Text center medium={!area.zero} tone={area.zero ? 'small' : 'accent'}>
                {area.value}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
  const curves = areas.flatMap((place, index) => {
    if (!place) return [];
    const x = index < ROWS ? 28 : 72;
    const y = rowMiddle(index % ROWS);
    const half = (x + 50) / 2;
    return [{ index, d: `M${x} ${y} C${half} ${y} ${half} 50 50 50` }];
  });
  return (
    <View style={styles.map}>
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
      >
        {curves.map(({ index, d }) => (
          <Path
            key={index}
            d={d}
            fill="none"
            stroke={c.bullet}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </Svg>
      {column(0)}
      <View style={[styles.column, { flex: 96, justifyContent: 'center' }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={whole.name}
          disabled={!whole.onPress}
          onPress={whole.onPress}
          style={({ pressed }) => [
            styles.middle,
            {
              minHeight: look === 'start' ? HIGH : HIGH * 2 + spacingFine.snug,
              backgroundColor: c.accentSoft,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text center>{whole.title}</Text>
          <Text center medium={!whole.zero} tone={whole.zero ? 'small' : 'accent'}>
            {whole.value}
          </Text>
        </Pressable>
      </View>
      {column(ROWS)}
    </View>
  );
}

const SHAPES = [
  { shape: 'mandalart', icon: 'plan', name: START_COPY.shape.mandalart },
  { shape: 'task_list', icon: 'list', name: START_COPY.shape.taskList },
  { shape: 'mindmap', icon: 'mindmap', name: START_COPY.shape.mindmap },
] as const;

export const shapeName = (shape: PlanFormat): string =>
  SHAPES.find((item) => item.shape === shape)?.name ?? START_COPY.shape.mandalart;

/** S-start-19. */
export function ShapeSheet({
  open,
  shape,
  onChoose,
  onClose,
}: {
  open: boolean;
  shape: PlanFormat;
  onChoose(shape: PlanFormat): void;
  onClose(): void;
}) {
  const large = useLargeText();
  return (
    <Sheet open={open} onClose={onClose} title={START_COPY.shape.title}>
      {SHAPES.filter((item) => !large || item.shape !== 'mindmap').map((item, index) => (
        <Row
          key={item.shape}
          inSheet
          first={index === 0}
          size="snug"
          icon={item.icon}
          chosen={item.shape === shape}
          onPress={() => {
            onChoose(item.shape);
            onClose();
          }}
        >
          {item.name}
        </Row>
      ))}
      <Text small top={spacingFine.snug}>
        {START_COPY.shape.note}
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  list: { gap: spacing.sm },
  area: { padding: spacing.md, borderRadius: radius.md },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacingFine.snug },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacingFine.snug,
    paddingVertical: spacingFine.xs,
  },
  map: { flexDirection: 'row', gap: 28 },
  column: { gap: spacingFine.snug },
  branch: {
    minHeight: HIGH,
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
    borderRadius: 22,
  },
  middle: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.sm,
    borderRadius: 28,
  },
});
