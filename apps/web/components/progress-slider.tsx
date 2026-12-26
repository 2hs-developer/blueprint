'use client';

import {
  COPY,
  isOnKnob,
  isSliderDrag,
  parseProgressEntry,
  progressAtRatio,
  stepProgress,
} from '@blueprint/client';
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { Button } from './ui';

/** The knob is 24px wide and stays inside the bar, so its centre starts at 12px. */
const KNOB_INSET = 12;
/** Arrow keys are saved once they rest, not one save per press. */
const KEY_SAVE_DELAY = 500;

const position = (value: number) => ({ '--value': value / 100 }) as CSSProperties;

/** The bar without the knob: progress that is calculated, not set by hand. */
export function ProgressReadOnly({ value, help }: { value: number; help: string }) {
  return (
    <section>
      <div className="progress-head">
        <span>{COPY.goal.progress}</span>
        <span className="progress-value">{value}%</span>
      </div>
      <div
        className="progress"
        role="progressbar"
        aria-label={COPY.goal.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
      >
        <span style={{ width: `${value}%` }} />
      </div>
      <p className="caption" style={{ marginTop: 8 }}>
        {help}
      </p>
    </section>
  );
}

/**
 * Progress of one goal (S-04, 1-B). Drag the knob or tap the bar: steps of 10.
 * Tap the knob without dragging, or the number, to type an exact value.
 */
export function ProgressSlider({
  value,
  onCommit,
  onEntryChange,
}: {
  value: number;
  /**
   * A new value to save; `value` must follow at once. Not called while the
   * knob is still moving.
   */
  onCommit(value: number): void;
  /** Typing has started or ended; the sheet hides everything else meanwhile. */
  onEntryChange(open: boolean): void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const press = useRef<{
    x: number;
    y: number;
    onKnob: boolean;
    /** Where on the knob it was grabbed, so it does not jump to the finger. */
    grab: number;
    dragging: boolean;
  } | null>(null);
  /** What the press that just ended was, for the click that follows it. */
  const tapped = useRef<'drag' | 'knob' | 'bar' | null>(null);
  const [moving, setMoving] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [entry, setEntry] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = moving ?? value;

  // --- Keyboard: show at once, save when the keys rest or the sheet closes.
  const keyed = useRef<{ value: number; timer: number } | null>(null);
  const commit = useRef(onCommit);
  useEffect(() => {
    commit.current = onCommit;
  });
  function saveKeyed() {
    const waiting = keyed.current;
    if (!waiting) return;
    window.clearTimeout(waiting.timer);
    keyed.current = null;
    setMoving(null);
    commit.current(waiting.value);
  }
  const saveOnClose = useRef(saveKeyed);
  useEffect(() => {
    const save = saveOnClose.current;
    return () => save();
  }, []);

  function finish(next: number) {
    setMoving(null);
    if (next !== value) onCommit(next);
  }

  function openEntry() {
    saveKeyed();
    setMoving(null);
    // Within the tap itself, or a phone will not open its keyboard.
    flushSync(() => {
      setEntry(String(shown));
      setError(null);
      onEntryChange(true);
    });
    field.current?.focus();
    field.current?.select();
  }

  function closeEntry() {
    setEntry(null);
    setError(null);
    onEntryChange(false);
    window.requestAnimationFrame(() => bar.current?.focus());
  }

  /** The step under the finger, given where the knob was grabbed. */
  function progressAt(clientX: number, grab: number) {
    const { left, length } = geometry();
    return progressAtRatio((clientX - grab - left) / length);
  }

  /** The bar's left end and the length the knob's centre can travel. */
  function geometry() {
    const box = bar.current!.getBoundingClientRect();
    return { left: box.left + KNOB_INSET, length: box.width - KNOB_INSET * 2 };
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      openEntry();
      return;
    }
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? stepProgress(shown, 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? stepProgress(shown, -1)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? 100
              : null;
    if (next === null) return;
    event.preventDefault();
    if (keyed.current) window.clearTimeout(keyed.current.timer);
    keyed.current = null;
    setMoving(next === value ? null : next);
    if (next !== value) {
      keyed.current = { value: next, timer: window.setTimeout(saveKeyed, KEY_SAVE_DELAY) };
    }
  }

  if (entry !== null) {
    return (
      <form
        className="stack-lg"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const result = parseProgressEntry(entry);
          if (!result.ok) {
            setError(result.error);
            field.current?.focus();
            return;
          }
          finish(result.value);
          closeEntry();
        }}
      >
        <div>
          <div className="progress-head">
            <label htmlFor="progress-entry">{COPY.goal.progress}</label>
            <span className="entry">
              <input
                ref={field}
                id="progress-entry"
                className="input"
                type="text"
                inputMode="numeric"
                enterKeyHint="done"
                autoComplete="off"
                maxLength={4}
                value={entry}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'progress-entry-error' : undefined}
                onChange={(event) => {
                  setEntry(event.target.value);
                  setError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return;
                  // Leaves the entry, not the whole sheet.
                  event.preventDefault();
                  closeEntry();
                }}
              />
              %
            </span>
          </div>
          {error ? (
            <p
              id="progress-entry-error"
              className="field-error"
              role="alert"
              style={{ marginTop: 8, textAlign: 'right' }}
            >
              {error}
            </p>
          ) : null}
        </div>
        <Button type="submit">{COPY.goal.entryDone}</Button>
      </form>
    );
  }

  return (
    <section>
      <div className="progress-head">
        <span>{COPY.goal.progress}</span>
        <button
          type="button"
          className="progress-value"
          aria-label={COPY.goal.typeProgress(shown)}
          onClick={openEntry}
        >
          {shown}%
        </button>
      </div>
      <div
        ref={bar}
        className={`slider${dragging ? ' is-dragging' : ''}`}
        style={position(shown)}
        role="slider"
        tabIndex={0}
        aria-label={COPY.goal.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={`${shown}%`}
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary) return;
          saveKeyed();
          event.currentTarget.setPointerCapture(event.pointerId);
          const { left, length } = geometry();
          const knob = left + (shown / 100) * length;
          const onKnob = isOnKnob(event.clientX, knob);
          tapped.current = null;
          press.current = {
            x: event.clientX,
            y: event.clientY,
            onKnob,
            grab: onKnob ? event.clientX - knob : 0,
            dragging: false,
          };
        }}
        onPointerMove={(event) => {
          const at = press.current;
          if (!at) return;
          if (!at.dragging) {
            if (!isSliderDrag(event.clientX - at.x, event.clientY - at.y)) return;
            at.dragging = true;
            setDragging(true);
          }
          setMoving(progressAt(event.clientX, at.grab));
        }}
        onPointerUp={(event) => {
          const at = press.current;
          press.current = null;
          setDragging(false);
          if (!at) return;
          if (at.dragging) finish(progressAt(event.clientX, at.grab));
          tapped.current = at.dragging ? 'drag' : at.onKnob ? 'knob' : 'bar';
        }}
        onClick={(event) => {
          // A tap acts here, not on pointer up: the click that follows a touch
          // would otherwise land on whatever the changed sheet left under it.
          const tap = tapped.current;
          tapped.current = null;
          if (tap === 'drag') return;
          if (tap === 'bar') finish(progressAt(event.clientX, 0));
          // The knob, or a click without a pointer (a screen reader's).
          else openEntry();
        }}
        onPointerCancel={() => {
          // The browser took over to scroll the sheet: nothing was chosen.
          press.current = null;
          setDragging(false);
          setMoving(null);
        }}
      >
        <span className="slider-track">
          <span />
        </span>
        <span className="slider-knob" />
      </div>
      <div className="slider-scale" aria-hidden="true">
        <span>0</span>
        <span>50</span>
        <span>100</span>
      </div>
    </section>
  );
}
