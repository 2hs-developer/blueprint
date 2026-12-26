import { isCurrentTerms, TERMS_VERSION } from '@blueprint/shared-types';
import { PROVIDER_NAMES } from './start/copy.js';
import type { SocialProvider } from './start/social.js';

/**
 * Draft notices shown where the terms and the privacy policy will be.
 * The final legal text is the owner's decision and is written before the
 * service is opened to other people.
 */
export interface LegalNotice {
  title: string;
  paragraphs: readonly string[];
}

export type LegalNotices = Record<'terms' | 'privacy', LegalNotice>;

/** For the old sign-up, which still asks for a name and the profile answers. */
export const LEGAL: LegalNotices = {
  terms: {
    title: '서비스 이용약관',
    paragraphs: [
      'Blueprint는 지금 개발 중인 서비스예요. 정식 이용약관 전문은 다른 분들께 공개하기 전에 확정해 이 화면에 올립니다.',
      '지금은 본인의 계획을 만들고 관리하는 용도로만 쓸 수 있고, 서비스 내용은 예고 없이 바뀔 수 있어요.',
    ],
  },
  privacy: {
    title: '개인정보처리방침',
    paragraphs: [
      'Blueprint는 지금 개발 중인 서비스예요. 정식 개인정보처리방침 전문은 다른 분들께 공개하기 전에 확정해 이 화면에 올립니다.',
      '수집하는 정보: 이름, 이메일 주소, 직접 고른 프로필 답(직업·역할, 계획 스타일, 돌아보는 주기), 직접 입력한 계획 내용과 진행 기록, AI 초안과 AI 연결을 쓴 시각. 로그인과 서비스 제공에 쓰고, 소식 받기에 동의하면 소식을 보내는 데도 써요.',
      'AI 초안: 새 계획에 적은 글과 연도를 Google의 AI(Gemini)로 보내요. 이름과 이메일은 보내지 않아요. 지금 쓰는 무료 등급에서는 Google이 이 글을 제품 개선에 쓰고 사람이 읽을 수도 있으니, 건강 · 돈 · 가족 이야기 같은 민감한 내용은 적지 말아 주세요.',
      '맡기는 곳: 계정과 계획은 Supabase에 저장하고, 웹 화면과 AI 연결 서버는 Vercel에서 운영해요. 설정에서 AI 연결 토큰을 만들면, 그 토큰을 넣은 AI가 계획을 읽을 수 있고 허용하면 고칠 수도 있어요.',
      '설정에서 회원탈퇴를 하면 계정과 계획을 바로 지워요.',
      '생년월일·성별·소득 같은 민감한 정보는 묻지 않아요.',
    ],
  },
};

/** Change it together with `NEW_LEGAL`. The server checks the same constant. */
export { TERMS_VERSION };

/**
 * For the new sign-up (D-59: e-mail, password, consent; no name, no answers).
 * The company behind the AI is named here and on no other screen (D-63).
 * A draft, not legal advice: what is still to be checked is in `LEGAL_TO_CHECK`.
 */
const NEW_LEGAL: LegalNotices = {
  terms: {
    title: '이용약관',
    paragraphs: [
      'Blueprint는 지금 개발 중인 서비스예요. 정식 이용약관 전문은 다른 분들께 공개하기 전에 확정해 이 화면에 올립니다.',
      '생성형 AI를 써요. "내 계획 만들기"를 누르면 AI가 적은 글을 읽고 계획을 만들어요. AI가 만든 계획은 틀리거나 나에게 안 맞을 수 있으니, 시작하기 전에 보고 고쳐 주세요. AI 없이 직접 적어서 시작할 수도 있어요.',
      '지금은 본인의 계획을 만들고 관리하는 용도로만 쓸 수 있고, 서비스 내용은 예고 없이 바뀔 수 있어요.',
    ],
  },
  privacy: {
    title: '개인정보 수집과 이용',
    paragraphs: [
      'Blueprint는 지금 개발 중인 서비스예요. 정식 개인정보 처리방침 전문은 다른 분들께 공개하기 전에 확정해 이 화면에 올립니다.',
      '모으는 정보: 이메일 주소, 직접 적은 글과 계획, 진행 기록과 메모, 약관에 동의한 때와 그 약관의 날짜, AI 기능과 AI 연결을 쓴 시각. 비밀번호는 알아볼 수 없게 바꿔 저장해요. 이름은 묻지 않아요.',
      '쓰는 곳: 로그인, 계획을 만들고 보여 주는 일, 한 사람이 AI를 너무 많이 쓰지 않게 막는 일에만 써요.',
      'AI가 읽는 글: "내 계획 만들기"를 누르면 적은 글, 계획하는 해, 시작하는 날을 Google의 AI(Gemini)로 보내요. 받는 곳은 미국에 있는 Google LLC이고, 버튼을 누를 때마다 인터넷으로 보내요. 이메일은 보내지 않아요. 지금 쓰는 무료 등급에서는 Google이 이 글을 제품 개선에 쓰고 사람이 읽을 수도 있으니, 개인정보나 민감한 정보는 적지 마세요. "AI 없이 직접 적기"에 적은 글은 AI로 보내지 않아요.',
      '시작하기 전의 글과 계획: 마지막으로 보낸 글, AI가 만든 계획과 고친 것, 고른 할 일, 만들기가 어디까지 됐는지를 서버에 둬요. 계획을 시작하거나 버리면 바로 지워요. 7일 동안 그대로 두면 더는 볼 수 없고, 그 뒤에 차례로 지워요.',
      '이 기기에 두는 것: 가입하기 전에 적은 글은 이 기기에만 있어요. 적은 글과 가입할 때 적은 이메일은 계획을 시작하거나 로그아웃하면 지우고, 7일이 지나면 다음에 열 때 지워요.',
      '맡기는 곳: 계정과 계획은 Supabase에 저장하고, 웹 화면과 AI 연결 서버는 Vercel에서 운영해요. 설정에서 AI 연결 토큰을 만들면, 그 토큰을 넣은 AI가 계획을 읽을 수 있고 허용하면 고칠 수도 있어요.',
      '두는 기간: 회원탈퇴를 할 때까지 둬요. 설정에서 회원탈퇴를 하면 계정과 계획, 시작하기 전의 글까지 바로 지워요.',
      '동의하지 않아도 돼요. 다만 이메일과 적은 글을 저장하지 않으면 계획을 이어서 볼 수 없어서, 동의하지 않으면 가입할 수 없어요.',
    ],
  },
};

const LEAVING: Record<SocialProvider, string> = {
  kakao:
    '회원탈퇴를 하면 카카오와의 연결도 끊어요. 끊지 못했으면 카카오계정 설정에서 끊을 수 있어요.',
  google: 'Google과의 연결은 Google 계정 설정에서 끊을 수 있어요.',
};

/** What a simple login adds: only what the switched-on companies give us (issue #13). */
const socialParagraph = (providers: readonly SocialProvider[]) => {
  const names = providers.map((provider) => PROVIDER_NAMES[provider]).join('나 ');
  return [
    `간편 로그인: ${names}로 로그인하면 그 회사에서 이메일 주소와 그 주소를 확인했는지, 회원 번호를 받아요. 로그인하고 내 계정을 찾는 데만 써요. 이름과 사진은 달라고 하지 않아요. 로그인할 때 그 회사는 Blueprint를 쓴다는 것을 알게 돼요. 적은 글과 계획은 그 회사에 보내지 않아요.`,
    '같은 이메일로 이미 가입했고 그 회사가 확인한 주소이면 한 계정으로 합쳐요.',
    ...providers.map((provider) => LEAVING[provider]),
  ].join(' ');
};

/**
 * Both texts exist until the new first flow is on everywhere: a person must
 * read what is true for the sign-up they are in. `socials`: the simple logins
 * of this build. None: the text is the one without them, letter for letter.
 *
 * `TERMS_VERSION` stays when one is switched on. Nothing changes for who signs
 * in by e-mail, and a new person agrees to the text with this paragraph in it.
 */
export function legalNotices(
  signUp: 'old' | 'new',
  socials: readonly SocialProvider[] = [],
): LegalNotices {
  if (signUp === 'old') return LEGAL;
  if (socials.length === 0) return NEW_LEGAL;
  const { terms, privacy } = NEW_LEGAL;
  const [about = '', collected = '', ...rest] = privacy.paragraphs;
  return {
    terms,
    privacy: { ...privacy, paragraphs: [about, collected, socialParagraph(socials), ...rest] },
  };
}

/** What an expert must check before the service is opened. Never shown to people. */
export const LEGAL_TO_CHECK = [
  'One required consent for storing and for sending text to an AI company abroad: is that enough, or is a separate consent needed (개인정보 보호법 제28조의8)?',
  'Who receives the text: Google LLC, United States, its contact address, and how long it keeps the text. Taken from general knowledge, not from a contract.',
  'The free tier, where Google may use the text and people may read it: may it be used at all once the service is public (D-27)?',
  'Supabase and Vercel: legal names, countries and regions, and whether their processing is also a transfer abroad.',
  'Wishes about health, belief or family can be sensitive data (제23조) even though the screen asks not to write them.',
  'Whether the notice that a generative AI is used is worded and placed as 인공지능기본법 제31조 asks.',
  'The minimum age and the consent of a parent under 14: neither sign-up asks for an age.',
  'Backups of the database: "바로 지워요" is true for the tables only.',
  'Simple login: is the text on S-start-06 enough for what Kakao and Google give us, also for a member who first signed up by e-mail and later presses one of them? Kakao asks for its own consent to a transfer abroad (개인정보 국외이전), because Supabase stores the address.',
  'What the full policy still lacks: the person in charge, how to ask for access or correction, the rights of the person.',
] as const;

/**
 * Whether the login itself remembers an agreement to this text, given on the
 * sign-up screen (`signUp({ terms_version })`). Then `agreeToTerms` may write it
 * down without asking. An account of the old sign-up agreed to other words.
 */
export function agreedAtSignUp(metadata: Record<string, unknown> | null | undefined): boolean {
  return isCurrentTerms(metadata?.terms_version);
}
