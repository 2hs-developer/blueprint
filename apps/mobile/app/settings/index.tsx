import {
  connectionGuide,
  describeScopes,
  formatRelativeTime,
  labelFor,
  toAppError,
  type CreatedMcpToken,
  type McpTokenSummary,
} from '@blueprint/client';
import type { ThemeMode } from '@blueprint/shared-types';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../../src/account';
import { useRequireUser } from '../../src/guard';
import { extra } from '../../src/lib/supabase';
import {
  AppButton,
  Badge,
  Card,
  Check,
  ConfirmSheet,
  ErrorBanner,
  Field,
  Header,
  List,
  ListRow,
  LoadingScreen,
  Screen,
  Segmented,
  Sheet,
  T,
  layout,
  useToast,
} from '../../src/ui';

const THEME_OPTIONS = [
  ['system', '시스템'],
  ['light', '라이트'],
  ['dark', '다크'],
] as const satisfies readonly (readonly [ThemeMode, string])[];

/** S-06 (Phase 1 part): account, my info, theme, AI connections (tokens). */
export default function SettingsScreen() {
  const ready = useRequireUser();
  const account = useAccount();
  const router = useRouter();
  const { toast, show } = useToast();
  const { api, colors } = account;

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

  const loadTokens = useCallback(async () => {
    if (!api) return;
    setListError(null);
    try {
      setTokens(await api.listTokens());
    } catch (cause) {
      setListError(toAppError(cause).message);
    }
  }, [api]);

  useEffect(() => {
    if (ready) void loadTokens();
  }, [ready, loadTokens]);

  if (!ready || !account.user) return <LoadingScreen />;

  async function changeTheme(mode: ThemeMode) {
    try {
      await account.setThemeMode(mode);
    } catch {
      show('테마는 바꿨지만 계정에 저장하지 못했어요');
    }
  }

  async function createToken() {
    if (!api || !label.trim()) return;
    setBusy(true);
    setActionError(null);
    try {
      setCreated(await api.createToken(label, readOnly ? ['read'] : ['read', 'write']));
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
      await Clipboard.setStringAsync(created.token);
      show('복사했어요');
    } catch {
      show('복사하지 못했어요. 길게 눌러 직접 복사해 주세요');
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

  return (
    <>
      <Screen>
        <Header title="설정" onBack={() => router.back()} />

        <View style={layout.gapMd}>
          <T size="section" accessibilityRole="header">
            계정
          </T>
          <List>
            <ListRow first>
              <View style={layout.grow}>
                <T bold>{user.name || '이름 없음'}</T>
                <T size="small" tone="muted">
                  {user.email}
                </T>
              </View>
              <AppButton
                label="로그아웃"
                variant="secondary"
                inline
                onPress={() => setConfirm('signout')}
              />
            </ListRow>
            <ListRow onPress={() => router.push('/settings/profile')} accessibilityLabel="내 정보">
              <View style={layout.grow}>
                <T bold>내 정보</T>
                <T size="small" tone="muted">
                  {profile
                    ? [
                        labelFor('role', profile.role),
                        labelFor('planning_style', profile.planning_style),
                        labelFor('review_cadence', profile.review_cadence),
                      ].join(' · ')
                    : '아직 정하지 않았어요'}
                </T>
              </View>
              <T tone="muted">›</T>
            </ListRow>
          </List>
        </View>

        <View style={layout.gapMd}>
          <T size="section" accessibilityRole="header">
            외관
          </T>
          <Segmented
            label="테마"
            options={THEME_OPTIONS}
            value={account.themeMode}
            onChange={(mode) => void changeTheme(mode)}
          />
        </View>

        <View style={layout.gapMd}>
          <T size="section" accessibilityRole="header">
            AI 연결
          </T>
          <T size="small" tone="muted">
            Claude 같은 AI가 내 계획을 읽고 고칠 수 있게 연결해요. 연결마다 토큰을 하나씩 만들어요.
          </T>
          {listError ? (
            <ErrorBanner message={listError} onRetry={() => void loadTokens()} />
          ) : tokens === null ? (
            <Card>
              <T tone="muted">불러오는 중…</T>
            </Card>
          ) : tokens.length === 0 ? (
            <Card>
              <T tone="muted">아직 연결된 AI가 없어요. 토큰을 만들어 AI에 알려 주세요.</T>
            </Card>
          ) : (
            <List>
              {tokens.map((token, index) => (
                <ListRow
                  key={token.id}
                  first={index === 0}
                  accessibilityLabel={`${token.label} 토큰`}
                  onPress={() => {
                    setActionError(null);
                    setSelected(token);
                  }}
                >
                  <View style={layout.grow}>
                    <T bold>{token.label}</T>
                    <T size="small" tone="muted">
                      마지막 사용 {formatRelativeTime(token.last_used_at, now)}
                    </T>
                  </View>
                  <Badge label={describeScopes(token.scopes)} />
                  <T tone="muted">›</T>
                </ListRow>
              ))}
            </List>
          )}
          <AppButton
            label="＋ 새 토큰 만들기"
            variant="secondary"
            onPress={() => setCreating(true)}
          />
        </View>
      </Screen>

      <Sheet
        open={creating}
        onClose={closeCreate}
        title={created ? '토큰을 만들었어요' : '새 토큰 만들기'}
      >
        {created ? (
          <>
            <T tone="muted">지금 복사해 두세요. 이 창을 닫으면 다시 볼 수 없어요.</T>
            <View
              style={[
                styles.tokenBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text
                selectable
                accessibilityLabel="토큰"
                style={[styles.token, { color: colors.text }]}
              >
                {created.token}
              </Text>
            </View>
            <AppButton label="복사" onPress={() => void copyToken()} />
            <View style={layout.gapSm}>
              <T size="section">연결 방법</T>
              {connectionGuide(extra.agentServerUrl || undefined).map((line) => (
                <T key={line} size="small" tone="muted" selectable>
                  {line}
                </T>
              ))}
            </View>
            <AppButton label="복사했어요 · 닫기" variant="ghost" onPress={closeCreate} />
          </>
        ) : (
          <>
            <Field
              label="어떤 AI에 쓸 토큰인가요?"
              placeholder="예: Claude"
              maxLength={60}
              value={label}
              hint="나중에 목록에서 알아볼 이름이에요."
              onChangeText={setLabel}
            />
            <Check
              label="읽기 전용으로 만들기 (AI가 계획을 고칠 수 없어요)"
              checked={readOnly}
              onChange={setReadOnly}
            />
            {actionError ? <ErrorBanner message={actionError} /> : null}
            <AppButton
              label="토큰 만들기"
              busy={busy}
              disabled={!label.trim()}
              onPress={() => void createToken()}
            />
          </>
        )}
      </Sheet>

      <Sheet
        open={selected !== null && confirm !== 'revoke'}
        onClose={() => setSelected(null)}
        title={selected?.label ?? ''}
      >
        {selected ? (
          <>
            <List>
              <ListRow first>
                <T tone="muted" style={layout.grow}>
                  권한
                </T>
                <T>{describeScopes(selected.scopes)}</T>
              </ListRow>
              <ListRow>
                <T tone="muted" style={layout.grow}>
                  마지막 사용
                </T>
                <T>{formatRelativeTime(selected.last_used_at, now)}</T>
              </ListRow>
              <ListRow>
                <T tone="muted" style={layout.grow}>
                  만든 날
                </T>
                <T>{new Date(selected.created_at).toLocaleDateString('ko-KR')}</T>
              </ListRow>
            </List>
            <AppButton label="토큰 지우기" variant="danger" onPress={() => setConfirm('revoke')} />
          </>
        ) : null}
      </Sheet>

      <ConfirmSheet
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
      <ConfirmSheet
        open={confirm === 'signout'}
        title="로그아웃할까요?"
        message="이 기기에서 로그아웃해요. 계획은 계정에 그대로 남아 있어요."
        confirmLabel="로그아웃"
        busy={busy}
        error={actionError}
        onConfirm={() => void signOut()}
        onClose={() => setConfirm(null)}
      />
      {toast}
    </>
  );
}

const styles = StyleSheet.create({
  tokenBox: { padding: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed' },
  token: { fontFamily: 'monospace', fontSize: 13, lineHeight: 19 },
});
