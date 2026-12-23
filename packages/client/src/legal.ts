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
      '수집하는 정보: 이름, 이메일 주소, 직접 고른 프로필 답(직업·역할, 계획 스타일, 돌아보는 주기), 직접 입력한 계획 내용. 로그인과 서비스 제공에만 써요.',
      '생년월일·성별·소득 같은 민감한 정보는 묻지 않아요.',
    ],
  },
};
