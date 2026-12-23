'use client';

import { toAppError, type BoardsApi } from '@blueprint/client';
import type { Board } from '@blueprint/shared-types';
import { useEffect, useState } from 'react';
import { Button, ButtonLink, ConfirmDialog, ErrorBanner, Sheet, TextField } from './ui';

type Mode = 'menu' | 'rename' | 'duplicate' | 'delete';

/**
 * Board management (S-01 / S-03 `⋯`): rename, duplicate, archive or restore,
 * delete with a second confirmation. Hidden until asked for.
 */
export function BoardMenu({
  board,
  api,
  showSettings = false,
  onClose,
  onChanged,
  onDeleted,
  onDuplicated,
}: {
  /** The board the menu is open for; null closes it. */
  board: Board | null;
  api: BoardsApi | null;
  showSettings?: boolean;
  onClose(): void;
  /** Called after a change, with a short message for a toast. */
  onChanged(message: string): void;
  onDeleted(message: string): void;
  onDuplicated(newBoardId: string, message: string): void;
}) {
  const [mode, setMode] = useState<Mode>('menu');
  const [title, setTitle] = useState('');
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode('menu');
    setTitle(board?.title ?? '');
    setReset(false);
    setError(null);
    setBusy(false);
  }, [board]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(toAppError(cause).message);
    } finally {
      setBusy(false);
    }
  }

  if (!board || !api) return null;
  const trimmed = title.trim();

  return (
    <>
      <Sheet
        open={mode !== 'delete'}
        onClose={onClose}
        title={mode === 'menu' ? board.title : mode === 'rename' ? '이름 변경' : '보드 복제'}
      >
        {mode === 'menu' ? (
          <div className="stack">
            {error ? <ErrorBanner message={error} /> : null}
            <Button variant="secondary" onClick={() => setMode('rename')}>
              이름 변경
            </Button>
            <Button variant="secondary" onClick={() => setMode('duplicate')}>
              복제
            </Button>
            <Button
              variant="secondary"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await api.updateBoard(board.id, { is_archived: !board.is_archived });
                  onChanged(board.is_archived ? '보드를 복원했어요' : '보드를 보관했어요');
                })
              }
            >
              {board.is_archived ? '복원' : '보관'}
            </Button>
            {showSettings ? (
              <ButtonLink href="/settings" variant="secondary">
                설정
              </ButtonLink>
            ) : null}
            <Button variant="danger" onClick={() => setMode('delete')}>
              삭제
            </Button>
          </div>
        ) : mode === 'rename' ? (
          <form
            className="stack-lg"
            onSubmit={(event) => {
              event.preventDefault();
              if (!trimmed) return;
              void run(async () => {
                await api.updateBoard(board.id, { title: trimmed });
                onChanged('이름을 바꿨어요');
              });
            }}
          >
            <TextField
              label="보드 이름"
              value={title}
              maxLength={200}
              autoFocus
              onChange={(event) => setTitle(event.target.value)}
              error={trimmed ? null : '보드 이름을 입력해 주세요.'}
            />
            {error ? <ErrorBanner message={error} /> : null}
            <Button type="submit" busy={busy} disabled={!trimmed}>
              저장
            </Button>
          </form>
        ) : (
          <div className="stack-lg">
            <p className="muted">
              목표와 배치를 그대로 복사한 새 보드를 만들어요. 기록은 복사하지 않아요.
            </p>
            <label className="check">
              <input
                type="checkbox"
                checked={reset}
                onChange={(event) => setReset(event.target.checked)}
              />
              <span>진행률을 0%로 시작하기</span>
            </label>
            {error ? <ErrorBanner message={error} /> : null}
            <Button
              busy={busy}
              onClick={() =>
                void run(async () => {
                  const id = await api.duplicateBoard(board.id, {
                    title: `${board.title} (복사본)`.slice(0, 200),
                    resetProgress: reset,
                  });
                  onDuplicated(id, '보드를 복제했어요');
                })
              }
            >
              복제하기
            </Button>
          </div>
        )}
      </Sheet>
      <ConfirmDialog
        open={mode === 'delete'}
        title="이 보드를 삭제할까요?"
        message={`"${board.title}" 보드와 그 안의 목표·기록이 모두 지워져요. 되돌릴 수 없어요.`}
        confirmLabel="삭제"
        danger
        busy={busy}
        error={error}
        onConfirm={() =>
          void run(async () => {
            await api.deleteBoard(board.id);
            onDeleted('보드를 삭제했어요');
          })
        }
        onClose={() => setMode('menu')}
      />
    </>
  );
}
