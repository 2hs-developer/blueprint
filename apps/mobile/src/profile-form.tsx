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
  spacing,
  startOnboarding,
  toAppError,
  type Option,
  type ProfileAnswers,
} from '@blueprint/client';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useAccount } from './account';
import { useBack } from './lib/use-back';
import { OfflineBanner, QuietNav, Screen } from './screen';
import { AppButton, Chip, ErrorBanner, LinkText, OptionCard, ProgressBar, T, layout } from './ui';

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
  const folded = foldedSteps(flow);

  async function save(kind: 'save' | 'skip') {
    if (!api) return;
    setBusy(kind);
    setError(null);
    try {
      setProfile(await api.saveProfile(profileFromAnswers(flow.answers)));
      if (mode === 'edit') router.dismissTo('/settings');
      else router.replace('/');
    } catch (cause) {
      // The chosen answers stay on screen so nothing is lost.
      setError(toAppError(cause).message);
      setBusy(null);
    }
  }

  const options: readonly Option<string>[] = step ? ONBOARDING_OPTIONS[step] : [];

  const leave = () => router.dismissTo('/settings');
  // Nothing is behind the first questions; "skip" is the way past them.
  useBack(mode === 'onboarding', () => undefined);

  return (
    <Screen
      gap={spacing.lg}
      swipeBack={mode === 'edit'}
      nav={
        <QuietNav
          title="내 정보"
          onBack={mode === 'edit' ? leave : undefined}
          right={
            mode === 'onboarding' ? (
              <LinkText
                label="건너뛰기"
                disabled={busy !== null}
                onPress={() => void save('skip')}
              />
            ) : null
          }
        />
      }
    >
      <View style={layout.gapMd}>
        <T size="caption" tone="muted">
          {progress.label}
        </T>
        <ProgressBar value={progress.ratio * 100} label={`진행 ${progress.label}`} />
      </View>
      <OfflineBanner />

      {folded.length > 0 ? (
        <View style={layout.wrap}>
          {folded.map((item) => {
            const answer = labelFor(item, flow.answers[item] ?? '');
            return (
              <Chip
                key={item}
                label={answer}
                accessibilityLabel={`${answer} 수정`}
                onPress={() => setFlow((current) => reopenStep(current, item))}
              />
            );
          })}
        </View>
      ) : null}

      {step ? (
        <View style={layout.gapLg}>
          <T size="title" accessibilityRole="header" accessibilityLiveRegion="polite">
            {ONBOARDING_QUESTIONS[step]}
          </T>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={ONBOARDING_QUESTIONS[step]}
            style={layout.gapSm}
          >
            {options.map((option) => (
              <OptionCard
                key={option.value}
                label={option.label}
                description={option.description}
                selected={flow.answers[step] === option.value}
                onPress={() => setFlow((current) => answerStep(current, step, option.value))}
              />
            ))}
          </View>
        </View>
      ) : (
        <View style={layout.gapMd}>
          <T size="title" accessibilityRole="header" accessibilityLiveRegion="polite">
            {mode === 'edit' ? '이대로 저장할까요?' : '준비됐어요'}
          </T>
          <T tone="muted">위 답을 누르면 다시 고를 수 있어요.</T>
        </View>
      )}

      {error ? <ErrorBanner message={error} /> : null}

      <View style={layout.bottom}>
        <T size="caption" tone="muted">
          이 정보는 설정에서 바꿀 수 있고, 포맷 추천과 리마인드 맥락으로만 써요.
        </T>
        {isComplete(flow) ? (
          <AppButton
            label={mode === 'edit' ? '저장하기' : 'Blueprint 시작하기'}
            busy={busy === 'save'}
            disabled={busy !== null}
            onPress={() => void save('save')}
          />
        ) : null}
        {mode === 'onboarding' ? (
          <AppButton
            label="나중에 설정할게요"
            variant="ghost"
            busy={busy === 'skip'}
            disabled={busy !== null}
            onPress={() => void save('skip')}
          />
        ) : null}
      </View>
    </Screen>
  );
}
