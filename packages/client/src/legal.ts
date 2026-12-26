/**
 * Draft notices shown where the terms and the privacy policy will be.
 * The final legal text is the owner's decision and is written before the
 * service is opened to other people.
 */
export interface LegalNotice {
  title: string;
  paragraphs: readonly string[];
}

export const LEGAL: Record<'terms' | 'privacy', LegalNotice> = {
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
