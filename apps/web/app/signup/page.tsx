'use client';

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
  startFlow,
  toAppError,
  type AppErrorCode,
  type Consents,
  type SignupStep,
} from '@blueprint/client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { useAccount } from '../../components/account';
import {
  Button,
  ErrorBanner,
  Header,
  InfoBanner,
  LoadingScreen,
  OfflineBanner,
  ProgressBar,
  SetupNeeded,
  TextField,
} from '../../components/ui';
import { AccountPage } from '../../components/start-flow/pages';
import { START_FLOW } from '../../lib/start-flow';

const FIELDS: Record<
  SignupStep,
  {
    question: string;
    label: string;
    type: string;
    autoComplete: string;
    placeholder: string;
    hint: string;
  }
> = {
  email: {
    question: '어떤 이메일로 시작할까요?',
    label: '이메일 주소',
    type: 'email',
    autoComplete: 'email',
    placeholder: 'name@example.com',
    hint: '이 주소로 확인 메일을 보내요.',
  },
  name: {
    question: '어떻게 불러 드릴까요?',
    label: '이름',
    type: 'text',
    autoComplete: 'name',
    placeholder: '홍길동',
    hint: '앱 안에서만 보여요.',
  },
  password: {
    question: '비밀번호를 정해 주세요',
    label: '비밀번호',
    type: 'password',
    autoComplete: 'new-password',
    placeholder: '8자 이상',
    hint: '8자 이상으로 정해 주세요.',
  },
};

const RESEND_SECONDS = 60;

/** S-07S: email -> name -> password -> terms, opened one by one on one screen. */
function SignupPage() {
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
    if (status === 'signed_in') router.replace('/');
  }, [status, router]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  if (status === 'unconfigured') return <SetupNeeded />;
  if (status === 'loading' || status === 'signed_in') return <LoadingScreen />;

  const step = currentStep(flow);
  const done = isComplete(flow);
  const total = SIGNUP_STEPS.length + 1;
  const position = Math.min(flow.index + 1, total);
  const blocker = signupBlocker(flow, consents);
  const redirectTo = () => `${window.location.origin}/auth/confirm`;

  function open(target: SignupStep) {
    setFlow((current) => reopenStep(current, target));
    setDraft(flow.answers[target] ?? '');
    setFieldError(null);
  }

  function next(event: FormEvent) {
    event.preventDefault();
    if (!step) return;
    const problem = signupFieldError(step, draft);
    if (problem) {
      setFieldError(problem);
      return;
    }
    const value = step === 'password' ? draft : draft.trim();
    const updated = answerStep(flow, step, value);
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
        redirectTo: redirectTo(),
      });
      if (result.status === 'confirm_email') {
        setWaiting(true);
        setCooldown(RESEND_SECONDS);
      }
      // When signed in at once, the effect above moves on to the home screen,
      // which shows profile onboarding first.
    } catch (cause) {
      const appError = toAppError(cause);
      setError({ code: appError.code, message: appError.message });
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
      await api.resendConfirmation(flow.answers.email ?? '', redirectTo());
      setNotice('확인 메일을 다시 보냈어요.');
      setCooldown(RESEND_SECONDS);
    } catch (cause) {
      const appError = toAppError(cause);
      setError({ code: appError.code, message: appError.message });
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
      const appError = toAppError(cause);
      setError({ code: appError.code, message: appError.message });
      setBusy(false);
    }
  }

  if (waiting) {
    return (
      <main className="screen">
        <Header title="이메일 확인" quiet />
        <OfflineBanner />
        <div className="stack">
          <h1 className="title">메일함에서 확인 링크를 눌러 주세요</h1>
          <p className="muted">
            <strong>{flow.answers.email}</strong> 주소로 확인 메일을 보냈어요. 링크를 누른 뒤 아래
            버튼으로 계속하세요.
          </p>
        </div>
        {notice ? <InfoBanner>{notice}</InfoBanner> : null}
        {error ? <ErrorBanner message={error.message} /> : null}
        <div className="stack push-bottom">
          <Button busy={busy} onClick={() => void continueAfterConfirm()}>
            확인했어요 · 계속하기
          </Button>
          <Button variant="secondary" disabled={busy || cooldown > 0} onClick={() => void resend()}>
            {cooldown > 0 ? `메일 다시 받기 (${cooldown}초 뒤)` : '메일 다시 받기'}
          </Button>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setWaiting(false);
              setError(null);
              setNotice(null);
              open('email');
            }}
          >
            이메일 주소 고치기
          </Button>
        </div>
      </main>
    );
  }

  const field = step ? FIELDS[step] : null;

  return (
    <main className="screen">
      <Header title="회원가입" quiet backHref="/login" />
      <div className="stack">
        <span className="caption">
          {position}/{total}
        </span>
        <ProgressBar value={(position / total) * 100} label={`진행 ${position}/${total}`} />
      </div>
      <OfflineBanner />

      {foldedSteps(flow).length > 0 ? (
        <div className="chips" aria-label="입력한 정보">
          {foldedSteps(flow).map((folded) => {
            const shown =
              folded === 'password' ? '비밀번호 ••••••••' : (flow.answers[folded] ?? '');
            return (
              <button
                key={folded}
                type="button"
                className="chip"
                onClick={() => open(folded)}
                aria-label={`${FIELDS[folded].label} 수정`}
              >
                <span>{shown}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {step && field ? (
        <form className="stack-lg" onSubmit={next} noValidate>
          <h1 className="title">{field.question}</h1>
          <TextField
            key={step}
            autoFocus
            label={field.label}
            type={field.type}
            name={step}
            autoComplete={field.autoComplete}
            placeholder={field.placeholder}
            hint={field.hint}
            value={draft}
            error={fieldError}
            onChange={(event) => {
              setDraft(event.target.value);
              setFieldError(null);
            }}
          />
          <Button type="submit" disabled={draft.length === 0}>
            다음
          </Button>
        </form>
      ) : null}

      {done ? (
        <section className="stack-lg">
          <h1 className="title">약관에 동의해 주세요</h1>
          <div className="card stack">
            <label className="check">
              <input
                type="checkbox"
                checked={allAgreed(consents)}
                onChange={(event) => setConsents(agreeAll(event.target.checked))}
              />
              <span>전체 동의</span>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={consents.terms}
                onChange={(event) => setConsents({ ...consents, terms: event.target.checked })}
              />
              <span className="grow">[필수] 서비스 이용약관</span>
              <Link className="link" href="/terms" target="_blank">
                보기
              </Link>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={consents.privacy}
                onChange={(event) => setConsents({ ...consents, privacy: event.target.checked })}
              />
              <span className="grow">[필수] 개인정보 수집·이용 (이름·이메일)</span>
              <Link className="link" href="/privacy" target="_blank">
                보기
              </Link>
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={consents.marketing}
                onChange={(event) => setConsents({ ...consents, marketing: event.target.checked })}
              />
              <span className="grow">[선택] 업데이트·소식 받기</span>
            </label>
          </div>
          {error ? (
            <div className="stack">
              <ErrorBanner
                message={
                  error.code === 'unknown'
                    ? '가입을 마치지 못했어요. 다시 시도해 주세요.'
                    : error.message
                }
              />
              {error.code === 'already_registered' ? (
                <Link className="btn btn-secondary btn-block" href="/login">
                  로그인하러 가기
                </Link>
              ) : null}
            </div>
          ) : null}
          <div className="stack">
            <Button busy={busy} disabled={blocker !== null} onClick={() => void signUp()}>
              가입하고 시작하기
            </Button>
            {blocker ? <p className="caption">{blocker}</p> : null}
          </div>
        </section>
      ) : null}

      <p className="small muted center push-bottom">
        이미 계정이 있나요?{' '}
        <Link className="link link-strong" href="/login">
          로그인
        </Link>
      </p>
    </main>
  );
}

export default function Page() {
  return START_FLOW ? <AccountPage start="join" /> : <SignupPage />;
}
