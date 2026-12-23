import { toAppError, type BoardsApi } from '@blueprint/client';
import type { Board } from '@blueprint/shared-types';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  AppButton,
  Check,
  ConfirmSheet,
  ErrorBanner,
  Field,
  List,
  ListRow,
  Sheet,
  T,
  layout,
} from './ui';

export type BoardMenuResult =
  | { kind: 'renamed' | 'archived' | 'restored' | 'deleted' }
  | { kind: 'duplicated'; boardId: string };

type Mode = 'menu' | 'rename' | 'duplicate' | 'delete';

const TITLE_MAX = 200;

/**
 * Board management behind `⋯` (S-01, S-03): rename, duplicate, archive or
 * restore, and delete with a second confirmation.
 */
export function BoardMenu({
  api,
  board,
  onClose,
  onDone,
  onSettings,
}: {
  api: BoardsApi | null;
  /** The board the menu is for; null keeps the menu closed. */
  board: Board | null;
  onClose: () => void;
  onDone: (result: BoardMenuResult) => void;
  /** Adds a "설정" row (board screen only). */
  onSettings?: () => void;
}) {
  const [mode, setMode] = useState<Mode>('menu');
  const [title, setTitle] = useState('');
  const [resetProgress, setResetProgress] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const boardId = board?.id;
  useEffect(() => {
    // A newly opened menu always starts from the list of actions.
    setMode('menu');
    setError(null);
    setBusy(false);
    setResetProgress(false);
  }, [boardId]);

  if (!board) return null;
  const current = board;

  function go(next: Mode) {
    setError(null);
    if (next === 'rename') setTitle(current.title);
    setMode(next);
  }

  async function run(action: () => Promise<BoardMenuResult>) {
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await action());
    } catch (cause) {
      setError(toAppError(cause).message);
    } finally {
      setBusy(false);
    }
  }

  const rename = () =>
    run(async () => {
      await api!.updateBoard(current.id, { title: title.trim() });
      return { kind: 'renamed' };
    });
  const duplicate = () =>
    run(async () => ({
      kind: 'duplicated',
      boardId: await api!.duplicateBoard(current.id, { resetProgress }),
    }));
  const toggleArchive = () =>
    run(async () => {
      await api!.updateBoard(current.id, { is_archived: !current.is_archived });
      return { kind: current.is_archived ? 'restored' : 'archived' };
    });
  const remove = () =>
    run(async () => {
      await api!.deleteBoard(current.id);
      return { kind: 'deleted' };
    });

  const titleError =
    title.trim().length === 0
      ? '보드 이름을 입력해 주세요.'
      : title.trim().length > TITLE_MAX
        ? `보드 이름은 ${TITLE_MAX}자까지 적을 수 있어요.`
        : null;

  return (
    <>
      <Sheet
        open={mode !== 'delete'}
        onClose={onClose}
        title={mode === 'rename' ? '이름 변경' : mode === 'duplicate' ? '보드 복제' : current.title}
      >
        {mode === 'menu' ? (
          <>
            {error ? <ErrorBanner message={error} /> : null}
            <List>
              <ListRow first onPress={() => go('rename')} accessibilityLabel="이름 변경">
                <T bold style={layout.grow}>
                  이름 변경
                </T>
                <T tone="muted">›</T>
              </ListRow>
              <ListRow onPress={() => go('duplicate')} accessibilityLabel="복제">
                <T bold style={layout.grow}>
                  복제
                </T>
                <T tone="muted">›</T>
              </ListRow>
              <ListRow
                onPress={() => void toggleArchive()}
                accessibilityLabel={current.is_archived ? '복원' : '보관'}
              >
                <View style={layout.grow}>
                  <T bold>{current.is_archived ? '복원' : '보관'}</T>
                  <T size="small" tone="muted">
                    {current.is_archived
                      ? '다시 목록에 보여요.'
                      : '목록에서 숨겨요. 언제든 복원할 수 있어요.'}
                  </T>
                </View>
              </ListRow>
              {onSettings ? (
                <ListRow onPress={onSettings} accessibilityLabel="설정">
                  <T bold style={layout.grow}>
                    설정
                  </T>
                  <T tone="muted">›</T>
                </ListRow>
              ) : null}
              <ListRow onPress={() => go('delete')} accessibilityLabel="삭제">
                <T bold tone="danger" style={layout.grow}>
                  삭제
                </T>
              </ListRow>
            </List>
            <AppButton label="닫기" variant="ghost" disabled={busy} onPress={onClose} />
          </>
        ) : mode === 'rename' ? (
          <>
            <Field
              label="보드 이름"
              value={title}
              maxLength={TITLE_MAX}
              autoFocus
              error={title === current.title ? null : titleError}
              onChangeText={setTitle}
              returnKeyType="done"
            />
            {error ? <ErrorBanner message={error} onRetry={() => void rename()} /> : null}
            <View style={layout.gapMd}>
              <AppButton
                label="저장"
                busy={busy}
                disabled={titleError !== null || title.trim() === current.title}
                onPress={() => void rename()}
              />
              <AppButton label="취소" variant="ghost" onPress={() => go('menu')} />
            </View>
          </>
        ) : (
          <>
            <T tone="muted">목표와 구성을 그대로 담은 새 보드를 만들어요.</T>
            <Check
              label="진행률을 0%로 시작하기"
              checked={resetProgress}
              onChange={setResetProgress}
            />
            {error ? <ErrorBanner message={error} onRetry={() => void duplicate()} /> : null}
            <View style={layout.gapMd}>
              <AppButton label="복제" busy={busy} onPress={() => void duplicate()} />
              <AppButton label="취소" variant="ghost" onPress={() => go('menu')} />
            </View>
          </>
        )}
      </Sheet>
      <ConfirmSheet
        open={mode === 'delete'}
        title="이 보드를 삭제할까요?"
        message={`"${current.title}" 보드와 그 안의 목표가 모두 지워져요. 되돌릴 수 없어요.`}
        confirmLabel="삭제"
        danger
        busy={busy}
        error={error}
        onConfirm={() => void remove()}
        onClose={() => go('menu')}
      />
    </>
  );
}
