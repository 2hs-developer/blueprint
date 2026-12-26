import type { StartWord } from '@blueprint/core';
import type { RepeatRuleInput, TimeOfDay } from '@blueprint/shared-types';
import { withParticle } from './particle.js';

/**
 * Every sentence of the first flow, exactly as in docs/screens (S-start-01 to
 * 20 and common.md §9). A test compares both, so change the document first.
 * Pairs in brackets are two lines on the screen. `\u00a0` is a space where the
 * approved screen does not break the line.
 */

/** Where the person is: decides which ways to sign in exist. */
export type StartPlatform = 'ios' | 'android' | 'web';

export type StartProvider = 'kakao' | 'naver' | 'google' | 'apple';

export const PROVIDER_NAMES: Record<StartProvider, string> = {
  kakao: '카카오',
  naver: '네이버',
  google: 'Google',
  apple: 'Apple',
};

/** In the order of the screen. Android has no Apple; the web cannot know, so it shows all. */
export function startProviders(platform: StartPlatform): readonly StartProvider[] {
  return platform === 'android'
    ? ['kakao', 'naver', 'google']
    : ['kakao', 'naver', 'google', 'apple'];
}

/** Only the ones that are there to press are named. */
const providerNames = (providers: readonly StartProvider[]) =>
  providers.map((provider) => PROVIDER_NAMES[provider]).join(', ');

const DAY_LETTERS = ['월', '화', '수', '목', '금', '토', '일'] as const;

/** ISO weekday (1 = Monday) to its one letter. */
export const startDayLetter = (weekday: number): string => DAY_LETTERS[weekday - 1] ?? '';

/** Dates are given as `YYYY-MM-DD`, like everywhere else. */
const parts = (date: string) => {
  const [year = 0, month = 0, day = 0] = date.split('-').map(Number);
  return { year, month, day };
};

const monthDay = (date: string) => {
  const { month, day } = parts(date);
  return `${month}월 ${day}일`;
};

/** The day the plan starts, as a word: "내일은 쉬는 날이에요". */
const startWord = (when: StartWord) =>
  when === 'january' ? '1월 1일' : when === 'tomorrow' ? '내일' : '오늘';

const endOfYear = (month: number) => month >= 11;

const REDO_HINT = '빼거나 더할 것을 이어서 적어 주세요. 예: 여행은 빼고 이직 준비 위주로' as const;
const START_FAILED = '시작하지 못했어요. 다시 눌러 주세요. 고른 것은 그대로 있어요.' as const;
const STARTING = '시작하는 중' as const;
const EMAIL_WRONG = '이메일 주소를 다시 확인해 주세요.' as const;

/** How often, when and until when, under the name of an item (common.md §9). */
export interface ItemRule {
  /** null: done once. */
  repeat: RepeatRuleInput | null;
  /** Not said for something done once. */
  time_of_day?: TimeOfDay;
  /** Only for something done once. */
  due_date?: string | null;
}

export function itemRuleText({ repeat, time_of_day = 'any', due_date }: ItemRule): string {
  if (!repeat) return due_date ? `${monthDay(due_date)}까지` : '한 번';
  const often =
    repeat.kind === 'daily' || (repeat.kind === 'weekdays' && repeat.weekdays.length === 7)
      ? '매일'
      : repeat.kind === 'weekdays'
        ? [...repeat.weekdays]
            .sort((a, b) => a - b)
            .map(startDayLetter)
            .join(', ')
        : `일주일에 ${repeat.times_per_week}번`;
  const when = { morning: ', 아침', evening: ', 저녁', any: '' }[time_of_day];
  return often + when;
}

export const START_COPY = {
  common: {
    back: '뒤로',
    close: '닫기',
    done: '완료',
    offline: '인터넷에 연결되면 이어서 할 수 있어요. 적은 글은 그대로 있어요.',
    /** Proposals for a list that does not load (S-start-13, 14). */
    loadFailed: '불러오지 못했어요',
    retry: '다시 시도',
    percent: (value: number) => `${value}%`,
    count: (n: number) => `${n}개`,
  },

  /** S-start-01 */
  line: {
    question: ({ month, hasPlan }: { month: number; hasPlan: boolean }) =>
      hasPlan
        ? '이번엔 뭘 하고 싶으세요?'
        : endOfYear(month)
          ? '내년에 뭘 하고 싶으세요?'
          : '올해 뭘 하고 싶으세요?',
    placeholder: (month: number) =>
      endOfYear(month)
        ? '내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어'
        : '올해는 몸 좀 챙기고 엄마랑 여행도 가고 싶어',
    fieldName: '하고 싶은 것',
    backName: '보던 계획으로',
    login: '로그인',
    guestNote: [
      '적은 글은 가입하면 저장되고, AI가 바로 계획으로 만들어 드려요.',
      '개인정보나 민감한 정보는 적지\u00a0마세요.',
    ],
    memberNote: 'AI가 글을 읽고 계획을 만들어요. 개인정보나 민감한 정보는 적지\u00a0마세요.',
    submitGuest: '가입하고 내 계획 만들기',
    submitMember: '내 계획 만들기',
    writeMyself: 'AI 없이 직접 적기',
    /** Shown from 160 characters on. */
    length: (used: number) => `${used} / 200`,
    example: {
      tag: '예시',
      title: '책을 읽고 돈 모으기',
      areas: ['책', '저축', '지출', '건강', '일', '가족', '집', '쉬는 날'],
      center: (year: number) => `${year}년`,
      firstThree: '먼저 시작하는 3개',
      items: ['자기 전에 책 10쪽 읽기', '쓴 돈 적기', '적금 하나 고르기'],
    },
    empty: '한두 줄만 적어 주세요.',
    tooShort: '조금만 더 적어 주세요. 예: 엄마랑 여행 가기',
    tooLong: '200자까지 적을 수 있어요. 적어 둔 계획이 있으면 그대로 옮길\u00a0수\u00a0있어요.',
    moveAsIs: '그대로 옮기기',
    unclear: {
      ask: '조금만 더 알려 주세요. 무엇부터 바꾸고 싶으세요?',
      chips: ['몸', '돈', '일과 공부', '사람', '쉬는 시간'],
      submitAsIs: '이대로 만들기',
    },
    redo: {
      hint: REDO_HINT,
      same: `글이 그대로예요. ${REDO_HINT}`,
      note: '새 계획이 나오면 지금 계획과 바뀌어요. 그전까지는 그대로 있어요.',
    },
    keptAfterLimit: '적은 글은 저장해 뒀어요. 내일 다시 오면 바로 만들 수 있어요.',
    keptNextDay: '어제 적은 글이에요. 지금 만들 수 있어요.',
  },

  /** S-start-02 */
  join: {
    title: '가입해 주세요',
    help: (has: 'text' | 'items' | 'nothing') =>
      ({
        text: '적은 글은 그대로 있어요.',
        items: '적은 할 일은 그대로 있어요.',
        nothing: '가입하면 바로 계획을 적어요.',
      })[has],
    ownItems: (n: number) => `직접 적은 할 일 ${n}개`,
    /** Every name here ends in a vowel or ㄹ, so it is always 로. */
    provider: (provider: StartProvider) => `${PROVIDER_NAMES[provider]}로 계속하기`,
    /** Stands for the logo of a company that is not set up yet. */
    providerLetter: (provider: StartProvider) =>
      ({ kakao: '카', naver: '네', google: 'G', apple: 'A' })[provider],
    or: '또는',
    byMail: '이메일로 가입하기',
    login: '로그인',
    /** 로그인 always ends in a consonant: 을. */
    cancelled: (provider: StartProvider) =>
      `${PROVIDER_NAMES[provider]} 로그인을 그만뒀어요. 다른 방법으로도 할 수 있어요.`,
    failed: (provider: StartProvider) =>
      `${PROVIDER_NAMES[provider]} 로그인이 되지 않았어요. 다시 누르거나 다른 방법으로 해 주세요.`,
    unconfirmed: (provider: StartProvider) =>
      `${PROVIDER_NAMES[provider]}에 등록된 이메일이 아직 확인되지 않았어요. 방금 보낸 메일의 버튼을 누르고 다시 해 주세요.`,
    blocked: (provider: StartProvider) =>
      `${PROVIDER_NAMES[provider]} 로그인 화면을 열 수 없어요. 브라우저를 확인하거나 이메일로 해 주세요.`,
    /** Between the return and what comes next. */
    returning: '로그인하는 중이에요',
  },

  /** S-start-03; the agreement lines are also in S-start-06. */
  mailJoin: {
    title: '이메일로 가입해 주세요',
    email: '이메일 주소',
    emailHelp: '이 주소로 확인 메일을 보내요.',
    password: '비밀번호',
    passwordHelp: '8자 이상',
    show: '보이기',
    hide: '가리기',
    submit: '가입하기',
    busy: '가입하는 중',
    emailWrong: EMAIL_WRONG,
    passwordShort: '8자 이상으로 정해 주세요.',
    agreeMissing: '필수 항목에 동의하면 가입할 수 있어요.',
  },

  /** S-start-04 */
  login: {
    title: '로그인해 주세요',
    help: (has: 'text' | 'items' | 'nothing') =>
      ({
        text: '로그인하면 적은 글로 바로 계획을 만들어요.',
        items: '로그인하면 적어 둔 할 일로 바로 시작해요.',
        nothing: '가입할 때 쓴 방법으로 로그인해 주세요.',
      })[has],
    byMail: '이메일로 로그인하기',
  },

  /** S-start-05 */
  mailLogin: {
    title: '이메일로 로그인해 주세요',
    submit: '로그인하기',
    busy: '로그인하는 중',
    forgot: '비밀번호를 잊었어요',
    otherWay: '다른 방법으로 로그인하기',
    emailWrong: EMAIL_WRONG,
    noMatch: '이메일이나 비밀번호가 맞지 않아요. 다시 확인해 주세요.',
    joinedElsewhere: (providers: readonly StartProvider[]) =>
      `${providerNames(providers)}로 가입했다면 그 방법으로 로그인해 주세요.`,
    forgotNoEmail: '이메일 주소를 먼저 적어 주세요.',
    forgotSent: (providers: readonly StartProvider[]) =>
      `이메일로 가입했다면 비밀번호를 다시 정하는 메일이 가요. 메일이 안 오면 ${providerNames(providers)}로 로그인해 보세요.`,
  },

  /** S-start-06 */
  agree: {
    title: '약관에 동의해 주세요',
    all: '모두 동의',
    terms: '이용약관',
    privacy: '개인정보 수집과 이용',
    required: (name: string) => `[필수] ${name}`,
    privacyNote: ['이메일과 적은 글을 저장하고,', 'AI로 계획을 만들어요.'],
    view: '보기',
    viewName: (name: string) => `${name} 보기`,
    why: '두 가지에 모두 동의하면 누를 수 있어요.',
    submitPlan: '동의하고 계획 만들기',
    submitStart: '동의하고 시작하기',
  },

  /** S-start-07 */
  mail: {
    title: '메일을 확인해 주세요',
    help: '메일에 있는 버튼을 누르면 가입이 끝나요.',
    fix: '고치기',
    notSeen: '메일이 안 보이면 스팸함도 확인해 주세요.',
    sentAgain: '다시 보냈어요. 맨 위에 있는 새 메일을 눌러 주세요.',
    sentOften: '주소가 맞는지 확인해 주세요. 다른 이메일로도 가입할 수 있어요.',
    notConfirmed: '아직 확인이 안 됐어요. 메일에 있는 버튼을 눌러 주세요.',
    /** A proposal: we could not send it. */
    cannotSend:
      '지금은 메일을 보낼 수 없어요. 조금 뒤에 다시 눌러 주세요. 적은 글은 그대로 있어요.',
    /** The second one is underlined. */
    already: ['이미 가입한 주소라면 메일이 오지 않아요.', '로그인해 보세요.'],
    open: '메일함 열기',
    resend: '메일 다시 보내기',
    resendIn: (seconds: number) => `${seconds}초 뒤에 다시 보낼 수 있어요`,
    pressed: '메일에서 확인했어요',
    letter: {
      subject: '가입을 마치려면 눌러 주세요',
      body: '아래 버튼을 누르면 가입이 끝나요.',
      button: '가입 마치기',
      notYou: '가입한 적이 없으면 누르지 말고 지워 주세요.',
    },
  },

  /** S-start-08 */
  confirmed: {
    title: '가입이 끝났어요',
    help: '처음에 쓰던 앱이나 인터넷 창을 다시 열면 바로 계획을 만들어요.',
    submit: '여기서 계속하기',
    note: '비밀번호를 한 번 더 입력해야 해요.',
    /** Proposals. */
    checking: '확인하고 있어요',
    oldLink: '이 링크는 시간이 지났거나 이미 눌렀어요. 먼저 로그인해 보세요.',
    offline: '인터넷에 연결한 뒤 메일의 버튼을 다시 눌러 주세요.',
  },

  /** S-start-09 */
  making: {
    title: ['적어 둔 글로', '계획을 만들고 있어요'],
    titleName: '적어 둔 글로 계획을 만들고 있어요',
    quit: '그만두기',
    soon: '10초쯤 걸려요.',
    slow: '조금 더 걸리고 있어요. 나갔다 와도 이어서 만들어요.',
    byHand: '직접 적기',
    failedTitle: '계획을 만들지 못했어요',
    failed: '적은 글은 그대로 있어요.',
    failedTwice: '지금은 AI로 만들 수 없어요. 직접 적어 시작하거나 나중에 다시 만들 수 있어요.',
    again: '다시 만들기',
    limitTitle: '오늘은 AI가 더 만들 수 없어요',
    limit: '적은 글은 저장해 뒀어요. 내일 다시 만들거나 지금 직접 적을 수 있어요.',
    tomorrow: '나가기',
    offlineTitle: '연결이 끊겼어요',
    offline: '다시 연결되면 이어서 보여 드려요.',
    backToPlan: '보던 계획으로 돌아가기',
    otherPlanStays: '지금 쓰는 계획은 그대로 있어요.',
    whole: '전체',
  },

  /** S-start-10. `title` and `whole` are also in S-start-14. */
  three: {
    title: (endDay: string) => {
      const { year } = parts(endDay);
      return endDay.endsWith('-12-31') ? `${year}년` : `${year}년 ${monthDay(endDay)}까지`;
    },
    /** `restUntil`: the ISO weekday of the first day with something to do, if that is later. */
    lead: (when: StartWord, n: number, restUntil?: number) => {
      const from = restUntil
        ? `${startDayLetter(restUntil)}요일부터`
        : {
            today: '오늘부터',
            tomorrow: '내일 아침부터',
            after_sleep: '자고 일어나서',
            january: '1월 1일부터',
          }[when];
      return `${from} 이 ${n}개로 시작해요`;
    },
    pickedByAi: 'AI가 먼저 하기 좋은 것으로 골랐어요.',
    othersStay: (n: number) => `나머지 ${n}개는 계획에 그대로 있어요.`,
    /** Also over the button of S-start-11. */
    restFirst: (when: StartWord, firstWeekday: number) =>
      `${startWord(when)}은 쉬는 날이에요. 첫날은 ${startDayLetter(firstWeekday)}요일이에요.`,
    putBack: '하나는 있어야 해서 처음 3개로 되돌렸어요.',
    editWish: '바라는 것 고치기',
    whole: '전체',
    areaName: (area: string, n: number) => `${area}, 할 일 ${n}개`,
    redoAsk: '원하던 계획이 아닌가요?',
    redo: '다시 만들기',
    more: '더 고르기',
    /** The year is said only when the plan ends in a later year than now. */
    period: (when: StartWord, startDay: string, endDay: string, thisYear: number) => {
      const from =
        when === 'today'
          ? '오늘'
          : when === 'tomorrow'
            ? '내일'
            : when === 'january'
              ? '1월 1일'
              : monthDay(startDay);
      const { year } = parts(endDay);
      return `${from}부터 ${year > thisYear ? `${year}년 ` : ''}${monthDay(endDay)}까지`;
    },
    allOfPlan: '계획 전체',
    fromDay: (when: StartWord) => `${startWord(when)}부터`,
    withOtherPlan: (name: string) =>
      `지금 쓰는 ${withParticle(`‘${name}’`, '과/와')} 함께 오늘 화면에 나와요.`,
    submit: (n: number) => `이 ${n}개로 시작하기`,
    busy: STARTING,
    failed: START_FAILED,
  },

  /** S-start-11 */
  pick: {
    title: '더 할 일을 골라 주세요',
    titleOwn: '먼저 할 일을 골라 주세요',
    help: '고르지 않은 것은 계획에 그대로 있어요.',
    aiGroup: 'AI가 고른 3개',
    submit: (n: number) => (n === 0 ? '하나 이상 골라 주세요' : `${n}개로 시작하기`),
    busy: STARTING,
    reset: 'AI가 고른 3개로 되돌리기',
    /** `due`: how many there are to do on the first day. Nothing is said up to five. */
    load: (when: StartWord, due: number) =>
      due >= 20
        ? `${startWord(when)} 할 일이 ${due}개예요. 다 못 해도 괜찮아요.`
        : due >= 6
          ? `${startWord(when)} 할 일은 ${due}개예요. 나중에 빼도 돼요.`
          : null,
    failed: START_FAILED,
    saidPicked: (n: number) => `${n}개 골랐어요`,
    saidReset: 'AI가 고른 3개로 되돌렸어요',
  },

  /** S-start-12 */
  manual: {
    title: '할 일을 한 줄에 하나씩 적어 주세요',
    placeholder: ['물 한 잔 매일', '산책 20분 주 3번', '스트레칭 월수금', '여권 새로 만들기'],
    note: '여기에 적은 글은 AI로 보내지 않아요.',
    fieldName: '할 일, 한 줄에 하나씩',
    withPlan: {
      name: 'AI가 만든 계획과 함께 쓸지',
      add: 'AI 계획에 더하기',
      only: '내가 적은 것만 쓰기',
      addHelp: 'AI가 만든 계획과 고른 것은 그대로 있어요.',
      onlyHelp: '시작하기 전까지 AI가 만든 계획은 그대로 있어요.',
    },
    chipsTitle: '눌러서 더할 수 있어요',
    chips: [
      '물 한 잔 매일',
      '산책 20분 주 3번',
      '책 10쪽 읽기 매일',
      '스트레칭 월수금',
      '쓴 돈 적기 매일',
    ],
    saidAdded: (line: string) => `${line}, 더했어요`,
    result: '이렇게 저장돼요',
    howOften: '얼마나 자주 할까요?',
    submitEmpty: '하나만 적어도 시작할 수 있어요',
    submit: (n: number, guest: boolean) =>
      `${guest ? '가입하고 ' : ''}${n > 5 ? '먼저 할 것 고르기' : `${n}개로 시작하기`}`,
    submitAdd: (n: number) => `${n}개를 계획에 더하기`,
    submitRemove: '더했던 것 빼기',
    busy: STARTING,
    tooMany: (over: number) => `${over}줄이 남았어요. 지우거나 합쳐 주세요.`,
    failed: START_FAILED,
    /** Names of the areas made from what was written by hand. */
    area: (index: number) => (index === 0 ? '할 일' : `할 일 ${index + 1}`),
    addedArea: '직접 적은 일',
  },

  /** S-start-13 */
  today: {
    date: (date: string, weekday: number) => `${monthDay(date)} ${startDayLetter(weekday)}요일`,
    askAlarm: (when: StartWord) =>
      `${
        when === 'january'
          ? '1월 1일부터예요.'
          : when === 'after_sleep'
            ? '자고 일어나서 시작해요.'
            : '내일부터예요.'
      } 아침 8시에 알려 드릴까요?`,
    alarmYes: '알림 받기',
    alarmNo: '받지 않기',
    alarmSet: '아침 8시에 알려 드릴게요.',
    /** A proposal: the phone does not allow notifications. */
    alarmDenied: '알림은 설정에서 언제든 켤 수 있어요.',
    before: (when: StartWord) =>
      when === 'january'
        ? '1월 1일부터 시작해요. 그 전에 해도 돼요.'
        : when === 'after_sleep'
          ? '자고 일어나서 시작해요. 지금 해도 돼요.'
          : '내일부터예요. 오늘 미리 해도 돼요.',
    /** The second line on the web, which cannot remind anyone. */
    comeBack: '내일 아침에 이 주소로 다시 오면 돼요.',
    allDone: '오늘 할 일을 다 했어요.',
    nothingChosen: '지금 하고 있는 일이 없어요. 계획에서 골라 시작할 수 있어요.',
    allFinished: '고른 일을 다 끝냈어요. 계획에서 다음 할 일을 골라 보세요.',
    restDay: (nextWeekday: number, item: string) =>
      `오늘은 쉬는 날이에요. 다음은 ${startDayLetter(nextWeekday)}요일, ${withParticle(item, '이에요/예요')}.`,
    newPlanSoon: '새 계획은 내일부터예요. 오늘 미리 해도 돼요.',
    firstDayBegun: '첫날을 시작했어요. 나머지는 천천히 해도 돼요.',
    justOne: (item: string) => `하나만 해도 돼요. ${item}부터 해 볼까요?`,
    groups: { due: '기한이 가까운 것', morning: '아침', any: '아무 때나', evening: '저녁' },
    shortWeek: (n: number) => `이번 주는 ${n}번만 하면 돼요`,
    onOtherDays: (n: number) => `고른 것 중 ${n}개는 하는 날에 나와요.`,
    othersInPlan: (n: number) => `나머지 ${n}개는 계획에 있어요.`,
    tab: '오늘',
    tickName: (item: string, done: boolean) => `${item}, ${done ? '했어요' : '아직 안 했어요'}`,
    saidUndone: (item: string) => `${item}, 안 한 것으로 바꿨어요`,
    weekName: (n: number) => (n > 0 ? `이번 주 ${n}번 했어요` : '이번 주 아직 안 했어요'),
  },

  /** S-start-14 */
  plan: {
    print: '인쇄',
    settings: '설정',
    note: '아직 시작하지 않은 일도 함께 셌어요.',
    doing: '하고 있는 일',
    finished: '끝낸 일',
    finishedMark: '끝냄',
    times: (n: number, daily: boolean) => `${n}${daily ? '일' : '번'}`,
    areaName: (area: string, percent: number) => `${area}, ${percent}%`,
    tab: '계획',
  },

  /** S-start-15 */
  area: {
    doing: '하는 중',
    add: '할 일 더하기',
  },

  /** S-start-16 */
  edit: {
    title: '할 일 고치기',
    titleAdd: '할 일 더하기',
    fieldName: '이름',
    placeholder: '할 일',
    howOften: '얼마나 자주 할까요?',
    often: { daily: '매일', weekdays: '요일 정하기', weekly: '일주일에 몇 번', once: '한 번만' },
    timesUnit: '번',
    timesName: (n: number) => `${n}번`,
    when: '언제 할까요?',
    times: { morning: '아침', any: '아무 때나', evening: '저녁' },
    until: '언제까지 할까요?',
    dueSet: '날짜 정하기',
    dueNone: '정하지 않기',
    month: '월',
    day: '일',
    monthOption: (month: number) => `${month}월`,
    dayOption: (day: number) => `${day}일`,
    swap: '다른 것으로 바꾸기',
    stop: '그만하기',
    stopHelp: '계획에는 그대로 남아요. 지금까지 한 것도 지워지지 않아요.',
    begin: (when: StartWord) => `${startWord(when)}부터 하기`,
    nameEmpty: '한 글자 이상 적어 주세요.',
    nameLong: '40자까지 적을 수 있어요.',
    nameFirst: '할 일을 먼저 적어 주세요.',
    noWeekday: '요일을 하나 이상 골라 주세요.',
    saidStarted: (item: string, when: StartWord) => `${item}, ${startWord(when)}부터 해요`,
    saidStopped: (item: string) => `${item}, 그만해요. 계획에는 남아 있어요`,
  },

  /** S-start-17 */
  wish: {
    title: '바라는 것',
    help: '이 문장만 바뀌어요. 할 일은 그대로예요.',
    empty: '비워 두면 저장할 수 없어요. 한 글자라도 적어 주세요.',
  },

  /** S-start-18 */
  period: {
    title: '언제부터 언제까지 할까요?',
    fromNow: (when: 'today' | 'tomorrow') => `${startWord(when)}부터`,
    fromNewYear: '1월 1일부터',
    lastDay: '끝나는 날',
    moved: (n: number) =>
      `기한이 더 뒤였던 ${n}개는 끝나는 날에 맞췄어요. 끝나는 날을 미루면 돌아와요.`,
  },

  /** S-start-19 */
  shape: {
    title: '어떤 모양으로 볼까요?',
    mandalart: '9칸 표',
    taskList: '할 일 목록',
    mindmap: '마인드맵',
    note: '모양을 바꿔도 내용은 같아요.',
  },

  /** S-start-20. To be checked by an expert before the app is public. */
  hard: {
    title: '많이 힘드신가 봐요',
    help: '지금 이야기할 곳이 있어요.',
    line: '자살예방상담전화 109, 24시간',
    phone: '109',
    call: '전화하기',
    fix: '글 고치기',
  },

  /** In docs/screens/README.md, but without a place on a screen yet. */
  notPlaced: {
    backAfterWeek: '계획은 그대로 있어요. 물 한 잔부터 해 볼까요?',
    madeEarlier: '만들어 둔 계획이에요.',
    planLimit: '계획은 50개까지 만들 수 있어요. 안 쓰는 계획을 지우고 다시 눌러 주세요.',
    otherDevice: '직접 적은 계획은 적던 기기에 있어요.',
    confirmedOldPassword: '메일 확인이 끝났어요. 처음 가입할 때 정한 비밀번호로 로그인해 주세요.',
  },
} as const;
