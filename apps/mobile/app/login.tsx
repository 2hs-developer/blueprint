import { isValidEmail, spacing, toAppError } from '@blueprint/client';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { View, type TextInput } from 'react-native';
import { useAccount } from '../src/account';
import { safeNextPath } from '../src/guard';
import { extra, webLink } from '../src/lib/supabase';
import { LoadingScreen, OfflineBanner, Screen, SetupNeeded } from '../src/screen';
import { AppButton, Brand, ErrorBanner, Field, InfoBanner, LinkText, T, layout } from '../src/ui';

/** S-07L: one screen — brand line, email and password, one primary button. */
export default function LoginScreen() {
  const params = useLocalSearchParams<{ next?: string; reason?: string }>();
  return extra.startFlow ? (
    <Redirect href={{ pathname: '/start', params: { ...params, step: 'mailLogin' } }} />
  ) : (
    <OldLogin />
  );
}

function OldLogin() {
  const { api, status } = useAccount();
  const router = useRouter();
  const params = useLocalSearchParams<{ next?: string; reason?: string }>();
  const next = safeNextPath(params.next);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const passwordField = useRef<ComponentRef<typeof TextInput>>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    params.reason === 'expired' ? '로그인이 만료됐어요. 다시 로그인해 주세요.' : null,
  );

  useEffect(() => {
    if (status !== 'signed_in') return;
    // The home is already below: go back to it instead of opening it twice.
    if (next === '/') router.dismissTo('/');
    else router.replace(next);
  }, [status, next, router]);

  if (status === 'unconfigured') return <SetupNeeded />;
  if (status === 'loading' || status === 'signed_in') return <LoadingScreen />;

  const ready = email.length > 0 && password.length > 0;

  async function submit() {
    setTouched(true);
    if (!api || !isValidEmail(email) || !password) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.signIn(email, password);
      // The effect above moves on once the session is in place.
    } catch (cause) {
      setError(toAppError(cause).message);
      setBusy(false);
    }
  }

  async function sendReset() {
    setTouched(true);
    setError(null);
    if (!api || !isValidEmail(email)) {
      setError('비밀번호를 다시 정하려면 먼저 이메일 주소를 입력해 주세요.');
      return;
    }
    setBusy(true);
    try {
      await api.requestPasswordReset(email, webLink('/auth/confirm?mode=recovery'));
      setNotice('비밀번호를 다시 정하는 링크를 메일로 보냈어요. 메일함을 확인해 주세요.');
    } catch (cause) {
      setError(toAppError(cause).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen gap={spacing.lg} nav={<Brand />}>
      <View style={layout.gapMd}>
        <T size="title" accessibilityRole="header">
          생각을 구조로,{'\n'}목표를 실행으로
        </T>
        <T tone="muted">Blueprint와 함께 이어가는 계획</T>
      </View>
      <OfflineBanner />
      {notice ? <InfoBanner message={notice} /> : null}

      <View style={layout.gapMd}>
        <Field
          label="이메일"
          value={email}
          onChangeText={setEmail}
          onBlur={() => setTouched(true)}
          error={touched && !isValidEmail(email) ? '이메일 주소를 다시 확인해 주세요.' : null}
          placeholder="name@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          textContentType="emailAddress"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordField.current?.focus()}
        />
        <Field
          ref={passwordField}
          label="비밀번호"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {error ? <ErrorBanner message={error} /> : null}
        <AppButton label="로그인" busy={busy} disabled={!ready} onPress={() => void submit()} />
        {!ready ? (
          <T size="caption" tone="muted">
            이메일과 비밀번호를 입력하면 로그인할 수 있어요.
          </T>
        ) : null}
      </View>

      <View style={layout.centerItems}>
        <LinkText label="비밀번호를 잊었어요" disabled={busy} onPress={() => void sendReset()} />
        <View style={layout.row}>
          <T size="caption" tone="muted">
            계정이 없나요?
          </T>
          <LinkText label="회원가입" strong onPress={() => router.push('/signup')} />
        </View>
        <LinkText label="둘러보기로 먼저 볼게요" onPress={() => router.dismissTo('/')} />
      </View>

      <View style={[layout.bottom, layout.centerItems]}>
        <T size="caption" tone="muted" center>
          계속하면 약관 · 개인정보처리방침에 동의한 것으로 봅니다.
        </T>
        <View style={layout.row}>
          <LinkText small label="약관" onPress={() => router.push('/legal/terms')} />
          <LinkText small label="개인정보처리방침" onPress={() => router.push('/legal/privacy')} />
        </View>
      </View>
    </Screen>
  );
}
