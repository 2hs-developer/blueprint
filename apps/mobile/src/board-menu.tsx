import { COPY, TITLE_LIMITS, titleProblem, toAppError, type BoardsApi } from '@blueprint/client';
import type { Board } from '@blueprint/shared-types';
import { useState } from 'react';
import { SheetRow, useMounted } from './goal-sheet';
import { ConfirmDialog, Sheet, SheetContent } from './screen';
import { AppButton, Check, ErrorBanner, T, TitleField } from './ui';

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
  // What follows a change is for the screen that asked: not after leaving it.
  const mounted = useMounted();

  function go(next: Mode) {
    if (busy) return;
    setError(null);
    setMode(next);
  }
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
      setError(code === 'unknown' ? COPY.toast.saveFailed : message);
      setBusy(false);
    }
  }

  if (mode === 'delete') {
    return (
      <ConfirmDialog
        open
        title={COPY.boardMenu.removeTitle}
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
    const submit = () => {
      if (problem || busy) return;
      void run(
        () => api.updateBoard(board.id, { title: title.trim() }),
        () => onChanged(COPY.boardMenu.renamed),
      );
    };
    return (
      <Sheet open onClose={close} title={COPY.boardMenu.rename} onBack={() => go('menu')}>
        <SheetContent>
          <TitleField
            label={COPY.boardMenu.renameLabel}
            value={title}
            error={problem}
            maxLength={Math.max(TITLE_LIMITS.board, board.title.length) + 40}
            onChange={setTitle}
            onSubmit={submit}
          />
          {error ? <ErrorBanner message={error} /> : null}
          <AppButton
            label={COPY.common.save}
            busy={busy}
            disabled={problem !== null}
            onPress={submit}
          />
        </SheetContent>
      </Sheet>
    );
  }

  if (mode === 'duplicate') {
    return (
      <Sheet open onClose={close} title={COPY.boardMenu.duplicate} onBack={() => go('menu')}>
        <SheetContent>
          <T tone="muted">{COPY.boardMenu.duplicateHelp}</T>
          <Check label={COPY.boardMenu.duplicateReset} checked={reset} onChange={setReset} />
          {error ? <ErrorBanner message={error} /> : null}
          <AppButton
            label={COPY.boardMenu.duplicate}
            busy={busy}
            onPress={() =>
              void run(
                () =>
                  api.duplicateBoard(board.id, {
                    title: copyTitle(board.title),
                    resetProgress: reset,
                  }),
                onDuplicated,
              )
            }
          />
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={close} title={board.title}>
      {error ? <ErrorBanner message={error} /> : null}
      <SheetContent tight>
        <SheetRow label={COPY.boardMenu.rename} onPress={() => go('rename')} />
        <SheetRow label={COPY.boardMenu.duplicate} onPress={() => go('duplicate')} />
        <SheetRow
          label={board.is_archived ? COPY.boardMenu.restore : COPY.boardMenu.archive}
          arrow={false}
          disabled={busy}
          onPress={() =>
            void run(
              () => api.updateBoard(board.id, { is_archived: !board.is_archived }),
              () =>
                onChanged(
                  board.is_archived ? COPY.boardMenu.restoredToast : COPY.boardMenu.archivedToast,
                ),
            )
          }
        />
        <SheetRow danger label={COPY.boardMenu.remove} onPress={() => go('delete')} />
      </SheetContent>
    </Sheet>
  );
}
