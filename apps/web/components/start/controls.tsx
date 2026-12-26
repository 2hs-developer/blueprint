'use client';

import {
  PROVIDER_LOOKS,
  PROVIDER_MARKS,
  PROVIDER_RADIUS,
  START_COPY,
  type SocialProvider,
  type StartIconName,
  type StartProvider,
} from '@blueprint/client';
import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { classes } from './hooks';
import { Icon } from './icon';
import { space, type Spaced } from './text';

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'style'>;

/** The main button of a screen or sheet. While busy, give it the words for that. */
export function MainButton({ busy, top, ...rest }: ButtonProps & Spaced & { busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      style={space(top)}
      className="st-main"
      disabled={rest.disabled || busy}
      aria-busy={busy || undefined}
    />
  );
}

/** Blue: the next thing to do. `quiet`: another way. `start`: at the left, as wide as its words. */
export function TextButton({
  quiet,
  start,
  top,
  ...rest
}: ButtonProps & Spaced & { quiet?: boolean; start?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      style={space(top)}
      className={classes('st-text-button', quiet && 'is-quiet', start && 'is-start')}
    />
  );
}

/** Words in the top row, in a title row or beside a line. */
export function SmallAction({
  tone = 'muted',
  flush,
  ...rest
}: ButtonProps & {
  tone?: 'muted' | 'accent' | 'text';
  /** Its words end (or start) exactly at the edge. */
  flush?: 'start' | 'end';
}) {
  return (
    <button
      type="button"
      {...rest}
      className={classes('st-tap st-tap-words', `is-${tone}`, flush && `is-flush-${flush}`)}
    />
  );
}

export function IconButton({
  icon,
  name,
  ...rest
}: ButtonProps & { icon: StartIconName; name: string }) {
  return (
    <button type="button" {...rest} className="st-tap" aria-label={name}>
      <Icon name={icon} />
    </button>
  );
}

/** The name of a shape or another setting; opens a sheet. */
export function PickerButton({ children, ...rest }: ButtonProps) {
  return (
    <button type="button" {...rest} className="st-tap st-picker" aria-haspopup="dialog">
      {children}
      <Icon name="down" />
    </button>
  );
}

/** `selected` left out: a chip that does something instead of a choice. */
export function Chip({
  selected,
  accent,
  ...rest
}: ButtonProps & { selected?: boolean; accent?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={classes('st-chip', selected && 'is-on', accent && 'is-accent')}
      aria-pressed={selected}
    />
  );
}

/** Chips in a line that wraps, or side by side in two or three equal columns. */
export function Chips({
  columns,
  name,
  top,
  children,
}: Spaced & { columns?: 2 | 3; name?: string; children: ReactNode }) {
  return (
    <div
      className={classes('st-chips', columns && `is-${columns}`)}
      style={space(top)}
      role={name ? 'group' : undefined}
      aria-label={name}
    >
      {children}
    </div>
  );
}

/** Only the square. The row or line around it is the checkbox. */
export function CheckSquare({ checked }: { checked: boolean }) {
  return (
    <span className={classes('st-square', checked && 'is-on')}>
      {checked ? <Icon name="check" /> : null}
    </span>
  );
}

/** A line to agree to, with something to press at its right. */
export function CheckLine({
  checked,
  onChange,
  small,
  action,
  lined,
  children,
}: {
  checked: boolean;
  onChange(checked: boolean): void;
  small?: ReactNode;
  action?: ReactNode;
  /** A line below: this one answers for all that follow. */
  lined?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={classes('st-check-line', lined && 'is-lined')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
      >
        <CheckSquare checked={checked} />
        <span className="st-name">
          {children}
          {small ? <small>{small}</small> : null}
        </span>
      </button>
      {action}
    </div>
  );
}

/** The circle that says a thing is done today. Pressing it again takes that back. */
export function TickCircle({
  item,
  done,
  onToggle,
}: {
  item: string;
  done: boolean;
  onToggle(): void;
}) {
  const [pressed, setPressed] = useState(false);
  return (
    <button
      type="button"
      className={classes('st-tick', done && 'is-on', pressed && 'is-pressed')}
      aria-pressed={done}
      aria-label={START_COPY.today.tickName(item, done)}
      onClick={() => {
        setPressed(true);
        onToggle();
      }}
      onAnimationEnd={() => setPressed(false)}
    >
      <span>
        <Icon name="check" color={done ? 'onAccent' : 'bullet'} />
      </span>
    </button>
  );
}

/** done: filled. open: a day or a time still to come, or passed. today: due now. off: no circle. */
export type MarkState = 'done' | 'open' | 'today' | 'off';
export interface WeekMark {
  text: string;
  state: MarkState;
}

/** The week of one item, read out as one sentence. */
export function WeekMarks({ marks, name }: { marks: readonly WeekMark[]; name: string }) {
  return (
    <div className="st-marks" role="img" aria-label={name}>
      {marks.map(({ text, state }) => (
        <i key={text} className={`st-mark is-${state}`} data-mark="">
          {text}
        </i>
      ))}
    </div>
  );
}

/** Weekdays (several) or a number of times (one), in 44px circles. */
export function CircleButtons({
  options,
  isOn,
  onPress,
  unit,
  name,
}: {
  options: readonly { value: number; text: string; name?: string }[];
  isOn(value: number): boolean;
  onPress(value: number): void;
  /** Said after the last one. */
  unit?: string;
  name: string;
}) {
  return (
    <div className="st-circles" role="group" aria-label={name}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={classes(isOn(option.value) && 'is-on')}
          aria-pressed={isOn(option.value)}
          aria-label={option.name}
          data-mark=""
          onClick={() => onPress(option.value)}
        >
          {option.text}
        </button>
      ))}
      {unit ? <span aria-hidden="true">{unit}</span> : null}
    </div>
  );
}

const isSocial = (provider: StartProvider): provider is SocialProvider =>
  provider in PROVIDER_MARKS;

/** Another company's account, in its own colours. A letter stands in where there is no logo yet. */
export function ProviderButton({
  provider,
  children,
  ...rest
}: ButtonProps & { provider: StartProvider }) {
  if (!isSocial(provider)) {
    return (
      <button type="button" {...rest} className="st-provider">
        <i className="st-letter" data-mark="" aria-hidden="true">
          {START_COPY.join.providerLetter(provider)}
        </i>
        <span>{children}</span>
      </button>
    );
  }
  const { light, dark } = PROVIDER_LOOKS[provider];
  // `color-scheme` follows the theme of the app, so this does too.
  const both = (a: string, b: string) => (a === b ? a : `light-dark(${a}, ${b})`);
  return (
    <button
      type="button"
      {...rest}
      className="st-provider"
      style={{
        borderRadius: PROVIDER_RADIUS,
        background: both(light.background, dark.background),
        color: both(light.text, dark.text),
        boxShadow:
          light.border && dark.border
            ? `inset 0 0 0 1px ${both(light.border, dark.border)}`
            : 'none',
      }}
    >
      <span className="st-logo" aria-hidden="true">
        {/* A file of the company as it is; the words beside it say what it is. */}
        <img src={PROVIDER_MARKS[provider]} alt="" />
      </span>
      <span>{children}</span>
    </button>
  );
}

export function OrLine({ children }: { children: string }) {
  return <p className="st-or">{children}</p>;
}
