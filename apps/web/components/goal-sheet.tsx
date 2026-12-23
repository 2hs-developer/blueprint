'use client';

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
  toAppError,
  type BoardDetail,
  type BoardsApi,
  type GoalDraft,
  type SquareTarget,
} from '@blueprint/client';
import type { GoalPeriod, GoalStatus, ProgressLog } from '@blueprint/shared-types';
import { useEffect, useState } from 'react';
import { Button, ConfirmDialog, ErrorBanner, Sheet, TextField, useToast } from './ui';

type EditTarget = Extract<SquareTarget, { kind: 'edit' }>;
type AddTarget = Extract<SquareTarget, { kind: 'add' }>;

interface SheetProps {
  detail: BoardDetail;
  api: BoardsApi;
  /** Reloads the board after a saved change. */
  onSaved(): Promise<void>;
  onClose(): void;
}

function AddGoal({ target, detail, api, onSaved, onClose }: SheetProps & { target: AddTarget }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = title.trim();
  return (
    <form
      className="stack-lg"
      onSubmit={(event) => {
        event.preventDefault();
        if (!trimmed) return;
        setBusy(true);
        setError(null);
        api
          .addGoal(detail.board.id, target, trimmed)
          .then(onSaved)
          .then(onClose)
          .catch((cause: unknown) => {
            setError(toAppError(cause).message);
            setBusy(false);
          });
      }}
    >
      <TextField
        label={LEVEL_LABELS[target.level]}
        placeholder={target.level === 'sub' ? '예: 건강' : '예: 주 3회 운동하기'}
        value={title}
        maxLength={200}
        autoFocus
        onChange={(event) => setTitle(event.target.value)}
      />
      {error ? <ErrorBanner message={error} /> : null}
      <Button type="submit" busy={busy} disabled={!trimmed}>
        추가
      </Button>
      {!trimmed ? <p className="caption">목표를 입력하면 추가할 수 있어요.</p> : null}
    </form>
  );
}

function EditGoal({ target, detail, api, onSaved, onClose }: SheetProps & { target: EditTarget }) {
  const { goal, cell, derived } = target;
  const { toast, show } = useToast();
  const [draft, setDraft] = useState<GoalDraft>(() => draftOf(goal));
  const [progress, setProgress] = useState({
    status: goal.status,
    progress_pct: goal.progress_pct,
  });
  const [period, setPeriod] = useState<GoalPeriod | null>(goal.period);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<ProgressLog[] | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Calculated values change when a child changes; follow the fresh data.
  useEffect(() => {
    setProgress({ status: goal.status, progress_pct: goal.progress_pct });
  }, [goal.status, goal.progress_pct]);

  useEffect(() => {
    if (!logsOpen) return;
    let live = true;
    api
      .listLogs(goal.id)
      .then((rows) => live && setLogs(rows))
      .catch(() => live && setLogs([]));
    return () => {
      live = false;
    };
  }, [api, goal.id, goal.updated_at, logsOpen]);

  const fields = changedFields(goal, draft);
  const dirty = Object.keys(fields).length > 0;
  const draftError = goalDraftError(draft);
  const below = countDescendants(detail.goals, goal.id);

  async function run(action: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onSaved();
      if (done) show(done);
      return true;
    } catch (cause) {
      setError(toAppError(cause).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function changeProgress(input: { progress_pct?: number; status?: GoalStatus }) {
    const next = previewProgress(progress, input);
    const before = progress;
    setProgress({ status: next.status, progress_pct: next.progress_pct });
    void run(
      () => api.saveProgress(cell.id, { progress_pct: next.progress_pct, status: next.status }),
      next.notice ?? '저장했어요',
    ).then((ok) => {
      if (!ok) setProgress(before);
    });
  }

  function changePeriod(value: GoalPeriod | null) {
    const before = period;
    setPeriod(value);
    void run(() => api.setPeriod(cell.id, value), '저장했어요').then((ok) => {
      if (!ok) setPeriod(before);
    });
  }

  return (
    <div className="stack-lg">
      <div className="row">
        <span className="badge">{LEVEL_LABELS[goal.level]}</span>
        {goal.updated_by === 'ai_mcp' ? <span className="badge">AI 수정</span> : null}
      </div>

      <TextField
        label="목표"
        value={draft.title}
        maxLength={200}
        error={draft.title.trim() ? null : '목표를 입력해 주세요.'}
        onChange={(event) => setDraft({ ...draft, title: event.target.value })}
      />

      <section className="stack" aria-label="진행률">
        <div className="row spread">
          <strong>진행률 {progress.progress_pct}%</strong>
          {derived ? null : (
            <Button
              variant={progress.status === 'done' ? 'primary' : 'secondary'}
              block={false}
              aria-pressed={progress.status === 'done'}
              disabled={busy}
              onClick={() =>
                changeProgress({ status: progress.status === 'done' ? 'todo' : 'done' })
              }
            >
              완료 ✓
            </Button>
          )}
        </div>
        {derived ? (
          <p className="small muted">하위 목표 평균으로 계산돼요.</p>
        ) : (
          <>
            <input
              type="range"
              className="slider"
              min={0}
              max={100}
              step={1}
              aria-label="진행률"
              value={progress.progress_pct}
              disabled={busy}
              onChange={(event) =>
                setProgress({ ...progress, progress_pct: Number(event.target.value) })
              }
              onPointerUp={(event) =>
                changeProgress({ progress_pct: Number(event.currentTarget.value) })
              }
              onKeyUp={(event) =>
                changeProgress({ progress_pct: Number(event.currentTarget.value) })
              }
            />
            <div className="segmented" role="group" aria-label="상태">
              {STATUS_OPTIONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={progress.status === value}
                  disabled={busy}
                  onClick={() => changeProgress({ status: value })}
                >
                  {label}
                </button>
              ))}
            </div>
          </>
        )}
      </section>

      <div className="field">
        <label htmlFor="goal-memo" className="small muted">
          메모
        </label>
        <textarea
          id="goal-memo"
          className="input textarea"
          value={draft.memo}
          maxLength={5000}
          placeholder="메모를 남겨 보세요"
          onChange={(event) => setDraft({ ...draft, memo: event.target.value })}
        />
      </div>

      <div className="row">
        <div className="grow">
          <TextField
            label="기한"
            type="date"
            value={draft.target_date ?? ''}
            onChange={(event) => setDraft({ ...draft, target_date: event.target.value || null })}
          />
        </div>
        {draft.target_date ? (
          <button
            type="button"
            className="icon-btn"
            aria-label="기한 지우기"
            onClick={() => setDraft({ ...draft, target_date: null })}
          >
            ✕
          </button>
        ) : null}
      </div>

      <section className="stack" aria-label="기간">
        <span className="small muted">기간</span>
        <div className="chips" role="group" aria-label="기간">
          <button
            type="button"
            className="chip"
            aria-pressed={period === null}
            disabled={busy}
            onClick={() => changePeriod(null)}
          >
            정하지 않음
          </button>
          {PERIOD_OPTIONS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="chip"
              aria-pressed={period === value}
              disabled={busy}
              onClick={() => changePeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <details className="fold">
        <summary>색상</summary>
        <div className="swatches" role="group" aria-label="색상">
          <button
            type="button"
            className="swatch"
            aria-pressed={draft.color === null}
            onClick={() => setDraft({ ...draft, color: null })}
          >
            없음
          </button>
          {GOAL_COLORS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              className="swatch"
              style={{ background: value }}
              aria-label={label}
              aria-pressed={draft.color?.toLowerCase() === value.toLowerCase()}
              onClick={() => setDraft({ ...draft, color: value })}
            />
          ))}
        </div>
      </details>

      <details className="fold" onToggle={(event) => setLogsOpen(event.currentTarget.open)}>
        <summary>기록{logs ? ` (${logs.length})` : ''}</summary>
        {logs === null ? (
          <p className="small muted">불러오는 중…</p>
        ) : logs.length === 0 ? (
          <p className="small muted">아직 기록이 없어요. 진행률을 바꾸면 여기에 남아요.</p>
        ) : (
          <ul className="list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {logs.map((log) => (
              <li key={log.id} className="list-row">
                <div className="grow stack" style={{ gap: 2 }}>
                  <span>{describeLog(log)}</span>
                  {log.delta_note ? <span className="small muted">{log.delta_note}</span> : null}
                </div>
                <span className="caption">{formatRelativeTime(log.logged_at, new Date())}</span>
              </li>
            ))}
          </ul>
        )}
      </details>

      {error ? <ErrorBanner message={error} /> : null}
      <div className="stack">
        <Button
          busy={busy}
          disabled={!dirty || draftError !== null}
          onClick={() =>
            void run(() => api.saveGoal(detail.board.id, cell.id, fields), '저장했어요')
          }
        >
          저장
        </Button>
        {draftError ? (
          <p className="caption">{draftError}</p>
        ) : !dirty ? (
          <p className="caption">바꾼 내용이 있으면 저장할 수 있어요.</p>
        ) : null}
        {goal.level === 'core' ? null : (
          <Button variant="ghost" disabled={busy} onClick={() => setConfirmDelete(true)}>
            이 목표 삭제
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="이 목표를 삭제할까요?"
        message={
          below > 0
            ? `하위 목표 ${below}개도 함께 삭제됩니다. 되돌릴 수 없어요.`
            : '되돌릴 수 없어요.'
        }
        confirmLabel="삭제"
        danger
        busy={busy}
        error={error}
        onConfirm={() =>
          void run(() => api.deleteGoal(cell.id)).then((ok) => {
            if (ok) onClose();
          })
        }
        onClose={() => setConfirmDelete(false)}
      />
      {toast}
    </div>
  );
}

/** S-04: one goal at a time, on a sheet over the board. */
export function GoalSheet({ target, ...rest }: SheetProps & { target: SquareTarget | null }) {
  const title =
    target?.kind === 'edit'
      ? target.goal.title
      : target?.kind === 'add'
        ? `${LEVEL_LABELS[target.level]} 추가`
        : '아직 추가할 수 없어요';
  return (
    <Sheet open={target !== null} onClose={rest.onClose} title={title}>
      {target?.kind === 'edit' ? (
        <EditGoal key={target.goal.id} target={target} {...rest} />
      ) : target?.kind === 'add' ? (
        <AddGoal key={`${target.parentCellId}-${target.position}`} target={target} {...rest} />
      ) : target ? (
        <>
          <p className="muted">{target.reason}</p>
          <Button variant="secondary" onClick={rest.onClose}>
            확인
          </Button>
        </>
      ) : null}
    </Sheet>
  );
}
