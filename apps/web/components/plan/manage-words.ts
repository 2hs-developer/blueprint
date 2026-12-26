/**
 * `COPY` (packages/client/src/copy.ts) still calls a plan "보드" in these. Move
 * them there, then delete this file.
 */
export const MANAGE_WORDS = {
  renameLabel: '계획 이름',
  duplicateHelp: '목표를 그대로 옮긴 새 계획을 만들어요. 기록은 옮기지 않아요.',
  removeTitle: '이 계획을 삭제할까요?',
  missing: '계획을 찾을 수 없어요',
} as const;
