'use client';

import { START_COPY } from '@blueprint/client';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type TextareaHTMLAttributes,
} from 'react';
import { classes } from './hooks';
import { Icon } from './icon';
import { ErrorText, Text, space, type Spaced } from './text';

/** Under a field: what went wrong, or else what helps. */
function Below({ id, error, hint }: { id: string; error?: string | null; hint?: string }) {
  if (error) return <ErrorText id={id}>{error}</ErrorText>;
  return hint ? (
    <Text small top={8} id={id}>
      {hint}
    </Text>
  ) : null;
}

interface FieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'onChange' | 'value' | 'className' | 'style'
> {
  label: string;
  value: string;
  onChange(value: string): void;
  error?: string | null;
  hint?: string;
  ref?: Ref<HTMLInputElement>;
}

function LineField({
  label,
  error,
  hint,
  onChange,
  end,
  ...rest
}: FieldProps & { end?: ReactNode }) {
  const id = useId();
  return (
    <div className="st-labelled">
      <label htmlFor={id} className="st-text is-small is-small-tone">
        {label}
      </label>
      <div className={classes('st-field-box', !!end && 'has-end')}>
        <input
          {...rest}
          id={id}
          className="st-field"
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-below` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {end}
      </div>
      <Below id={`${id}-below`} error={error} hint={hint} />
    </div>
  );
}

export const TextField = (props: FieldProps) => <LineField {...props} />;

export function PasswordField(props: Omit<FieldProps, 'type'>) {
  const [shown, setShown] = useState(false);
  const { show, hide } = START_COPY.mailJoin;
  return (
    <LineField
      {...props}
      type={shown ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      end={
        <button type="button" onClick={() => setShown(!shown)}>
          {shown ? hide : show}
        </button>
      }
    />
  );
}

interface MultilineProps
  extends
    Omit<
      TextareaHTMLAttributes<HTMLTextAreaElement>,
      'onChange' | 'value' | 'className' | 'style' | 'rows'
    >,
    Spaced {
  /** What a screen reader calls it; there is no label to see. */
  name: string;
  value: string;
  onChange(value: string): void;
  error?: string | null;
  hint?: string;
  /** How much is used, at the right under the field ("164 / 200"). */
  count?: string | null;
  /** 82 is two lines, 56 one. */
  minHeight?: number;
  /** One paragraph: Enter does this instead of starting a new line. */
  onEnter?: () => void;
}

/** Grows with its text and never scrolls inside. */
export function MultilineField({
  name,
  value,
  onChange,
  error,
  hint,
  count,
  minHeight = 82,
  onEnter,
  top,
  ...rest
}: MultilineProps) {
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = field.current;
    // `field-sizing` in start.css does this where the browser can.
    if (!element || CSS.supports('field-sizing', 'content')) return;
    element.style.height = 'auto';
    element.style.height = `${element.scrollHeight + element.offsetHeight - element.clientHeight}px`;
  }, [value]);
  return (
    <div style={space(top)}>
      <textarea
        {...rest}
        ref={field}
        rows={1}
        className="st-field is-multiline"
        style={{ minHeight }}
        aria-label={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          classes((error || hint) && `${id}-below`, rest['aria-describedby']) || undefined
        }
        enterKeyHint={onEnter ? 'done' : undefined}
        value={value}
        onChange={(event) => {
          const text = event.target.value;
          onChange(onEnter ? text.replace(/\s*[\r\n]+\s*/g, ' ') : text);
        }}
        onKeyDown={(event) => {
          // Enter also ends a Korean syllable that is being composed.
          if (!onEnter || event.key !== 'Enter' || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onEnter();
        }}
      />
      {count ? <p className="st-count">{count}</p> : null}
      <Below id={`${id}-below`} error={error} hint={hint} />
    </div>
  );
}

const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

/** Month and day. The year follows from the plan, so it is not asked. */
export function DateSelects({
  month,
  day,
  daysInMonth,
  onChange,
  top,
}: Spaced & {
  month: number;
  day: number;
  daysInMonth: number;
  /** The day may not exist in the new month: the owner decides what then. */
  onChange(month: number, day: number): void;
}) {
  const { edit } = START_COPY;
  return (
    <div className="st-dates" style={space(top)}>
      <label>
        <select
          aria-label={edit.month}
          value={month}
          onChange={(event) => onChange(Number(event.target.value), day)}
        >
          {range(12).map((value) => (
            <option key={value} value={value}>
              {edit.monthOption(value)}
            </option>
          ))}
        </select>
        <Icon name="down" />
      </label>
      <label>
        <select
          aria-label={edit.day}
          value={day}
          onChange={(event) => onChange(month, Number(event.target.value))}
        >
          {range(daysInMonth).map((value) => (
            <option key={value} value={value}>
              {edit.dayOption(value)}
            </option>
          ))}
        </select>
        <Icon name="down" />
      </label>
    </div>
  );
}
