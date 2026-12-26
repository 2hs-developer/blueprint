/**
 * Words around a plan that have no place in docs/screens yet: what older plans
 * can do and the approved screens do not show. "계획", never "보드", as on the
 * approved screens. They are proposals until the owner has seen them.
 */
export const PLAN_WORDS = {
  /** Under the plan: the others, and what can be done with this one. */
  plans: '내 계획',
  thisPlan: '이 계획 관리',
  thisPlanHelp: '이름, 복제, 보관, 삭제',
  newPlan: '새 계획 만들기',
  archived: '보관한 계획',
  archivedNow: '보관한 계획이에요.',
  addArea: '영역 더하기',
  editArea: '이 영역 고치기',
  more: '메모와 기록 보기',
  empty: '아직 적은 것이 없어요.',
} as const;
