'use client';

import {
  COPY,
  GOAL_COLORS,
  PERIOD_OPTIONS,
  REPEAT_OPTIONS,
  STATUS_OPTIONS,
  TIMES_PER_WEEK,
  TITLE_LIMITS,
  WEEKDAYS,
  countDescendants,
  deviceClock,
  formatMoment,
  goalHistory,
  previewProgress,
  repeatFormOf,
  repeatNotice,
  ruleFromForm,
  titleProblem,
  type GoalHistoryEntry,
} from '@blueprint/client';
import type { CellFields, GoalPeriod, ProgressLog } from '@blueprint/shared-types';
import { useEffect, useState } from 'react';
import { memoDrafts } from '../lib/memo-drafts';
import { isOnline } from '../lib/offline';
import type { GoalContext } from './goal-sheet';
import { Button, ErrorBanner, TextField, TitleField } from './ui';

interface ViewProps {
  context: GoalContext;
  /** Back to the list of settings after a saved change. */
  onDone(): void;
}

const saveFields = ({ context, onDone }: ViewProps, fields: CellFields) =>
  context
    .save(
      () => context.apis.boards.saveGoal(context.detail.board.id, context.cell.id, fields),
      fields.title === undefined ? undefined : context.titleNotice(fields.title),
    )
    .then((ok) => {
      if (ok) onDone();
    });

export function DueView(props: ViewProps) {
  const { goal, busy } = props.context;
  const [date, setDate] = useState(goal.target_date ?? '');
  return (
    <form
      className="sheet-content"
      onSubmit={(event) => {
        event.preventDefault();
        void saveFields(props, { target_date: date || null });
      }}
    >
      <TextField
        label={COPY.goal.due}
        type="date"
        min="2000-01-01"
        max="2100-12-31"
        value={date}
        onChange={(event) => setDate(event.target.value)}
      />
      <div className="stack-sm">
        <Button type="submit" busy={busy} disabled={!date}>
          {COPY.common.save}
        </Button>
        {goal.target_date ? (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => void saveFields(props, { target_date: null })}
          >
            {COPY.goal.dueClear}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

export function TitleView(props: ViewProps) {
  const { goal, busy } = props.context;
  const [title, setTitle] = useState(goal.title);
  const problem = titleProblem(goal.level, title, goal.title);
  const limit = Math.max(TITLE_LIMITS[goal.level], goal.title.length);
  return (
    <form
      className="sheet-content"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (problem) return;
        if (title.trim() === goal.title) props.onDone();
        else void saveFields(props, { title: title.trim() });
      }}
    >
      <TitleField
        label={COPY.goal.titleLabel}
        value={title}
        data-autofocus
        error={problem}
        // Room to go over and see why, instead of keys that stop working.
        maxLength={limit + 40}
        onChange={setTitle}
      />
      <Button type="submit" busy={busy} disabled={problem !== null}>
        {COPY.common.save}
      </Button>
    </form>
  );
}

/** Saves the memo of this goal; true when the server has it. */
export async function saveMemo(context: GoalContext, memo: string): Promise<boolean> {
  const { apis, detail, cell, goal } = context;
  return context.save(async () => {
    await apis.boards.saveGoal(detail.board.id, cell.id, { memo: memo.trim() ? memo : null });
    memoDrafts.saved(goal.id, memo);
  });
}

/** What was typed is also saved when the sheet is closed: see `EditGoal`. */
export function MemoView({ context, onDone }: ViewProps) {
  const { goal, busy } = context;
  const [memo, setMemo] = useState(() => memoDrafts.open(goal.id, goal.memo));
  return (
    <form
      className="sheet-content"
      onSubmit={(event) => {
        event.preventDefault();
        void saveMemo(context, memo).then((ok) => {
          if (ok) onDone();
        });
      }}
    >
      <textarea
        className="input textarea"
        aria-label={COPY.goal.memo}
        placeholder={COPY.goal.memoPlaceholder}
        value={memo}
        maxLength={5000}
        onChange={(event) => {
          setMemo(event.target.value);
          memoDrafts.type(goal.id, event.target.value, goal.memo);
        }}
      />
      <Button type="submit" busy={busy}>
        {COPY.common.save}
      </Button>
    </form>
  );
}

/** One choice out of a few: pressing one saves it and goes back. */
function Choices<T extends string | null>({
  label,
  options,
  value,
  busy,
  onChoose,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  busy: boolean;
  onChoose(value: T): void;
}) {
  return (
    <div className="sheet-content">
      <div className="chips" role="radiogroup" aria-label={label}>
        {options.map(([option, text]) => (
          <button
            key={option ?? 'none'}
            type="button"
            className="chip"
            role="radio"
            aria-checked={option === value}
            disabled={busy}
            onClick={() => onChoose(option)}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function StatusView({ context, onDone }: ViewProps) {
  const { goal, cell, changes, busy, save } = context;
  return (
    <Choices
      label={COPY.goal.status}
      options={STATUS_OPTIONS}
      value={goal.status}
      busy={busy}
      onChoose={(status) => {
        if (status === goal.status) return onDone();
        const next = previewProgress(goal, { status });
        void save(
          () =>
            changes.setProgress(goal, cell.id, {
              progress_pct: next.progress_pct,
              status: next.status,
            }),
          next.notice ?? undefined,
          { progress: next.progress_pct, done: next.status === 'done' },
        ).then((ok) => ok && onDone());
      }}
    />
  );
}

export function PeriodView({ context, onDone }: ViewProps) {
  const { goal, cell, apis, busy, save } = context;
  return (
    <Choices<GoalPeriod | null>
      label={COPY.goal.period}
      options={[[null, '정하지 않음'], ...PERIOD_OPTIONS]}
      value={goal.period}
      busy={busy}
      onChoose={(period) =>
        void save(() => apis.boards.setPeriod(cell.id, period)).then((ok) => ok && onDone())
      }
    />
  );
}

export function ColorView(props: ViewProps) {
  const { goal, busy } = props.context;
  return (
    <div className="sheet-content">
      <div className="swatches" role="group" aria-label={COPY.goal.color}>
        <button
          type="button"
          className="swatch"
          aria-pressed={goal.color === null}
          disabled={busy}
          onClick={() => void saveFields(props, { color: null })}
        >
          {COPY.goal.none}
        </button>
        {GOAL_COLORS.map(([value, name]) => (
          <button
            key={value}
            type="button"
            className="swatch"
            style={{ background: value }}
            aria-label={name}
            aria-pressed={goal.color?.toLowerCase() === value.toLowerCase()}
            disabled={busy}
            onClick={() => void saveFields(props, { color: value })}
          />
        ))}
      </div>
    </div>
  );
}

/** Issue #10: how often a goal repeats. A goal that repeats is a habit. */
export function RepeatView({ context, onDone }: ViewProps) {
  const { goal, rule, apis, busy, save } = context;
  const [form, setForm] = useState(() => repeatFormOf(rule));
  const [error, setError] = useState<string | null>(null);
  const notice = repeatNotice(form, { repeats: rule !== null, progress_pct: goal.progress_pct });

  function submit() {
    const result = ruleFromForm(form);
    if (!result.ok) return setError(result.error);
    if (!result.rule && !rule) return onDone();
    // The day of the tap: the sheet may have been open since yesterday.
    const { today } = deviceClock();
    void save(() =>
      result.rule
        ? apis.habits.setRepeat(goal.id, result.rule, today)
        : apis.habits.clearRepeat(goal.id),
    ).then((ok) => ok && onDone());
  }

  return (
    <div className="sheet-content">
      <div className="chips" role="radiogroup" aria-label={COPY.goal.repeat}>
        {REPEAT_OPTIONS.map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            className="chip"
            role="radio"
            aria-checked={form.kind === kind}
            onClick={() => {
              setForm({ ...form, kind });
              setError(null);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {form.kind === 'weekdays' ? (
        <div className="stack-sm">
          <p className="caption">{COPY.repeat.weekdays}</p>
          <div className="days" role="group" aria-label={COPY.repeat.weekdays}>
            {WEEKDAYS.map(([day, short, full]) => (
              <button
                key={day}
                type="button"
                aria-label={full}
                aria-pressed={form.weekdays.includes(day)}
                onClick={() => {
                  setError(null);
                  setForm({
                    ...form,
                    weekdays: form.weekdays.includes(day)
                      ? form.weekdays.filter((item) => item !== day)
                      : [...form.weekdays, day],
                  });
                }}
              >
                <span>{short}</span>
              </button>
            ))}
          </div>
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}

      {form.kind === 'weekly_count' ? (
        <div className="stack-sm">
          <p className="caption">{COPY.repeat.times}</p>
          <div className="days" role="radiogroup" aria-label={COPY.repeat.times}>
            {TIMES_PER_WEEK.map((times) => (
              <button
                key={times}
                type="button"
                role="radio"
                aria-label={`${times}번`}
                aria-checked={form.times === times}
                onClick={() => setForm({ ...form, times })}
              >
                <span>{times}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {notice ? <p role="status">{notice}</p> : null}
      <Button busy={busy} onClick={submit}>
        {COPY.common.save}
      </Button>
    </div>
  );
}

export function HistoryView({
  context,
  onUndo,
}: {
  context: GoalContext;
  onUndo(entry: GoalHistoryEntry): Promise<boolean>;
}) {
  const { goal, detail, apis, repeating, thisYear, busy } = context;
  const [logs, setLogs] = useState<ProgressLog[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setFailed(false);
    apis.boards
      .listLogs(goal.id)
      .then((rows) => live && setLogs(rows))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [apis, goal.id, goal.updated_at, attempt]);

  if (failed) {
    return (
      <div className="sheet-content">
        <ErrorBanner
          message={isOnline() ? COPY.common.loadFailed : COPY.common.offline}
          onRetry={() => setAttempt(attempt + 1)}
        />
      </div>
    );
  }
  if (!logs) {
    return (
      <div className="sheet-content" aria-busy="true" aria-label={COPY.common.loading}>
        <span className="skeleton" style={{ height: 24 }} />
        <span className="skeleton" style={{ height: 24, width: 200 }} />
      </div>
    );
  }
  const entries = goalHistory(detail, logs, repeating);
  if (entries.length === 0) {
    return <p className="sheet-content muted">{COPY.goal.historyEmpty}</p>;
  }
  return (
    <ul className="sheet-content is-tight">
      {entries.map((entry) => (
        <li key={entry.log_id} className="list-row">
          <div className="grow">
            <p>{entry.text}</p>
            {entry.note ? <p>{entry.note}</p> : null}
            <p className="caption">{formatMoment(entry.logged_at, thisYear)}</p>
          </div>
          {entry.undo ? (
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => void onUndo(entry).then(() => setAttempt((value) => value + 1))}
            >
              {COPY.common.undo}
            </button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export function DeleteView({
  context,
  onCancel,
  onDeleted,
}: {
  context: GoalContext;
  onCancel(): void;
  onDeleted(): void;
}) {
  const { goal, cell, detail, apis, busy, save } = context;
  const below = countDescendants(detail.goals, goal.id);
  return (
    <div className="sheet-content">
      <p>{goal.title}</p>
      <p className="muted">
        {below > 0 ? COPY.goal.removeWithChildren(below) : COPY.goal.removeHelp}
      </p>
      <div className="stack-sm">
        <Button
          variant="danger"
          busy={busy}
          onClick={() =>
            void save(() => apis.boards.deleteGoal(cell.id)).then((ok) => ok && onDeleted())
          }
        >
          {COPY.goal.remove}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {COPY.common.cancel}
        </Button>
      </div>
    </div>
  );
}
