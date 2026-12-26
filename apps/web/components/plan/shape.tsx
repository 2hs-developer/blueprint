'use client';

import { START_COPY, fitsNineBoxes } from '@blueprint/client';
import type { PlanFormat } from '@blueprint/shared-types';
import { ColorMark, NineBoxes, Row, Sheet, Text, useLargeText } from '../start';
import './plan.css';

/** One area as every shape draws it: before the start with counts, after it with percents. */
export interface ShapeArea {
  id: string;
  title: string;
  /** What the person gave it; `name` says it as well. */
  color?: string | null;
  /** "8개" or "12%". */
  value: string;
  zero: boolean;
  /** What a screen reader says for it. */
  name: string;
  items: {
    id: string;
    title: string;
    color?: string | null;
    side?: string | null;
    zero?: boolean;
  }[];
  onOpen(): void;
}

export interface ShapeProps {
  /** The eight places around the centre; null for a free one. */
  areas: readonly (ShapeArea | null)[];
  /** Areas that stand below them. */
  more?: readonly ShapeArea[];
  centre: { value: string; zero: boolean };
  look: 'plan' | 'start';
}

const SHAPE_NAMES: Record<PlanFormat, string> = {
  mandalart: START_COPY.shape.mandalart,
  task_list: START_COPY.shape.taskList,
  mindmap: START_COPY.shape.mindmap,
};
const SHAPES = [
  ['mandalart', 'plan'],
  ['task_list', 'list'],
  ['mindmap', 'mindmap'],
] as const;

/** The shape that can be drawn: large text has no room for a map or for long words in boxes. */
export function useShape(wanted: PlanFormat, areaNames: readonly string[]) {
  const large = useLargeText();
  const shape: PlanFormat =
    large && (wanted === 'mindmap' || (wanted === 'mandalart' && !fitsNineBoxes(areaNames, true)))
      ? 'task_list'
      : wanted;
  return { shape, name: SHAPE_NAMES[shape] };
}

const Value = ({ value, zero }: { value: string; zero: boolean }) => (
  <b className={zero ? 'is-zero' : undefined}>{value}</b>
);

function PlanList({ areas }: { areas: readonly ShapeArea[] }) {
  return areas.map((area) => (
    <button
      key={area.id}
      type="button"
      className="st-area"
      aria-haspopup="dialog"
      onClick={area.onOpen}
    >
      <span className="st-area-head">
        <span>
          <ColorMark color={area.color} />
          {area.title}
        </span>
        <Value {...area} />
      </span>
      <ul>
        {area.items.map((item) => (
          <li key={item.id}>
            <span>
              <ColorMark color={item.color} />
              {item.title}
            </span>
            {item.side ? (
              <span className={item.zero ? undefined : 'is-moving'}>{item.side}</span>
            ) : null}
          </li>
        ))}
      </ul>
    </button>
  ));
}

/** Four at each side of the centre, each with its line to it. */
function MindMap({ areas, centre }: Pick<ShapeProps, 'areas' | 'centre'>) {
  const nodes = areas.flatMap((area, index) =>
    area ? [{ area, left: index < 4, row: (index % 4) + 1 }] : [],
  );
  // A plan with a few areas has fewer rows; the centre stays in their middle.
  const rows = Math.max(1, ...nodes.map(({ row }) => row));
  return (
    <div className="st-map">
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        fill="none"
        stroke="var(--bp-bullet)"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        {nodes.map(({ area, left, row }) => {
          const x = left ? 28 : 72;
          // Rows of 64px with 12px between them.
          const y = ((32 + (row - 1) * 76) / (rows * 76 - 12)) * 100;
          const middle = (x + 50) / 2;
          return (
            <path
              key={area.id}
              d={`M${x} ${y}C${middle} ${y} ${middle} 50 50 50`}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
      <div className="is-centre" style={{ gridRow: `1 / span ${rows}` }}>
        <span>{START_COPY.three.whole}</span>
        <Value {...centre} />
      </div>
      {nodes.map(({ area, left, row }) => (
        <button
          key={area.id}
          type="button"
          className="st-map-node"
          style={{ gridColumn: left ? 1 : 3, gridRow: row }}
          aria-label={area.name}
          aria-haspopup="dialog"
          onClick={area.onOpen}
        >
          <ColorMark silent color={area.color} />
          <span>{area.title}</span>
          <Value {...area} />
        </button>
      ))}
    </div>
  );
}

/** The whole plan in one of the three shapes; an area opens in all of them. */
export function PlanShape({
  shape,
  areas,
  more = [],
  centre,
  look,
}: ShapeProps & { shape: PlanFormat }) {
  if (shape === 'task_list') {
    return <PlanList areas={[...areas.filter((area) => area !== null), ...more]} />;
  }
  return (
    <>
      {shape === 'mindmap' ? (
        <MindMap areas={areas} centre={centre} />
      ) : (
        <NineBoxes
          look={look}
          cells={areas.map(
            (area) =>
              area && {
                title: area.title,
                before: <ColorMark silent color={area.color} />,
                value: area.value,
                zero: area.zero,
                name: area.name,
                onPress: area.onOpen,
              },
          )}
          centre={{ title: START_COPY.three.whole, ...centre }}
        />
      )}
      {more.map((area) => (
        <div key={area.id} className="st-more">
          <Row
            size="snug"
            before={<ColorMark silent color={area.color} />}
            value={<Value {...area} />}
            aria-label={area.name}
            onClick={area.onOpen}
          >
            {area.title}
          </Row>
        </div>
      ))}
    </>
  );
}

/** S-start-19. Pressing a shape changes it and closes the sheet. */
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
      {SHAPES.filter(([key]) => !large || key !== 'mindmap').map(([key, icon]) => (
        <Row
          key={key}
          size="snug"
          icon={icon}
          chosen={shape === key}
          onClick={() => {
            onClose();
            if (key !== shape) onChoose(key);
          }}
        >
          {SHAPE_NAMES[key]}
        </Row>
      ))}
      <Text small top={12}>
        {START_COPY.shape.note}
      </Text>
    </Sheet>
  );
}
