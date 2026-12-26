import { START_COPY, type StartIconName } from '@blueprint/client';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { CheckSquare, TickCircle, WeekMarks, type WeekMark } from './controls';
import { classes } from './hooks';
import { Icon } from './icon';
import { Lines, Text, space, type Spaced } from './text';

export function Card({ top, children }: Spaced & { children: ReactNode }) {
  return (
    <div className="st-card" style={space(top)}>
      {children}
    </div>
  );
}

type RowButton = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'className' | 'style' | 'children' | 'value'
>;

/**
 * A line of a card or a sheet; all of it is pressed. By default it opens
 * something (arrow). `checked`: a checkbox. `chosen`: one of a few, with a tick.
 */
export function Row({
  children,
  small,
  size = 'normal',
  before,
  icon,
  value,
  checked,
  chosen,
  ...rest
}: RowButton & {
  children: ReactNode;
  small?: ReactNode;
  /** normal 64, snug 56, tight 52 with the small text beside the name. */
  size?: 'normal' | 'snug' | 'tight';
  /** Right before the name, in its line. */
  before?: ReactNode;
  icon?: StartIconName;
  /** Blue words before the arrow. */
  value?: ReactNode;
  checked?: boolean;
  chosen?: boolean;
}) {
  return (
    <button
      type="button"
      {...rest}
      className={`st-row is-${size}`}
      role={checked === undefined ? undefined : 'checkbox'}
      aria-checked={checked}
      aria-pressed={chosen}
    >
      {icon ? (
        <span className="st-row-icon">
          <Icon name={icon} />
        </span>
      ) : null}
      <span className="st-name">
        {before}
        {children}
        {small ? <small>{small}</small> : null}
      </span>
      {value ? <span className="st-row-value">{value}</span> : null}
      {checked !== undefined ? (
        <CheckSquare checked={checked} />
      ) : chosen !== undefined ? (
        chosen ? (
          <Icon name="chosen" />
        ) : null
      ) : (
        <Icon name="next" />
      )}
    </button>
  );
}

export function AddRow({
  children,
  low,
  ...rest
}: RowButton & {
  children: ReactNode;
  /** 48 instead of 56. */
  low?: boolean;
}) {
  return (
    <button type="button" {...rest} className={classes('st-add', low && 'is-low')}>
      <Icon name="plus" />
      {children}
    </button>
  );
}

/** What the person wrote, shown in full. */
export function WrittenBox({ children, top = 20 }: { children: ReactNode } & Spaced) {
  return (
    <div className="st-written" style={space(top)}>
      {children}
    </div>
  );
}

/** What the plan is for, in one sentence that can be changed. */
export function WishLine({
  children,
  pencil = true,
  name,
  ...rest
}: RowButton & { children: ReactNode; pencil?: boolean; name?: string }) {
  return (
    <button type="button" {...rest} className="st-wish" aria-label={name}>
      <span>{children}</span>
      {pencil ? <Icon name="pencil" /> : null}
    </button>
  );
}

/** A quiet question with what to do about it in blue; all of it is pressed. */
export function AskLine({
  children,
  action,
  ...rest
}: RowButton & { children: ReactNode; action: string }) {
  return (
    <button type="button" {...rest} className="st-ask">
      <span>{children}</span> <span>{action}</span>
    </button>
  );
}

/** `name` left out: the percent is written beside it, so the bar is not read. */
export function ProgressBar({ value, name, top }: Spaced & { value: number; name?: string }) {
  const percent = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className="st-progress"
      style={space(top)}
      {...(name
        ? {
            role: 'progressbar',
            'aria-label': name,
            'aria-valuemin': 0,
            'aria-valuemax': 100,
            'aria-valuenow': percent,
          }
        : { 'aria-hidden': true })}
    >
      <span style={{ width: `${percent}%` }} />
    </div>
  );
}

/** One thing being done: `percent`, or `done` with the words for that. */
export function ProgressItem({
  area,
  title,
  times,
  percent,
  done,
}: {
  area: string;
  title: string;
  times?: string | null;
  percent?: number;
  done?: string;
}) {
  return (
    <div className="st-progress-item">
      <Text small>{area}</Text>
      <div className="st-progress-line">
        <span>{title}</span>
        <span>
          {times ? <small>{times}</small> : null}
          <b className={classes(percent === 0 && 'is-zero')}>
            {done ?? START_COPY.common.percent(percent ?? 0)}
          </b>
        </span>
      </div>
      {percent === undefined ? null : <ProgressBar value={percent} top={10} />}
    </div>
  );
}

export interface NineCell {
  title: string;
  /** Above the name. */
  before?: ReactNode;
  /** Under the name: how many items, or how far. */
  value?: string;
  /** Nothing done yet: the value is grey. */
  zero?: boolean;
  /** What a screen reader says for the box. */
  name?: string;
  onPress?: () => void;
}

/**
 * Eight areas around the whole. A missing cell stays an empty box. When large
 * text leaves no room (`fitsNineBoxes`), show a list instead.
 */
export function NineBoxes({
  cells,
  centre,
  look = 'plan',
}: {
  cells: readonly (NineCell | null)[];
  centre?: NineCell | null;
  /** plan: 88px boxes. start: 72px. making: 72px, empty ones wait. example: small, for reading. */
  look?: 'plan' | 'start' | 'making' | 'example';
}) {
  const boxes = Array.from({ length: 8 }, (_, index) => cells[index] ?? null);
  const box = (cell: NineCell | null | undefined, key: string, middle = false) => {
    const content = cell ? (
      <>
        {cell.before}
        <span>{cell.title}</span>
        {cell.value ? <b className={classes(cell.zero && 'is-zero')}>{cell.value}</b> : null}
      </>
    ) : null;
    const className = classes('st-box', middle && 'is-centre', !cell && 'is-empty');
    return cell?.onPress ? (
      <button
        key={key}
        type="button"
        className={className}
        aria-label={cell.name}
        onClick={cell.onPress}
      >
        {content}
      </button>
    ) : (
      <div key={key} className={className}>
        {content}
      </div>
    );
  };
  return (
    <div className={`st-nine is-${look}`}>
      {boxes.slice(0, 4).map((cell, index) => box(cell, `${index}`))}
      {box(centre, 'centre', true)}
      {boxes.slice(4).map((cell, index) => box(cell, `${index + 4}`))}
    </div>
  );
}

/** Someone's finished plan, small. Nothing in it can be pressed. */
export function ExampleBox({
  tag,
  title,
  areas,
  centre,
  listTitle,
  items,
  top,
}: Spaced & {
  tag: string;
  title: string;
  areas: readonly string[];
  centre: string;
  listTitle: string;
  items: readonly string[];
}) {
  return (
    <div className="st-example" style={space(top)}>
      <p>
        <span className="st-tag">{tag}</span>
        {title}
      </p>
      <NineBoxes
        look="example"
        cells={areas.map((area) => ({ title: area }))}
        centre={{ title: centre }}
      />
      <Text small>{listTitle}</Text>
      <ul>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

/** One thing to do today: the circle, its name and rule, and its week. */
export function TodayItem({
  title,
  small,
  done,
  onToggle,
  onOpen,
  week,
}: {
  title: string;
  /** The rule, and a line more when there is one. */
  small: readonly string[];
  done: boolean;
  onToggle(): void;
  onOpen(): void;
  /** Left out for something done once. */
  week?: { marks: readonly WeekMark[]; name: string };
}) {
  return (
    <div className="st-today-item">
      <TickCircle item={title} done={done} onToggle={onToggle} />
      <div>
        <button type="button" className="st-today-open" onClick={onOpen}>
          <span>
            {title}
            <small>
              <Lines lines={small} />
            </small>
          </span>
          <Icon name="next" />
        </button>
        {week ? <WeekMarks {...week} /> : null}
      </div>
    </div>
  );
}

/**
 * The one line under the date. `reserve` is the longest line that may come next:
 * its height is kept, so the cards below do not move.
 */
export function TalkLine({ children, reserve }: { children?: ReactNode; reserve?: string }) {
  return (
    <div className="st-talk">
      <span role="status">{children}</span>
      {reserve ? <span aria-hidden="true">{reserve}</span> : null}
    </div>
  );
}

/** The picture over a screen that tells one thing. */
export function RoundPicture({ icon }: { icon: 'mail' | 'finished' }) {
  return (
    <div className="st-picture">
      <Icon name={icon} />
    </div>
  );
}
