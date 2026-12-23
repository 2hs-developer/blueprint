import {
  GOAL_COLORS,
  LEVEL_LABELS,
  PERIOD_OPTIONS,
  STATUS_OPTIONS,
  changedFields,
  countDescendants,
  describeLog,
  draftOf,
  formatRelativeTime,
  goalDraftError,
  previewProgress,
  radius,
  spacing,
  targetOfSquare,
  toAppError,
  touchTarget,
  type BoardDetail,
  type BoardProjection,
  type BoardSquare,
  type BoardsApi,
  type GoalDraft,
  type SquareTarget,
} from '@blueprint/client';
import type { ProgressInput, ProgressState } from '@blueprint/core';
import type { GoalPeriod, ProgressLog } from '@blueprint/shared-types';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from './account';
import { Collapsible, Pill } from './board-ui';
import { deleteGoalMessage, parseDateText, stepProgress } from './lib/board-logic';
import {
  AppButton,
  Badge,
  ConfirmSheet,
  ErrorBanner,
  Field,
  LinkText,
  ProgressBar,
  Segmented,
  Sheet,
  T,
  layout,
  useToast,
} from './ui';

export interface GoalSheetProps {
  api: BoardsApi | null;
  detail: BoardDetail;
  projection: BoardProjection;
  /** The tapped square; null keeps the sheet closed. */
  square: BoardSquare | null;
  onClose: () => void;
  /** Something was saved and the sheet stays open: reload the board. */
  onChanged: () => Promise<void> | void;
  /** The sheet finished (saved on close, added, deleted): close, reload, say so. */
  onDone: (message: string) => void;
}

/** S-04: one square of the board — edit its goal, or add one there. */
export function GoalSheet({ square, ...rest }: GoalSheetProps) {
  if (!square) return null;
  const target = targetOfSquare(rest.detail, rest.projection, square);
  if (target.kind === 'edit') {
    return <EditGoal key={target.goal.id} target={target} square={square} {...rest} />;
  }
  if (target.kind === 'add') {
    return <AddGoal key={`${target.parentCellId}:${target.position}`} target={target} {...rest} />;
  }
  return (
    <Sheet open onClose={rest.onClose} title="아직 추가할 수 없어요">
      <T tone="muted">{target.reason}</T>
      <AppButton label="닫기" variant="secondary" onPress={rest.onClose} />
    </Sheet>
  );
}

type Shared = Omit<GoalSheetProps, 'square'>;

function AddGoal({
  api,
  detail,
  target,
  onClose,
  onDone,
}: Shared & { target: Extract<SquareTarget, { kind: 'add' }> }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const titleError = title.trim().length === 0 ? '목표를 입력해 주세요.' : null;

  async function add() {
    setTried(true);
    if (!api || titleError || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.addGoal(detail.board.id, target, title.trim());
      onDone('추가했어요');
    } catch (cause) {
      setError(toAppError(cause).message);
      setBusy(false);
    }
  }

  return (
    <Sheet open onClose={onClose} title={`${LEVEL_LABELS[target.level]} 추가`}>
      <Field
        label="목표"
        placeholder={target.level === 'sub' ? '예: 건강' : '예: 주 3회 운동하기'}
        value={title}
        maxLength={200}
        autoFocus
        error={tried ? titleError : null}
        onChangeText={setTitle}
        returnKeyType="done"
        onSubmitEditing={() => void add()}
      />
      {error ? <ErrorBanner message={error} onRetry={() => void add()} /> : null}
      <View style={layout.gapMd}>
        <AppButton label="추가" busy={busy} onPress={() => void add()} />
        <AppButton label="취소" variant="ghost" onPress={onClose} />
      </View>
    </Sheet>
  );
}

function EditGoal({
  api,
  detail,
  target,
  square,
  onClose,
  onChanged,
  onDone,
}: Shared & { target: Extract<SquareTarget, { kind: 'edit' }>; square: BoardSquare }) {
  const { toast, show } = useToast();
  const { goal, cell, derived } = target;

  const [draft, setDraft] = useState<GoalDraft>(() => draftOf(goal));
  const [dateText, setDateText] = useState(goal.target_date ?? '');
  const [progress, setProgress] = useState<ProgressState>({
    status: goal.status,
    progress_pct: goal.progress_pct,
  });
  const [period, setPeriod] = useState<GoalPeriod | null>(goal.period);
  const [logs, setLogs] = useState<ProgressLog[] | null>(null);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    if (!api) return;
    setLogsError(null);
    try {
      setLogs(await api.listLogs(goal.id));
    } catch (cause) {
      setLogsError(toAppError(cause).message);
    }
  }, [api, goal.id]);

  // The heading shows the number of entries, so they load with the sheet
  // (and again after a save changed the goal).
  useEffect(() => {
    void loadLogs();
  }, [loadLogs, goal.updated_at, goal.progress_pct]);

  const date = parseDateText(dateText);
  const fields = changedFields(goal, {
    ...draft,
    target_date: date.error ? goal.target_date : date.value,
  });
  const progressChanged =
    !derived && (progress.progress_pct !== goal.progress_pct || progress.status !== goal.status);
  const periodChanged = period !== goal.period;
  const dirty =
    Object.keys(fields).length > 0 || progressChanged || periodChanged || date.error !== null;
  const draftError = goalDraftError(draft);
  const titleLength = draft.title.trim().length;
  const titleError = titleLength === 0 || titleLength > 200 ? draftError : null;

  function applyProgress(input: ProgressInput) {
    const next = previewProgress(progress, input);
    setProgress({ status: next.status, progress_pct: next.progress_pct });
    if (next.notice) show(next.notice);
  }

  async function save(closeAfter: boolean) {
    setTried(true);
    if (!api || busy) return;
    if (draftError || date.error) {
      setError(draftError ?? date.error);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // Each part is sent only when it changed; the period goes last so a
      // server without it still keeps the rest.
      if (Object.keys(fields).length > 0) await api.saveGoal(detail.board.id, cell.id, fields);
      if (progressChanged) {
        await api.saveProgress(cell.id, {
          progress_pct: progress.progress_pct,
          status: progress.status,
        });
      }
      if (periodChanged) await api.setPeriod(cell.id, period);
      if (closeAfter) {
        onDone('저장했어요');
        return;
      }
      show('저장했어요');
      await onChanged();
    } catch (cause) {
      setError(toAppError(cause).message);
      // Show what did get saved; the rest stays in the form for a retry.
      try {
        await onChanged();
      } catch {
        // The screen reports its own reload error.
      }
    } finally {
      setBusy(false);
    }
  }

  /** Closing keeps the edits: they are saved first (S-04). */
  function close() {
    if (busy) return;
    if (dirty) void save(true);
    else onClose();
  }

  async function remove() {
    if (!api) return;
    setBusy(true);
    setDeleteError(null);
    try {
      await api.deleteGoal(cell.id);
      onDone('삭제했어요');
    } catch (cause) {
      setDeleteError(toAppError(cause).message);
      setBusy(false);
    }
  }

  const descendants = countDescendants(detail.goals, goal.id);
  const shownPct = derived ? square.progress_pct : progress.progress_pct;
  const colorName = GOAL_COLORS.find(([hex]) => hex === draft.color)?.[1] ?? '색 없음';
  const done = progress.status === 'done';
  const now = new Date();

  return (
    <>
      <Sheet open={!confirming} onClose={close} title={LEVEL_LABELS[goal.level]} overlay={toast}>
        {goal.updated_by === 'ai_mcp' ? (
          <View style={styles.start}>
            <Badge label="AI 수정" />
          </View>
        ) : null}

        <Field
          label="목표"
          value={draft.title}
          maxLength={200}
          placeholder="목표를 입력해 주세요"
          error={tried ? titleError : null}
          onChangeText={(title) => setDraft({ ...draft, title })}
          returnKeyType="done"
        />

        <View style={layout.gapMd}>
          <View style={layout.spread}>
            <T size="small" bold>
              진행률
            </T>
            {derived ? null : (
              <Pill
                role="button"
                label={done ? '✓ 완료됨' : '완료 ✓'}
                selected={done}
                accessibilityLabel={done ? '완료 취소' : '완료로 표시'}
                onPress={() => applyProgress({ status: done ? 'todo' : 'done' })}
              />
            )}
          </View>
          {derived ? (
            <>
              <T size="title">{shownPct}%</T>
              <ProgressBar value={shownPct} label="진행률" />
              <T size="small" tone="muted">
                하위 목표 평균으로 계산돼요
              </T>
            </>
          ) : (
            <>
              <ProgressStepper
                value={progress.progress_pct}
                onChange={(value) => applyProgress({ progress_pct: value })}
              />
              <ProgressBar value={shownPct} label="진행률 막대" />
              <Segmented
                label="상태"
                options={STATUS_OPTIONS}
                value={progress.status}
                onChange={(status) => applyProgress({ status })}
              />
            </>
          )}
        </View>

        <Field
          label="메모"
          value={draft.memo}
          multiline
          maxLength={5000}
          placeholder="메모를 남겨 보세요"
          onChangeText={(memo) => setDraft({ ...draft, memo })}
          textAlignVertical="top"
        />

        <View style={layout.gapSm}>
          <Field
            label="기한"
            value={dateText}
            placeholder="YYYY-MM-DD (선택)"
            maxLength={10}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="numbers-and-punctuation"
            error={tried || dateText.trim().length >= 10 ? date.error : null}
            onChangeText={setDateText}
          />
          {dateText ? (
            <View style={styles.start}>
              <LinkText label="기한 지우기" onPress={() => setDateText('')} />
            </View>
          ) : null}
        </View>

        <View style={layout.gapSm}>
          <T size="small" bold>
            기간
          </T>
          <View accessibilityRole="radiogroup" accessibilityLabel="기간" style={layout.wrap}>
            <Pill label="정하지 않음" selected={period === null} onPress={() => setPeriod(null)} />
            {PERIOD_OPTIONS.map(([value, label]) => (
              <Pill
                key={value}
                label={label}
                selected={period === value}
                onPress={() => setPeriod(value)}
              />
            ))}
          </View>
        </View>

        <Collapsible title={logs ? `기록 (${logs.length})` : '기록'}>
          {logsError ? (
            <ErrorBanner message={logsError} onRetry={() => void loadLogs()} />
          ) : logs === null ? (
            <T size="small" tone="muted">
              불러오는 중…
            </T>
          ) : logs.length === 0 ? (
            <T size="small" tone="muted">
              아직 기록이 없어요.
            </T>
          ) : (
            <View style={layout.gapMd}>
              {logs.map((log) => (
                <View key={log.id}>
                  <T size="small" bold>
                    {describeLog(log)}
                  </T>
                  <T size="caption">{formatRelativeTime(log.logged_at, now)}</T>
                  {log.delta_note ? (
                    <T size="small" tone="muted">
                      {log.delta_note}
                    </T>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </Collapsible>

        <Collapsible title={`색상 · ${colorName}`}>
          <View accessibilityRole="radiogroup" accessibilityLabel="색상" style={layout.wrap}>
            <Swatch
              label="색 없음"
              color={null}
              selected={draft.color === null}
              onPress={() => setDraft({ ...draft, color: null })}
            />
            {GOAL_COLORS.map(([hex, name]) => (
              <Swatch
                key={hex}
                label={name}
                color={hex}
                selected={draft.color === hex}
                onPress={() => setDraft({ ...draft, color: hex })}
              />
            ))}
          </View>
        </Collapsible>

        {goal.level === 'core' ? null : (
          <Collapsible title="더보기">
            <AppButton
              label="이 목표 삭제"
              variant="secondary"
              onPress={() => {
                setDeleteError(null);
                setConfirming(true);
              }}
            />
          </Collapsible>
        )}

        {error ? <ErrorBanner message={error} onRetry={() => void save(false)} /> : null}
        <View style={layout.gapMd}>
          <AppButton label="저장" busy={busy} disabled={!dirty} onPress={() => void save(false)} />
          <AppButton
            label={!dirty ? '닫기' : error ? '저장하지 않고 닫기' : '저장하고 닫기'}
            variant="ghost"
            disabled={busy}
            onPress={error ? onClose : close}
          />
        </View>
      </Sheet>

      <ConfirmSheet
        open={confirming}
        title="이 목표를 삭제할까요?"
        message={deleteGoalMessage(descendants)}
        confirmLabel="삭제"
        danger
        busy={busy}
        error={deleteError}
        onConfirm={() => void remove()}
        onClose={() => setConfirming(false)}
      />
    </>
  );
}

const STEPS = [-10, -1, 1, 10] as const;

/** 0-100 input without a slider: −10 / −1 / value / +1 / +10. */
function ProgressStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const c = useColors();
  const button = (delta: number) => {
    const next = stepProgress(value, delta);
    const blocked = next === value;
    return (
      <Pressable
        key={delta}
        accessibilityRole="button"
        accessibilityLabel={`진행률 ${Math.abs(delta)}% ${delta > 0 ? '올리기' : '내리기'}`}
        accessibilityState={{ disabled: blocked }}
        disabled={blocked}
        onPress={() => onChange(next)}
        style={[
          styles.step,
          { backgroundColor: c.surfaceAlt, borderColor: c.border },
          blocked ? styles.blocked : null,
        ]}
      >
        <Text style={[styles.stepLabel, { color: c.text }]}>
          {delta > 0 ? `+${delta}` : `−${Math.abs(delta)}`}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={styles.stepper}>
      {STEPS.slice(0, 2).map(button)}
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="진행률"
        accessibilityValue={{ min: 0, max: 100, now: value, text: `${value}%` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment') onChange(stepProgress(value, 10));
          if (event.nativeEvent.actionName === 'decrement') onChange(stepProgress(value, -10));
        }}
        style={styles.stepValue}
      >
        <Text style={[styles.stepValueLabel, { color: c.text }]}>{value}%</Text>
      </View>
      {STEPS.slice(2).map(button)}
    </View>
  );
}

function Swatch({
  label,
  color,
  selected,
  onPress,
}: {
  label: string;
  color: string | null;
  selected: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.swatch, { borderColor: selected ? c.text : 'transparent' }]}
    >
      <View
        style={[
          styles.swatchInner,
          color
            ? { backgroundColor: color, borderColor: color }
            : { backgroundColor: c.surface, borderColor: c.border },
        ]}
      >
        {color ? null : <Text style={{ color: c.textMuted }}>✕</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  start: { alignItems: 'flex-start' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: {
    minWidth: touchTarget + 4,
    height: touchTarget,
    borderRadius: radius.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepLabel: { fontSize: 14, fontWeight: '800' },
  blocked: { opacity: 0.4 },
  stepValue: { flex: 1, minHeight: touchTarget, alignItems: 'center', justifyContent: 'center' },
  stepValueLabel: { fontSize: 22, fontWeight: '800' },
  swatch: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchInner: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
