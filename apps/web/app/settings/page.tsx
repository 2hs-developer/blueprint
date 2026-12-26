'use client';

import {
  COPY,
  connectionGuide,
  describeLogoutLoss,
  describeScopes,
  formatRelativeTime,
  labelFor,
  signInWays,
  toAppError,
  type CreatedMcpToken,
  type McpTokenSummary,
} from '@blueprint/client';
import type { ThemeMode } from '@blueprint/shared-types';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { recountWaiting, syncNow, useOfflineStatus } from '../../lib/offline';
import { useAccount, useRequireUser } from '../../components/account';
import { RightIcon } from '../../components/icons';
import {
  Button,
  ConfirmDialog,
  ErrorBanner,
  Header,
  LoadingScreen,
  LoadNotice,
  Sheet,
  TextField,
  useOnline,
  useToast,
} from '../../components/ui';

const THEME_LABELS: [ThemeMode, string][] = [
  ['system', '시스템'],
  ['light', '라이트'],
  ['dark', '다크'],
];

const AGENT_SERVER = process.env.NEXT_PUBLIC_AGENT_SERVER_URL || undefined;

/** S-06 (Phase 1 part): account, my info, theme, AI connections (tokens). */
export default function SettingsPage() {
  const ready = useRequireUser();
  const account = useAccount();
  const router = useRouter();
  const { toast, show } = useToast();
  const { api } = account;

  const [tokens, setTokens] = useState<McpTokenSummary[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState('Claude');
  const [readOnly, setReadOnly] = useState(false);
  const [created, setCreated] = useState<CreatedMcpToken | null>(null);
  const [selected, setSelected] = useState<McpTokenSummary | null>(null);
  const [confirm, setConfirm] = useState<'revoke' | 'signout' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  /** The newest list wins: an older one may still hold a removed token. */
  const run = useRef(0);
  const loadTokens = useCallback(async () => {
    if (!api) return;
    run.current += 1;
    const mine = run.current;
    setListError(null);
    try {
      const list = await api.listTokens();
      if (mine === run.current) setTokens(list);
    } catch (cause) {
      if (mine === run.current) setListError(toAppError(cause).message);
    }
  }, [api]);

  // Also when the connection returns.
  const online = useOnline();
  useEffect(() => {
    if (ready && online) void loadTokens();
  }, [ready, online, loadTokens]);

  /** Changes that signing out would lose. */
  const loss = describeLogoutLoss(useOfflineStatus()?.waiting ?? 0);

  if (!ready || !account.user) return <LoadingScreen />;

  async function changeTheme(mode: ThemeMode) {
    try {
      await account.setThemeMode(mode);
    } catch {
      show('테마는 바꿨지만 계정에 저장하지 못했어요');
    }
  }

  async function createToken(event: FormEvent) {
    event.preventDefault();
    if (!api || !label.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      const token = await api.createToken(label, readOnly ? ['read'] : ['read', 'write']);
      setCreated(token);
      void loadTokens();
    } catch (cause) {
      const appError = toAppError(cause);
      setActionError(
        appError.code === 'unknown'
          ? '토큰을 만들지 못했어요. 다시 시도해 주세요.'
          : appError.message,
      );
    } finally {
      setBusy(false);
    }
  }

  function closeCreate() {
    // The raw token lives only in this state; closing forgets it for good.
    setCreating(false);
    setCreated(null);
    setActionError(null);
    setLabel('Claude');
    setReadOnly(false);
  }

  async function copyToken() {
    if (!created) return;
    try {
      await navigator.clipboard.writeText(created.token);
      show('복사했어요');
    } catch {
      show('복사하지 못했어요. 직접 선택해 복사해 주세요');
    }
  }

  async function revoke() {
    if (!api || !selected) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.revokeToken(selected.id);
      setConfirm(null);
      setSelected(null);
      show('토큰을 지웠어요');
      void loadTokens();
    } catch (cause) {
      setActionError(toAppError(cause).message);
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    setActionError(null);
    try {
      await account.signOut();
      router.replace('/');
    } catch (cause) {
      setActionError(toAppError(cause).message);
      setBusy(false);
    }
  }

  const { profile, user } = account;
  const now = new Date();
  const ways = signInWays(user);

  return (
    <main className="screen">
      <Header title="설정" backHref="/" />
      <LoadNotice onRetry={loadTokens} />

      <section className="stack" aria-labelledby="s-account">
        <h2 id="s-account" className="section-title">
          계정
        </h2>
        <div className="list">
          <div className="list-row">
            <span className="grow">
              <strong>{user.name || '이름 없음'}</strong>
              <br />
              <span className="small muted">{user.email || COPY.socialAccount.noEmail}</span>
              {ways ? (
                <>
                  <br />
                  <span className="small muted">{ways}</span>
                </>
              ) : null}
            </span>
            <Button
              variant="secondary"
              block={false}
              onClick={() => {
                // Another tab may have changes waiting that this one does not know.
                void recountWaiting().then(() => {
                  void syncNow();
                  setConfirm('signout');
                });
              }}
            >
              로그아웃
            </Button>
          </div>
          <Link className="list-row" href="/settings/profile">
            <span className="grow">
              <strong>내 정보</strong>
              <br />
              <span className="small muted">
                {profile
                  ? [
                      labelFor('role', profile.role),
                      labelFor('planning_style', profile.planning_style),
                      labelFor('review_cadence', profile.review_cadence),
                    ].join(' · ')
                  : '아직 정하지 않았어요'}
              </span>
            </span>
            <span className="chevron">
              <RightIcon small />
            </span>
          </Link>
          <Link className="list-row" href="/settings/account/delete">
            <span className="grow">{COPY.deleteAccount.link}</span>
            <span className="chevron">
              <RightIcon small />
            </span>
          </Link>
        </div>
      </section>

      <section className="stack" aria-labelledby="s-theme">
        <h2 id="s-theme" className="section-title">
          외관
        </h2>
        <div className="segmented" role="radiogroup" aria-label="테마">
          {THEME_LABELS.map(([mode, text]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={account.themeMode === mode}
              onClick={() => void changeTheme(mode)}
            >
              {text}
            </button>
          ))}
        </div>
      </section>

      <section className="stack" aria-labelledby="s-ai">
        <h2 id="s-ai" className="section-title">
          AI 연결
        </h2>
        <p className="small muted">
          Claude 같은 AI가 내 계획을 읽고 고칠 수 있게 연결해요. 연결마다 토큰을 하나씩 만들어요.
        </p>
        {listError ? (
          online ? (
            <ErrorBanner message={listError} onRetry={() => void loadTokens()} />
          ) : null
        ) : tokens === null ? (
          <div className="skeleton" style={{ height: 64 }} />
        ) : tokens.length === 0 ? (
          <div className="card">
            <p className="muted">아직 연결된 AI가 없어요. 토큰을 만들어 AI에 알려 주세요.</p>
          </div>
        ) : (
          <div className="list">
            {tokens.map((token) => (
              <button
                key={token.id}
                type="button"
                className="list-row"
                onClick={() => {
                  setActionError(null);
                  setSelected(token);
                }}
              >
                <span className="grow">
                  <strong>{token.label}</strong>
                  <br />
                  <span className="small muted">
                    마지막 사용 {formatRelativeTime(token.last_used_at, now)}
                  </span>
                </span>
                <span className="badge">{describeScopes(token.scopes)}</span>
                <span className="chevron">
                  <RightIcon small />
                </span>
              </button>
            ))}
          </div>
        )}
        <Button variant="secondary" onClick={() => setCreating(true)}>
          새 토큰 만들기
        </Button>
      </section>

      <Sheet
        open={creating}
        onClose={closeCreate}
        title={created ? '토큰을 만들었어요' : '새 토큰 만들기'}
      >
        {created ? (
          <div className="sheet-content">
            <p className="muted">
              지금 복사해 두세요. <strong>이 창을 닫으면 다시 볼 수 없어요.</strong>
            </p>
            <div className="token-box" aria-label="토큰">
              {created.token}
            </div>
            <Button onClick={() => void copyToken()}>복사</Button>
            <div className="stack">
              <h3 className="section-title">연결 방법</h3>
              {connectionGuide(AGENT_SERVER).map((line) => (
                <p key={line} className="small muted" style={{ wordBreak: 'break-all' }}>
                  {line}
                </p>
              ))}
            </div>
            <Button variant="ghost" onClick={closeCreate}>
              복사했어요 · 닫기
            </Button>
          </div>
        ) : (
          <form className="sheet-content" onSubmit={(event) => void createToken(event)}>
            <TextField
              label="어떤 AI에 쓸 토큰인가요?"
              placeholder="예: Claude"
              maxLength={60}
              value={label}
              hint="나중에 목록에서 알아볼 이름이에요."
              onChange={(event) => setLabel(event.target.value)}
            />
            <label className="check">
              <input
                type="checkbox"
                checked={readOnly}
                onChange={(event) => setReadOnly(event.target.checked)}
              />
              <span>읽기 전용으로 만들기 (AI가 계획을 고칠 수 없어요)</span>
            </label>
            {actionError ? <ErrorBanner message={actionError} /> : null}
            <Button type="submit" busy={busy} disabled={!label.trim()}>
              토큰 만들기
            </Button>
          </form>
        )}
      </Sheet>

      <Sheet
        open={selected !== null && confirm !== 'revoke'}
        onClose={() => setSelected(null)}
        title={selected?.label ?? ''}
      >
        {selected ? (
          <div className="sheet-content">
            <div className="list">
              <div className="list-row spread">
                <span className="muted">권한</span>
                <span>{describeScopes(selected.scopes)}</span>
              </div>
              <div className="list-row spread">
                <span className="muted">마지막 사용</span>
                <span>{formatRelativeTime(selected.last_used_at, now)}</span>
              </div>
              <div className="list-row spread">
                <span className="muted">만든 날</span>
                <span>{new Date(selected.created_at).toLocaleDateString('ko-KR')}</span>
              </div>
            </div>
            <Button variant="danger" onClick={() => setConfirm('revoke')}>
              토큰 지우기
            </Button>
          </div>
        ) : null}
      </Sheet>

      <ConfirmDialog
        open={confirm === 'revoke'}
        title="이 토큰을 지울까요?"
        message={`"${selected?.label ?? ''}" 토큰을 쓰던 AI는 바로 연결이 끊겨요. 되돌릴 수 없어요.`}
        confirmLabel="지우기"
        danger
        busy={busy}
        error={actionError}
        onConfirm={() => void revoke()}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'signout'}
        title="로그아웃할까요?"
        message={loss ?? '이 기기에서 로그아웃해요. 계획은 계정에 그대로 남아 있어요.'}
        confirmLabel="로그아웃"
        cancelLabel={loss ? COPY.offline.keepSignedIn : undefined}
        keep={loss !== null}
        busy={busy}
        error={actionError}
        onConfirm={() => void signOut()}
        onClose={() => setConfirm(null)}
      />
      {toast}
    </main>
  );
}
