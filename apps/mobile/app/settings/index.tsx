import {
  COPY,
  connectionGuide,
  describeScopes,
  formatRelativeTime,
  fontSize,
  labelFor,
  lineHeight,
  radius,
  signInWays,
  spacing,
  toAppError,
  type CreatedMcpToken,
  type McpTokenSummary,
} from '@blueprint/client';
import type { ThemeMode } from '@blueprint/shared-types';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { useAccount } from '../../src/account';
import { useRequireUser } from '../../src/guard';
import { extra } from '../../src/lib/supabase';
import { RightIcon } from '../../src/icons';
import { useOnline } from '../../src/lib/network';
import {
  ConfirmDialog,
  LoadNotice,
  LoadingScreen,
  QuietNav,
  Screen,
  Sheet,
  SheetContent,
  useToast,
} from '../../src/screen';
import { ReminderSettingsSection, useReminderSheets } from '../../src/reminders/settings';
import {
  AppButton,
  Badge,
  Card,
  Check,
  ErrorBanner,
  Field,
  List,
  MAX_FONT_SCALE,
  Row,
  SectionTitle,
  Segmented,
  Skeleton,
  T,
  layout,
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

  const reminders = useReminderSheets(show);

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

  if (!ready || !account.user) return <LoadingScreen />;
  const ways = signInWays(account.user);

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
      // Nothing under it stays: "back" must not show what was there.
      if (router.canDismiss()) router.dismissAll();
      router.replace('/');
    } catch (cause) {
      setActionError(toAppError(cause).message);
      setBusy(false);
    }
  }

  const { profile, user } = account;
  const now = new Date();

  const about = profile
    ? [
        labelFor('role', profile.role),
        labelFor('planning_style', profile.planning_style),
        labelFor('review_cadence', profile.review_cadence),
      ].join(' · ')
    : '아직 정하지 않았어요';
  const arrow = <RightIcon small color={colors.textMuted} />;
  const ask = (what: 'revoke' | 'signout') => {
    setActionError(null);
    setConfirm(what);
  };
  const fact = (name: string, value: string) => (
    <Row>
      <T tone="muted" style={layout.grow}>
        {name}
      </T>
      <T>{value}</T>
    </Row>
  );

  return (
    <Screen
      gap={spacing.lg}
      nav={<QuietNav onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))} />}
      overlay={
        <>
          <Sheet
            open={creating}
            onClose={closeCreate}
            title={created ? '토큰을 만들었어요' : '새 토큰 만들기'}
          >
            {created ? (
              <SheetContent>
                <T tone="muted">지금 복사해 두세요. 이 창을 닫으면 다시 볼 수 없어요.</T>
                <View style={[styles.tokenBox, { backgroundColor: colors.surfaceAlt }]}>
                  <Text
                    selectable
                    maxFontSizeMultiplier={MAX_FONT_SCALE}
                    accessibilityLabel="토큰"
                    style={[styles.token, { color: colors.text }]}
                  >
                    {created.token}
                  </Text>
                </View>
                <AppButton label="복사" onPress={() => void copyToken()} />
                <View style={layout.gapMd}>
                  <SectionTitle>연결 방법</SectionTitle>
                  {connectionGuide(extra.agentServerUrl || undefined).map((line) => (
                    <T key={line} size="caption" tone="muted">
                      {line}
                    </T>
                  ))}
                </View>
                <AppButton label="복사했어요 · 닫기" variant="ghost" onPress={closeCreate} />
              </SheetContent>
            ) : (
              <SheetContent>
                <Field
                  onSheet
                  label="어떤 AI에 쓸 토큰인가요?"
                  placeholder="예: Claude"
                  maxLength={60}
                  value={label}
                  hint="나중에 목록에서 알아볼 이름이에요."
                  returnKeyType="done"
                  onChangeText={setLabel}
                  onSubmitEditing={() => void createToken()}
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
              </SheetContent>
            )}
          </Sheet>

          <Sheet
            open={selected !== null && confirm !== 'revoke'}
            onClose={() => setSelected(null)}
            title={selected?.label ?? ''}
          >
            {selected ? (
              <SheetContent>
                <View>
                  {fact('권한', describeScopes(selected.scopes))}
                  {fact('마지막 사용', formatRelativeTime(selected.last_used_at, now))}
                  {fact('만든 날', new Date(selected.created_at).toLocaleDateString('ko-KR'))}
                </View>
                <AppButton label="토큰 지우기" variant="danger" onPress={() => ask('revoke')} />
              </SheetContent>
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
            message="이 기기에서 로그아웃해요. 계획은 계정에 그대로 남아 있어요."
            confirmLabel="로그아웃"
            busy={busy}
            error={actionError}
            onConfirm={() => void signOut()}
            onClose={() => setConfirm(null)}
          />
          {reminders.sheets}
          {toast}
        </>
      }
    >
      <T size="title" accessibilityRole="header" style={{ paddingTop: spacing.sm }}>
        설정
      </T>
      <LoadNotice onRetry={loadTokens} />

      <View style={layout.gapMd}>
        <SectionTitle>계정</SectionTitle>
        <List>
          <Row>
            <View style={layout.grow}>
              <T>{user.name || '이름 없음'}</T>
              <T size="caption" tone="muted">
                {user.email || COPY.socialAccount.noEmail}
              </T>
              {ways ? (
                <T size="caption" tone="muted">
                  {ways}
                </T>
              ) : null}
            </View>
            <AppButton label="로그아웃" variant="secondary" inline onPress={() => ask('signout')} />
          </Row>
          <Row label={`내 정보, ${about}`} onPress={() => router.push('/settings/profile')}>
            <View style={layout.grow}>
              <T>내 정보</T>
              <T size="caption" tone="muted">
                {about}
              </T>
            </View>
            {arrow}
          </Row>
          <Row
            label={COPY.deleteAccount.link}
            onPress={() => router.push('/settings/account/delete')}
          >
            <T style={layout.grow}>{COPY.deleteAccount.link}</T>
            {arrow}
          </Row>
        </List>
      </View>

      <View style={layout.gapMd}>
        <SectionTitle>외관</SectionTitle>
        <Segmented
          label="테마"
          options={THEME_OPTIONS}
          value={account.themeMode}
          onChange={(mode) => void changeTheme(mode)}
        />
      </View>

      <ReminderSettingsSection sheets={reminders} />

      <View style={layout.gapMd}>
        <SectionTitle>AI 연결</SectionTitle>
        <T size="caption" tone="muted">
          Claude 같은 AI가 내 계획을 읽고 고칠 수 있게 연결해요. 연결마다 토큰을 하나씩 만들어요.
        </T>
        {listError ? (
          online ? (
            <ErrorBanner message={listError} onRetry={() => void loadTokens()} />
          ) : null
        ) : tokens === null ? (
          <Skeleton height={64} />
        ) : tokens.length === 0 ? (
          <Card>
            <T tone="muted">아직 연결된 AI가 없어요. 토큰을 만들어 AI에 알려 주세요.</T>
          </Card>
        ) : (
          <List>
            {tokens.map((token) => {
              const used = `마지막 사용 ${formatRelativeTime(token.last_used_at, now)}`;
              const scopes = describeScopes(token.scopes);
              return (
                <Row
                  key={token.id}
                  label={`${token.label} 토큰, ${used}, ${scopes}`}
                  onPress={() => {
                    setActionError(null);
                    setSelected(token);
                  }}
                >
                  <View style={layout.grow}>
                    <T>{token.label}</T>
                    <T size="caption" tone="muted">
                      {used}
                    </T>
                  </View>
                  <Badge label={scopes} />
                  {arrow}
                </Row>
              );
            })}
          </List>
        )}
        <AppButton label="새 토큰 만들기" variant="secondary" onPress={() => setCreating(true)} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  tokenBox: { padding: spacing.md, borderRadius: radius.md },
  token: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    fontSize: fontSize.caption,
    lineHeight: fontSize.caption * lineHeight.body,
  },
});
