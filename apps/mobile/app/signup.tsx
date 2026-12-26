import {
  NO_CONSENTS,
  SIGNUP_STEPS,
  agreeAll,
  allAgreed,
  answerStep,
  currentStep,
  foldedSteps,
  isComplete,
  reopenStep,
  signupBlocker,
  signupFieldError,
  spacing,
  startFlow,
  toAppError,
  type AppErrorCode,
  type Consents,
  type SignupStep,
} from '@blueprint/client';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View, type TextInputProps } from 'react-native';
import { useAccount } from '../src/account';
import { extra, webLink } from '../src/lib/supabase';
import { LoadingScreen, OfflineBanner, QuietNav, Screen, SetupNeeded } from '../src/screen';
import {
  AppButton,
  Card,
  Check,
  Chip,
  ErrorBanner,
  Field,
  InfoBanner,
  LinkText,
  ProgressBar,
  T,
  layout,
} from '../src/ui';

const FIELDS: Record<
  SignupStep,
  { question: string; label: string; placeholder: string; hint: string; input: TextInputProps }
> = {
  email: {
    question: '어떤 이메일로 시작할까요?',
    label: '이메일 주소',
    placeholder: 'name@example.com',
    hint: '이 주소로 확인 메일을 보내요.',
    input: {
      keyboardType: 'email-address',
      autoCapitalize: 'none',
      autoCorrect: false,
      autoComplete: 'email',
      textContentType: 'emailAddress',
    },
  },
  name: {
    question: '어떻게 불러 드릴까요?',
    label: '이름',
    placeholder: '홍길동',
    hint: '앱 안에서만 보여요.',
    input: { autoComplete: 'name', textContentType: 'name' },
  },
  password: {
    question: '비밀번호를 정해 주세요',
    label: '비밀번호',
    placeholder: '8자 이상',
    hint: '8자 이상으로 정해 주세요.',
    input: {
      secureTextEntry: true,
      autoCapitalize: 'none',
      autoComplete: 'new-password',
      textContentType: 'newPassword',
    },
  },
};

const RESEND_SECONDS = 60;

/** S-07S: email -> name -> password -> terms, opened one by one on one screen. */
export default function SignupScreen() {
  return extra.startFlow ? (
    <Redirect href={{ pathname: '/start', params: { step: 'mailJoin' } }} />
  ) : (
    <OldSignup />
  );
}

function OldSignup() {
  const { api, status } = useAccount();
  const router = useRouter();
  const [flow, setFlow] = useState(() => startFlow(SIGNUP_STEPS));
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [consents, setConsents] = useState<Consents>(NO_CONSENTS);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: AppErrorCode; message: string } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'signed_in') router.dismissTo('/');
  }, [status, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (status === 'unconfigured') return <SetupNeeded />;
  if (status === 'loading' || status === 'signed_in') return <LoadingScreen />;

  const step = currentStep(flow);
  const total = SIGNUP_STEPS.length + 1;
  const position = Math.min(flow.index + 1, total);
  const blocker = signupBlocker(flow, consents);
  const fail = (cause: unknown) => {
    const appError = toAppError(cause);
    setError({ code: appError.code, message: appError.message });
  };

  function open(target: SignupStep) {
    setFlow((current) => reopenStep(current, target));
    setDraft(flow.answers[target] ?? '');
    setFieldError(null);
  }

  function next() {
    if (!step) return;
    const problem = signupFieldError(step, draft);
    if (problem) {
      setFieldError(problem);
      return;
    }
    const updated = answerStep(flow, step, step === 'password' ? draft : draft.trim());
    setFlow(updated);
    const following = currentStep(updated);
    setDraft(following ? (updated.answers[following] ?? '') : '');
    setFieldError(null);
  }

  async function signUp() {
    if (!api || blocker) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api.signUp({
        email: flow.answers.email ?? '',
        name: flow.answers.name ?? '',
        password: flow.answers.password ?? '',
        consents,
        redirectTo: webLink('/auth/confirm'),
      });
      if (result.status === 'confirm_email') {
        setWaiting(true);
        setCooldown(RESEND_SECONDS);
      }
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    if (!api || cooldown > 0) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api.resendConfirmation(flow.answers.email ?? '', webLink('/auth/confirm'));
      setNotice('확인 메일을 다시 보냈어요.');
      setCooldown(RESEND_SECONDS);
    } catch (cause) {
      fail(cause);
    } finally {
      setBusy(false);
    }
  }

  async function continueAfterConfirm() {
    if (!api) return;
    setBusy(true);
    setError(null);
    try {
      await api.signIn(flow.answers.email ?? '', flow.answers.password ?? '');
    } catch (cause) {
      fail(cause);
      setBusy(false);
    }
  }

  if (waiting) {
    return (
      <Screen gap={spacing.lg} swipeBack={false} nav={<QuietNav title="이메일 확인" />}>
        <OfflineBanner />
        <View style={layout.gapSm}>
          <T size="title" accessibilityRole="header">
            메일함에서 확인 링크를 눌러 주세요
          </T>
          <T tone="muted">
            {flow.answers.email} 주소로 확인 메일을 보냈어요. 링크를 누른 뒤 이 화면으로 돌아와 아래
            버튼으로 계속하세요.
          </T>
        </View>
        {notice ? <InfoBanner message={notice} /> : null}
        {error ? <ErrorBanner message={error.message} /> : null}
        <View style={layout.bottom}>
          <AppButton
            label="확인했어요 · 계속하기"
            busy={busy}
            onPress={() => void continueAfterConfirm()}
          />
          <AppButton
            label={cooldown > 0 ? `메일 다시 받기 (${cooldown}초 뒤)` : '메일 다시 받기'}
            variant="secondary"
            disabled={busy || cooldown > 0}
            onPress={() => void resend()}
          />
          <AppButton
            label="이메일 주소 고치기"
            variant="ghost"
            disabled={busy}
            onPress={() => {
              setWaiting(false);
              setError(null);
              setNotice(null);
              open('email');
            }}
          />
        </View>
      </Screen>
    );
  }

  const field = step ? FIELDS[step] : null;
  const folded = foldedSteps(flow);

  return (
    <Screen
      gap={spacing.lg}
      nav={
        <QuietNav
          title="회원가입"
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/login'))}
        />
      }
    >
      <View style={layout.gapMd}>
        <T size="caption" tone="muted">
          {position}/{total}
        </T>
        <ProgressBar value={(position / total) * 100} label={`진행 ${position}/${total}`} />
      </View>
      <OfflineBanner />

      {folded.length > 0 ? (
        <View style={layout.wrap}>
          {folded.map((item) => (
            <Chip
              key={item}
              label={item === 'password' ? '비밀번호 ••••••••' : (flow.answers[item] ?? '')}
              accessibilityLabel={`${FIELDS[item].label} 수정`}
              onPress={() => open(item)}
            />
          ))}
        </View>
      ) : null}

      {step && field ? (
        <View style={layout.gapLg}>
          <T size="title" accessibilityRole="header">
            {field.question}
          </T>
          <Field
            key={step}
            autoFocus
            label={field.label}
            placeholder={field.placeholder}
            hint={field.hint}
            value={draft}
            error={fieldError}
            onChangeText={(text) => {
              setDraft(text);
              setFieldError(null);
            }}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={next}
            {...field.input}
          />
          <AppButton label="다음" disabled={draft.length === 0} onPress={next} />
        </View>
      ) : null}

      {isComplete(flow) ? (
        <View style={layout.gapLg}>
          <T size="title" accessibilityRole="header">
            약관에 동의해 주세요
          </T>
          <Card>
            <Check
              label="전체 동의"
              checked={allAgreed(consents)}
              onChange={(checked) => setConsents(agreeAll(checked))}
            />
            <View style={layout.row}>
              <View style={layout.grow}>
                <Check
                  label="[필수] 서비스 이용약관"
                  checked={consents.terms}
                  onChange={(terms) => setConsents({ ...consents, terms })}
                />
              </View>
              <LinkText label="보기" onPress={() => router.push('/legal/terms')} />
            </View>
            <View style={layout.row}>
              <View style={layout.grow}>
                <Check
                  label="[필수] 개인정보 수집·이용 (이름·이메일)"
                  checked={consents.privacy}
                  onChange={(privacy) => setConsents({ ...consents, privacy })}
                />
              </View>
              <LinkText label="보기" onPress={() => router.push('/legal/privacy')} />
            </View>
            <Check
              label="[선택] 업데이트·소식 받기"
              checked={consents.marketing}
              onChange={(marketing) => setConsents({ ...consents, marketing })}
            />
          </Card>
          {error ? (
            <View style={layout.gapMd}>
              <ErrorBanner
                message={
                  error.code === 'unknown'
                    ? '가입을 마치지 못했어요. 다시 시도해 주세요.'
                    : error.message
                }
              />
              {error.code === 'already_registered' ? (
                <AppButton
                  label="로그인하러 가기"
                  variant="secondary"
                  onPress={() => router.replace('/login')}
                />
              ) : null}
            </View>
          ) : null}
          <View style={layout.gapSm}>
            <AppButton
              label="가입하고 시작하기"
              busy={busy}
              disabled={blocker !== null}
              onPress={() => void signUp()}
            />
            {blocker ? (
              <T size="caption" tone="muted">
                {blocker}
              </T>
            ) : null}
          </View>
        </View>
      ) : null}

      <View style={[layout.bottom, layout.centerItems]}>
        <View style={layout.row}>
          <T size="caption" tone="muted">
            이미 계정이 있나요?
          </T>
          <LinkText label="로그인" strong onPress={() => router.replace('/login')} />
        </View>
      </View>
    </Screen>
  );
}
