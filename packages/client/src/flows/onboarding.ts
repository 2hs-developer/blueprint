import {
  DEFAULT_PROFILE,
  type PlanningStyle,
  type Profile,
  type ProfileRole,
  type ReviewCadence,
} from '@blueprint/shared-types';
import { startFlow, type StepFlow } from './steps.js';

/** Profile onboarding (screen-spec S-08): three questions, all optional. */
export type OnboardingStep = 'role' | 'planning_style' | 'review_cadence';

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  'role',
  'planning_style',
  'review_cadence',
];

export interface Option<V extends string> {
  value: V;
  label: string;
  description?: string;
}

export const ONBOARDING_QUESTIONS: Record<OnboardingStep, string> = {
  role: '지금 주로 어떤 일을 하세요?',
  planning_style: '평소 계획은 어떤 쪽에 가까워요?',
  review_cadence: '계획을 얼마나 자주 돌아볼까요?',
};

export const ROLE_OPTIONS: readonly Option<ProfileRole>[] = [
  { value: 'employee', label: '직장인' },
  { value: 'student', label: '학생' },
  { value: 'freelancer', label: '프리랜서' },
  { value: 'founder', label: '창업·1인' },
  { value: 'other', label: '준비 중/기타' },
];

export const PLANNING_STYLE_OPTIONS: readonly Option<PlanningStyle>[] = [
  { value: 'big_picture', label: '큰 그림부터', description: '전체 방향을 먼저 잡고 나눠요' },
  { value: 'step_by_step', label: '단계별 실행', description: '할 일을 순서대로 쌓아 가요' },
  { value: 'daily_routine', label: '매일 루틴', description: '작은 습관을 꾸준히 반복해요' },
];

export const REVIEW_CADENCE_OPTIONS: readonly Option<ReviewCadence>[] = [
  { value: 'daily', label: '매일 가볍게', description: '하루 한 번 짧게 확인' },
  { value: 'weekly', label: '주 1회', description: '주말에 한 주를 정리' },
  { value: 'monthly', label: '월 1회', description: '월말에 큰 그림·진행률 점검' },
];

export const ONBOARDING_OPTIONS = {
  role: ROLE_OPTIONS,
  planning_style: PLANNING_STYLE_OPTIONS,
  review_cadence: REVIEW_CADENCE_OPTIONS,
} as const satisfies Record<OnboardingStep, readonly Option<string>[]>;

export type ProfileAnswers = Pick<Profile, 'role' | 'planning_style' | 'review_cadence'>;

export function labelFor(step: OnboardingStep, value: string): string {
  const options: readonly Option<string>[] = ONBOARDING_OPTIONS[step];
  return options.find((option) => option.value === value)?.label ?? value;
}

/** Starts the flow; pass saved answers to edit them later in settings. */
export function startOnboarding(saved?: ProfileAnswers): StepFlow<OnboardingStep> {
  const flow = startFlow(ONBOARDING_STEPS);
  return saved ? { ...flow, answers: { ...saved } } : flow;
}

/** Answers so far, with the defaults for anything not answered ("skip"). */
export function profileFromAnswers(
  answers: Readonly<Partial<Record<OnboardingStep, string>>>,
): ProfileAnswers {
  const pick = <V extends string>(
    options: readonly Option<V>[],
    value: string | undefined,
    fallback: V,
  ) => options.find((option) => option.value === value)?.value ?? fallback;
  return {
    role: pick(ROLE_OPTIONS, answers.role, DEFAULT_PROFILE.role),
    planning_style: pick(
      PLANNING_STYLE_OPTIONS,
      answers.planning_style,
      DEFAULT_PROFILE.planning_style,
    ),
    review_cadence: pick(
      REVIEW_CADENCE_OPTIONS,
      answers.review_cadence,
      DEFAULT_PROFILE.review_cadence,
    ),
  };
}
