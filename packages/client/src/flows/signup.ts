import { isValidEmail, isValidName, isValidPassword } from '../validation.js';
import type { StepFlow } from './steps.js';

/**
 * Sign-up (screen-spec S-07S): email -> name -> password -> terms, opened
 * one after another on a single screen.
 */
export type SignupStep = 'email' | 'name' | 'password';

export const SIGNUP_STEPS: readonly SignupStep[] = ['email', 'name', 'password'];

export interface Consents {
  terms: boolean;
  privacy: boolean;
  /** Optional: product news. */
  marketing: boolean;
}

export const NO_CONSENTS: Consents = { terms: false, privacy: false, marketing: false };

export function agreeAll(checked: boolean): Consents {
  return { terms: checked, privacy: checked, marketing: checked };
}

export function allAgreed(consents: Consents): boolean {
  return consents.terms && consents.privacy && consents.marketing;
}

/** Field-level message for a step value, or null when it is fine. */
export function signupFieldError(step: SignupStep, value: string): string | null {
  if (step === 'email') return isValidEmail(value) ? null : '이메일 주소를 다시 확인해 주세요.';
  if (step === 'name') return isValidName(value) ? null : '이름을 1~40자로 입력해 주세요.';
  return isValidPassword(value) ? null : '비밀번호는 8자 이상으로 정해 주세요.';
}

/** Why the sign-up button is disabled, or null when sign-up can proceed. */
export function signupBlocker(flow: StepFlow<SignupStep>, consents: Consents): string | null {
  for (const step of flow.order) {
    const value = flow.answers[step];
    if (value === undefined || signupFieldError(step, value)) return '정보를 모두 입력해 주세요.';
  }
  if (!consents.terms || !consents.privacy) return '필수 약관에 동의하면 가입할 수 있어요.';
  return null;
}
