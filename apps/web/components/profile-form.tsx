'use client';

import {
  ONBOARDING_OPTIONS,
  ONBOARDING_QUESTIONS,
  answerStep,
  currentStep,
  foldedSteps,
  isComplete,
  labelFor,
  profileFromAnswers,
  progressOf,
  reopenStep,
  startOnboarding,
  toAppError,
  type OnboardingStep,
  type Option,
  type ProfileAnswers,
} from '@blueprint/client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAccount } from './account';
import { RightIcon } from './icons';
import { Button, ErrorBanner, Header, OfflineBanner, ProgressBar } from './ui';

/**
 * Profile questions (S-08), used right after the first login and again from
 * settings. One question is open at a time; answers fold into chips.
 */
export function ProfileForm({ mode }: { mode: 'onboarding' | 'edit' }) {
  const { api, profile, setProfile } = useAccount();
  const router = useRouter();
  const saved: ProfileAnswers | undefined =
    mode === 'edit' && profile
      ? {
          role: profile.role,
          planning_style: profile.planning_style,
          review_cadence: profile.review_cadence,
        }
      : undefined;
  const [flow, setFlow] = useState(() => startOnboarding(saved));
  const [busy, setBusy] = useState<'save' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const step = currentStep(flow);
  const progress = progressOf(flow);
  const done = isComplete(flow);
  const after = mode === 'edit' ? '/settings' : '/';

  async function save(answers: ProfileAnswers, kind: 'save' | 'skip') {
    if (!api) return;
    setBusy(kind);
    setError(null);
    try {
      setProfile(await api.saveProfile(answers));
      router.replace(after);
    } catch (cause) {
      // The chosen answers stay on screen so nothing is lost.
      setError(toAppError(cause).message);
      setBusy(null);
    }
  }

  function choose(target: OnboardingStep, value: string) {
    setFlow((current) => answerStep(current, target, value));
  }

  const options: readonly Option<string>[] = step ? ONBOARDING_OPTIONS[step] : [];

  return (
    <main className="screen">
      <Header
        title="내 정보"
        quiet
        backHref={mode === 'edit' ? '/settings' : undefined}
        right={
          mode === 'onboarding' ? (
            <button
              type="button"
              className="link"
              disabled={busy !== null}
              onClick={() => void save(profileFromAnswers(flow.answers), 'skip')}
            >
              건너뛰기
            </button>
          ) : null
        }
      />
      <div className="stack">
        <div className="row spread">
          <span className="caption">{progress.label}</span>
        </div>
        <ProgressBar value={progress.ratio * 100} label={`진행 ${progress.label}`} />
      </div>
      <OfflineBanner />

      {foldedSteps(flow).length > 0 ? (
        <div className="chips" aria-label="고른 답">
          {foldedSteps(flow).map((folded) => (
            <button
              key={folded}
              type="button"
              className="chip"
              onClick={() => setFlow((current) => reopenStep(current, folded))}
              aria-label={`${labelFor(folded, flow.answers[folded] ?? '')} 수정`}
            >
              <span>{labelFor(folded, flow.answers[folded] ?? '')}</span>
            </button>
          ))}
        </div>
      ) : null}

      {step ? (
        <section className="stack-lg" aria-live="polite">
          <h1 className="title">{ONBOARDING_QUESTIONS[step]}</h1>
          <div className="stack-sm" role="radiogroup" aria-label={ONBOARDING_QUESTIONS[step]}>
            {options.map((option) => (
              <button
                key={option.value}
                type="button"
                className="option"
                role="radio"
                aria-checked={flow.answers[step] === option.value}
                onClick={() => choose(step, option.value)}
              >
                <span className="grow">
                  <strong>{option.label}</strong>
                  {option.description ? (
                    <span className="small muted">{option.description}</span>
                  ) : null}
                </span>
                <span className="chevron">
                  <RightIcon small />
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section className="stack" aria-live="polite">
          <h1 className="title">{mode === 'edit' ? '이대로 저장할까요?' : '준비됐어요'}</h1>
          <p className="muted">위 답을 누르면 다시 고를 수 있어요.</p>
        </section>
      )}

      {error ? <ErrorBanner message={error} /> : null}

      <div className="stack push-bottom">
        <p className="caption">
          이 정보는 설정에서 바꿀 수 있고, 포맷 추천과 리마인드 맥락으로만 써요.
        </p>
        {done ? (
          <Button
            busy={busy === 'save'}
            disabled={busy !== null}
            onClick={() => void save(profileFromAnswers(flow.answers), 'save')}
          >
            {mode === 'edit' ? '저장하기' : 'Blueprint 시작하기'}
          </Button>
        ) : null}
        {mode === 'onboarding' ? (
          <Button
            variant="ghost"
            busy={busy === 'skip'}
            disabled={busy !== null}
            onClick={() => void save(profileFromAnswers(flow.answers), 'skip')}
          >
            나중에 설정할게요
          </Button>
        ) : null}
      </div>
    </main>
  );
}
