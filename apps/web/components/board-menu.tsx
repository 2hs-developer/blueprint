'use client';

import {
  COPY,
  START_COPY,
  TITLE_LIMITS,
  titleProblem,
  toAppError,
  type BoardsApi,
} from '@blueprint/client';
import type { Board } from '@blueprint/shared-types';
import { useEffect, useRef, useState } from 'react';
import { OnlineOnly } from './goal-sheet';
import { RightIcon } from './icons';
import { MANAGE_WORDS } from './plan/manage-words';
import { Button, ConfirmDialog, ErrorBanner, Sheet, TitleField } from './ui';

type Mode = 'menu' | 'rename' | 'duplicate' | 'delete';

interface BoardMenuProps {
  board: Board;
  api: BoardsApi;
  onClose(): void;
  /** Called after a change, with a short message for a toast. */
  onChanged(message: string): void;
  onDeleted(): void;
  onDuplicated(newBoardId: string): void;
}

/** The name of a copy, within the length a board title may have. */
function copyTitle(title: string): string {
  const copy = `${title} 복사본`;
  return copy.length <= TITLE_LIMITS.board ? copy : title;
}

/**
 * Board management (S-03 `⋯`): rename, duplicate, archive or restore, delete
 * with a second confirmation. Render it only while it is open.
 */
export function BoardMenu({
  board,
  api,
  onClose,
  onChanged,
  onDeleted,
  onDuplicated,
}: BoardMenuProps) {
  const [mode, setMode] = useState<Mode>('menu');
  const [title, setTitle] = useState(board.title);
  const [reset, setReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const problem = titleProblem('board', title, board.title);

  function go(next: Mode) {
    setError(null);
    setMode(next);
  }

  // What follows a change is for the screen that asked: not after leaving it.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  /** Nothing closes the menu while its change is being carried out. */
  const close = () => !busy && onClose();

  async function run<T>(action: () => Promise<T>, then: (result: T) => void) {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (mounted.current) then(result);
    } catch (cause) {
      const { code, message } = toAppError(cause);
      setError(
        code === 'unknown'
          ? COPY.toast.saveFailed
          : code === 'too_many_boards'
            ? START_COPY.notPlaced.planLimit
            : message,
      );
      setBusy(false);
    }
  }

  if (mode === 'delete') {
    return (
      <ConfirmDialog
        open
        title={MANAGE_WORDS.removeTitle}
        message={COPY.boardMenu.removeHelp}
        confirmLabel={COPY.boardMenu.remove}
        danger
        busy={busy}
        error={error}
        onConfirm={() => void run(() => api.deleteBoard(board.id), onDeleted)}
        onClose={() => go('menu')}
      />
    );
  }

  if (mode === 'rename') {
    return (
      <Sheet open onClose={close} title={COPY.boardMenu.rename} onBack={() => !busy && go('menu')}>
        <form
          className="sheet-content"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (problem) return;
            void run(
              () => api.updateBoard(board.id, { title: title.trim() }),
              () => onChanged(COPY.boardMenu.renamed),
            );
          }}
        >
          <TitleField
            label={MANAGE_WORDS.renameLabel}
            value={title}
            data-autofocus
            error={problem}
            maxLength={Math.max(TITLE_LIMITS.board, board.title.length) + 40}
            onChange={setTitle}
          />
          {error ? <ErrorBanner message={error} /> : null}
          <Button type="submit" busy={busy} disabled={problem !== null}>
            {COPY.common.save}
          </Button>
        </form>
      </Sheet>
    );
  }

  if (mode === 'duplicate') {
    return (
      <Sheet
        open
        onClose={close}
        title={COPY.boardMenu.duplicate}
        onBack={() => !busy && go('menu')}
      >
        <div className="sheet-content">
          <p className="muted">{MANAGE_WORDS.duplicateHelp}</p>
          <label className="check">
            <input
              type="checkbox"
              checked={reset}
              onChange={(event) => setReset(event.target.checked)}
            />
            <span>{COPY.boardMenu.duplicateReset}</span>
          </label>
          {error ? <ErrorBanner message={error} /> : null}
          <Button
            busy={busy}
            onClick={() =>
              void run(
                () =>
                  api.duplicateBoard(board.id, {
                    title: copyTitle(board.title),
                    resetProgress: reset,
                  }),
                onDuplicated,
              )
            }
          >
            {COPY.boardMenu.duplicate}
          </Button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={close} title={board.title}>
      {error ? <ErrorBanner message={error} /> : null}
      <OnlineOnly>
        <ul className="sheet-content is-tight">
          <li>
            <button type="button" className="sheet-row" onClick={() => go('rename')}>
              <span>{COPY.boardMenu.rename}</span>
              <span className="value">
                <RightIcon small />
              </span>
            </button>
          </li>
          <li>
            <button type="button" className="sheet-row" onClick={() => go('duplicate')}>
              <span>{COPY.boardMenu.duplicate}</span>
              <span className="value">
                <RightIcon small />
              </span>
            </button>
          </li>
          <li>
            <button
              type="button"
              className="sheet-row"
              disabled={busy}
              onClick={() =>
                void run(
                  () => api.updateBoard(board.id, { is_archived: !board.is_archived }),
                  () =>
                    onChanged(
                      board.is_archived
                        ? COPY.boardMenu.restoredToast
                        : COPY.boardMenu.archivedToast,
                    ),
                )
              }
            >
              {board.is_archived ? COPY.boardMenu.restore : COPY.boardMenu.archive}
            </button>
          </li>
          <li>
            <button type="button" className="sheet-row is-danger" onClick={() => go('delete')}>
              {COPY.boardMenu.remove}
            </button>
          </li>
        </ul>
      </OnlineOnly>
    </Sheet>
  );
}
