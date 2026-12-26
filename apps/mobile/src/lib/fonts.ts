import type { FontSource } from 'expo-font';

/**
 * Pretendard (SIL OFL 1.1, assets/fonts/Pretendard-LICENSE.txt), the static
 * files of its npm package. Each weight is a family of its own: with
 * `fontWeight` on top, Android would draw it bold a second time.
 */
export const FONT = {
  regular: 'Pretendard-Regular',
  medium: 'Pretendard-Medium',
  bold: 'Pretendard-Bold',
} as const;

/* eslint-disable @typescript-eslint/no-require-imports -- how Metro bundles files */
export const FONT_FILES: Record<string, FontSource> = {
  [FONT.regular]: require('pretendard/dist/public/static/Pretendard-Regular.otf'),
  [FONT.medium]: require('pretendard/dist/public/static/Pretendard-Medium.otf'),
  [FONT.bold]: require('pretendard/dist/public/static/Pretendard-Bold.otf'),
};
/* eslint-enable @typescript-eslint/no-require-imports */
