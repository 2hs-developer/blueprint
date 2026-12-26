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
  formatDay,
  formatMoment,
  goalHistory,
  previewProgress,
  repeatFormOf,
  repeatNotice,
  ruleFromForm,
  spacing,
  titleProblem,
  type GoalHistoryEntry,
} from '@blueprint/client';
import type { CellFields, GoalPeriod, ProgressLog } from '@blueprint/shared-types';
import { repeatFrom } from './plan/days';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from './account';
import { Calendar } from './calendar';
import type { GoalContext } from './goal-sheet';
import { SheetContent } from './screen';
import {
  AppButton,
  Chip,
  ErrorBanner,
  FieldError,
  Input,
  LinkText,
  Row,
  Skeleton,
  T,
  TitleField,
  layout,
} from './ui';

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
  const { goal, busy, today, thisYear } = props.context;
  const [date, setDate] = useState(goal.target_date);
  return (
    <SheetContent>
      <Calendar value={date} today={today} onChange={setDate} />
      <View style={layout.gapSm}>
        <AppButton
          label={date ? `${formatDay(date, thisYear)}로 저장하기` : COPY.common.save}
          busy={busy}
          disabled={!date}
          onPress={() => void saveFields(props, { target_date: date })}
        />
        {goal.target_date ? (
          <AppButton
            label={COPY.goal.dueClear}
            variant="ghost"
            disabled={busy}
            onPress={() => void saveFields(props, { target_date: null })}
          />
        ) : null}
      </View>
    </SheetContent>
  );
}

export function TitleView(props: ViewProps) {
  const { goal, busy } = props.context;
  const [title, setTitle] = useState(goal.title);
  const problem = titleProblem(goal.level, title, goal.title);
  const limit = Math.max(TITLE_LIMITS[goal.level], goal.title.length);
  function submit() {
    if (problem || busy) return;
    if (title.trim() === goal.title) props.onDone();
    else void saveFields(props, { title: title.trim() });
  }
  return (
    <SheetContent>
      <TitleField
        label={COPY.goal.titleLabel}
        value={title}
        error={problem}
        // Room to go over and see why, instead of keys that stop working.
        maxLength={limit + 40}
        onChange={setTitle}
        onSubmit={submit}
      />
      <AppButton
        label={COPY.common.save}
        busy={busy}
        disabled={problem !== null}
        onPress={submit}
      />
    </SheetContent>
  );
}

export function MemoView(props: ViewProps) {
  const { goal, busy } = props.context;
  const [memo, setMemo] = useState(goal.memo ?? '');
  return (
    <SheetContent>
      <Input
        onSheet
        multiline
        accessibilityLabel={COPY.goal.memo}
        placeholder={COPY.goal.memoPlaceholder}
        value={memo}
        maxLength={5000}
        onChangeText={setMemo}
        style={{ minHeight: 160, maxHeight: 280 }}
      />
      <AppButton
        label={COPY.common.save}
        busy={busy}
        onPress={() => void saveFields(props, { memo: memo.trim() ? memo : null })}
      />
    </SheetContent>
  );
}

/** One choice out of a few: pressing one saves it and goes back. */
function Choices<V extends string | null>({
  label,
  options,
  value,
  busy,
  onChoose,
}: {
  label: string;
  options: readonly (readonly [V, string])[];
  value: V;
  busy: boolean;
  onChoose(value: V): void;
}) {
  return (
    <SheetContent>
      <View style={layout.wrap} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map(([option, text]) => (
          <Chip
            key={option ?? 'none'}
            label={text}
            selected={option === value}
            disabled={busy}
            onPress={() => onChoose(option)}
          />
        ))}
      </View>
    </SheetContent>
  );
}

export function StatusView({ context, onDone }: ViewProps) {
  const { goal, cell, apis, busy, save } = context;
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
            apis.boards.saveProgress(cell.id, {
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
  const c = useColors();
  const { goal, busy } = props.context;
  const swatch = (value: string | null, name: string) => {
    const selected = (goal.color?.toLowerCase() ?? null) === (value?.toLowerCase() ?? null);
    return (
      <Pressable
        key={name}
        accessibilityRole="button"
        accessibilityLabel={name}
        accessibilityState={{ selected, disabled: busy }}
        disabled={busy}
        onPress={() => void saveFields(props, { color: value })}
        style={[styles.swatchRing, { borderColor: selected ? c.text : 'transparent' }]}
      >
        <View style={[styles.swatch, { backgroundColor: value ?? c.surfaceAlt }]}>
          {value ? null : <T size="caption">{name}</T>}
        </View>
      </Pressable>
    );
  };
  return (
    <SheetContent>
      <View style={[layout.wrap, { marginHorizontal: -4 }]}>
        {swatch(null, COPY.goal.none)}
        {GOAL_COLORS.map(([value, name]) => swatch(value, name))}
      </View>
    </SheetContent>
  );
}

/** Seven choices in one row: weekdays, or times a week. */
function SevenDays({
  items,
  radio,
}: {
  items: readonly { text: string | number; label: string; on: boolean; onPress(): void }[];
  radio?: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row' }}>
      {items.map(({ text, label, on, onPress }) => (
        <Pressable
          key={label}
          accessibilityRole={radio ? 'radio' : 'checkbox'}
          accessibilityLabel={label}
          accessibilityState={{ checked: on }}
          onPress={onPress}
          style={styles.dayCell}
        >
          <View style={[styles.day, { backgroundColor: on ? c.accent : c.surfaceAlt }]}>
            <T tone={on ? 'onAccent' : 'text'}>{text}</T>
          </View>
        </Pressable>
      ))}
    </View>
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
    const today = repeatFrom(context.detail.board);
    void save(() =>
      result.rule
        ? apis.habits.setRepeat(goal.id, result.rule, today)
        : apis.habits.clearRepeat(goal.id),
    ).then((ok) => ok && onDone());
  }

  return (
    <SheetContent>
      <View
        style={layout.wrap}
        accessibilityRole="radiogroup"
        accessibilityLabel={COPY.goal.repeat}
      >
        {REPEAT_OPTIONS.map(([kind, label]) => (
          <Chip
            key={kind}
            label={label}
            selected={form.kind === kind}
            onPress={() => {
              setForm({ ...form, kind });
              setError(null);
            }}
          />
        ))}
      </View>

      {form.kind === 'weekdays' ? (
        <View style={layout.gapSm}>
          <T size="caption" tone="muted">
            {COPY.repeat.weekdays}
          </T>
          <SevenDays
            items={WEEKDAYS.map(([day, short, full]) => ({
              text: short,
              label: full,
              on: form.weekdays.includes(day),
              onPress: () => {
                setError(null);
                setForm({
                  ...form,
                  weekdays: form.weekdays.includes(day)
                    ? form.weekdays.filter((item) => item !== day)
                    : [...form.weekdays, day],
                });
              },
            }))}
          />
          {error ? <FieldError>{error}</FieldError> : null}
        </View>
      ) : null}

      {form.kind === 'weekly_count' ? (
        <View style={layout.gapSm}>
          <T size="caption" tone="muted">
            {COPY.repeat.times}
          </T>
          <SevenDays
            radio
            items={TIMES_PER_WEEK.map((times) => ({
              text: times,
              label: `${times}번`,
              on: form.times === times,
              onPress: () => setForm({ ...form, times }),
            }))}
          />
        </View>
      ) : null}

      {notice ? <T accessibilityLiveRegion="polite">{notice}</T> : null}
      <AppButton label={COPY.common.save} busy={busy} onPress={submit} />
    </SheetContent>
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
      <SheetContent>
        <ErrorBanner message={COPY.common.loadFailed} onRetry={() => setAttempt(attempt + 1)} />
      </SheetContent>
    );
  }
  if (!logs) {
    return (
      <SheetContent>
        <Skeleton height={24} />
        <Skeleton height={24} width={200} />
      </SheetContent>
    );
  }
  const entries = goalHistory(detail, logs, repeating);
  if (entries.length === 0) {
    return (
      <SheetContent>
        <T tone="muted">{COPY.goal.historyEmpty}</T>
      </SheetContent>
    );
  }
  return (
    <SheetContent tight>
      {entries.map((entry) => (
        <Row key={entry.log_id}>
          <View style={layout.grow}>
            <T>{entry.text}</T>
            {entry.note ? <T>{entry.note}</T> : null}
            <T size="caption" tone="muted">
              {formatMoment(entry.logged_at, thisYear)}
            </T>
          </View>
          {entry.undo ? (
            <LinkText
              label={COPY.common.undo}
              disabled={busy}
              onPress={() => void onUndo(entry).then(() => setAttempt((value) => value + 1))}
            />
          ) : null}
        </Row>
      ))}
    </SheetContent>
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
    <SheetContent>
      <T>{goal.title}</T>
      <T tone="muted">{below > 0 ? COPY.goal.removeWithChildren(below) : COPY.goal.removeHelp}</T>
      <View style={layout.gapSm}>
        <AppButton
          label={COPY.goal.remove}
          variant="danger"
          busy={busy}
          onPress={() =>
            void save(() => apis.boards.deleteGoal(cell.id)).then((ok) => ok && onDeleted())
          }
        />
        <AppButton label={COPY.common.cancel} variant="ghost" onPress={onCancel} />
      </View>
    </SheetContent>
  );
}

const styles = StyleSheet.create({
  swatchRing: { padding: 2, borderWidth: 2, borderRadius: 30 },
  swatch: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCell: { flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  day: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: spacing.sm / 2,
  },
});
