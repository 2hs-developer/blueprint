import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { bottomSpace } from '../src/index.js';

// docs/design/writing.md: what the owner pointed out once must not come back.

const root = fileURLToPath(new URL('../../..', import.meta.url));
const FOLDERS = [
  'packages/client/src',
  'packages/core/src',
  'apps/web/app',
  'apps/web/components',
  'apps/web/lib',
  'apps/mobile/app',
  'apps/mobile/src',
];
const files = FOLDERS.flatMap((folder) =>
  readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.(tsx?|css)$/.test(name))
    .map((name) => join(folder, name)),
);
/** Without comments, which nobody sees on a screen. */
const code = new Map(
  files.map((name) => [
    name,
    readFileSync(join(root, name), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, ''),
  ]),
);
const having = (pattern: RegExp) =>
  [...code].filter(([, text]) => pattern.test(text)).map(([name]) => name.replaceAll('\\', '/'));

describe('words on the screens', () => {
  it.each([
    ['계정으로 로그인해요', /계정으로 로그인해요/],
    ['리마인드 (알림)', /['"`>][^'"`<\n]*리마인드/],
    ['guesses and chatter', /바쁜가 봐요|잘 가지고 있어요|수고했어요|함께해 주셔서/],
    [
      'answers instead of actions',
      /['"]괜찮아요['"]|['"]내일 할게요['"]|['"]그만두기['"],?\s*\n\s*undo/,
    ],
    ['이것만 확인해 주세요', /이것만 확인해 주세요/],
  ])('never says %s', (_, pattern) => {
    expect(having(pattern)).toEqual([]);
  });

  it('calls a plan 계획, not 보드', () => {
    // These two change the old word of saved texts into the new one.
    const allowed = /manage-words|plan\/words|plan\/today-tab/;
    expect(having(/['"`>][^'"`<\n]*보드/).filter((name) => !allowed.test(name))).toEqual([]);
  });
});

describe('space at the edges', () => {
  it('is added to the bar of the phone', () => {
    expect(bottomSpace(48, 24)).toBe(64);
    expect(bottomSpace(0, 24)).toBe(24);
  });

  it('is never the larger one of the two', () => {
    expect(having(/Math\.max\([^)]*,\s*insets\.(top|bottom)\s*\)/)).toEqual([]);
    expect(having(/env\(safe-area-inset-(top|bottom)\)(?! \+)/)).toEqual([]);
  });
});
