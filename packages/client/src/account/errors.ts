/** What went wrong, in terms the screens can act on. */
export type AppErrorCode =
  | 'offline'
  | 'invalid_credentials'
  | 'email_not_confirmed'
  | 'already_registered'
  | 'weak_password'
  | 'rate_limited'
  | 'email_not_allowed'
  | 'session_expired'
  | 'too_many_tokens'
  | 'too_many_boards'
  | 'too_many_reminders'
  | 'too_many_updates'
  | 'limit_reached'
  /** The goal was changed elsewhere since it was read; look again. */
  | 'progress_changed'
  /** The plan being made was changed elsewhere since it was read; read it again. */
  | 'plan_changed'
  /** The board exists, but the words of the person are not all in it. */
  | 'plan_text_not_saved'
  | 'not_found'
  | 'invalid_input'
  | 'unknown';

/** Messages say what happened and what to do next (screen-spec UX-06). */
export const ERROR_MESSAGES: Record<AppErrorCode, string> = {
  offline: '인터넷 연결이 필요해요. 연결을 확인하고 다시 시도해 주세요.',
  invalid_credentials: '이메일이나 비밀번호가 맞지 않아요. 다시 확인해 주세요.',
  email_not_confirmed: '이메일 확인이 아직 안 됐어요. 메일함에서 확인 링크를 눌러 주세요.',
  already_registered: '이미 계정이 있어요. 로그인해 주세요.',
  weak_password: '비밀번호가 너무 쉬워요. 8자 이상으로 다시 정해 주세요.',
  rate_limited: '메일을 너무 자주 요청했어요. 잠시 뒤에 다시 시도해 주세요.',
  email_not_allowed: '지금은 이 주소로 메일을 보낼 수 없어요. 다른 주소로 시도해 주세요.',
  session_expired: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  too_many_tokens: '토큰은 10개까지 만들 수 있어요. 안 쓰는 토큰을 지우고 다시 시도해 주세요.',
  too_many_boards: '보드는 50개까지 만들 수 있어요. 안 쓰는 보드를 지우고 다시 시도해 주세요.',
  too_many_reminders: '리마인드가 너무 많이 쌓였어요. 지난 리마인드를 정리하고 다시 시도해 주세요.',
  too_many_updates: '진행률을 너무 자주 바꿨어요. 한 시간쯤 뒤에 다시 시도해 주세요.',
  limit_reached: '더 만들 수 없어요. 안 쓰는 것을 지우고 다시 시도해 주세요.',
  progress_changed: '다른 곳에서 진행률이 바뀌었어요. 확인하고 다시 시도해 주세요.',
  plan_changed: '다른 곳에서 계획이 바뀌었어요. 확인하고 다시 시도해 주세요.',
  plan_text_not_saved: '계획은 만들었는데 적은 글을 저장하지 못했어요. 다시 눌러 주세요.',
  not_found: '찾을 수 없어요. 이미 지워졌을 수 있어요.',
  invalid_input: '입력한 내용을 다시 확인해 주세요.',
  unknown: '문제가 생겼어요. 잠시 뒤에 다시 시도해 주세요.',
};

export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, message: string = ERROR_MESSAGES[code]) {
    super(message);
    this.name = 'AppError';
    this.code = code;
  }
}

interface ErrorLike {
  message?: string;
  code?: string;
  status?: number;
  name?: string;
}

/** Maps a Supabase (or network) error to an `AppError`. Never leaks raw messages to the UI. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  const { message = '', code = '', status, name = '' } = (error ?? {}) as ErrorLike;
  const text = `${code} ${message}`.toLowerCase();

  if (
    // Also thrown for a 5xx: then the server was reached.
    (name === 'AuthRetryableFetchError' && !status) ||
    status === 0 ||
    /failed to fetch|network request failed|networkerror|load failed|fetch failed/.test(text)
  ) {
    return new AppError('offline');
  }
  if (/invalid_credentials|invalid login credentials/.test(text)) {
    return new AppError('invalid_credentials');
  }
  if (/email_not_confirmed|email not confirmed/.test(text))
    return new AppError('email_not_confirmed');
  if (/user_already_exists|email_exists|already registered/.test(text)) {
    return new AppError('already_registered');
  }
  if (/weak_password|password should be/.test(text)) return new AppError('weak_password');
  if (/email_address_not_authorized|not authorized/.test(text))
    return new AppError('email_not_allowed');
  if (
    status === 429 ||
    /rate limit|over_email_send_rate_limit|over_request_rate_limit/.test(text)
  ) {
    return new AppError('rate_limited');
  }
  if (/too_many_tokens/.test(text)) return new AppError('too_many_tokens');
  if (/too_many_boards/.test(text)) return new AppError('too_many_boards');
  if (/too_many_reminders/.test(text)) return new AppError('too_many_reminders');
  if (/too_many_progress_updates/.test(text)) return new AppError('too_many_updates');
  if (/too_many_(views|relations)|config_too_large/.test(text))
    return new AppError('limit_reached');
  if (/progress_conflict/.test(text)) return new AppError('progress_changed');
  if (/(board|cell|parent|goal)_not_found/.test(text)) return new AppError('not_found');
  if (
    /change_id_reused|invalid_(fields|position|parent|level|period|progress|status|repeat|date|plan|item|version)|nothing_picked|too_many_(sub_goals|actions)|not_a_habit|habit_progress_locked|habit_span_too_long|title_(required|too_long)|core_goal_required|derived_progress_locked|progress_required/.test(
      text,
    )
  ) {
    return new AppError('invalid_input');
  }
  if (
    status === 401 ||
    /jwt expired|session_not_found|refresh_token_not_found|invalid refresh token|session missing/.test(
      text,
    )
  ) {
    return new AppError('session_expired');
  }
  return new AppError('unknown');
}
