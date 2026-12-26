import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { START_ICONS, fitsNineBoxes, type StartIcon } from '../src/start/index.js';

describe('parts of the first flow', () => {
  it('draws the icons exactly as docs/screens/common.md §5 has them', () => {
    const rules = readFileSync(
      join(import.meta.dirname, '../../../docs/screens/common.md'),
      'utf8',
    );
    for (const [name, icon] of Object.entries<StartIcon>(START_ICONS)) {
      if (icon.path) expect(rules, name).toContain(`\`${icon.path}\``);
      const row = rules.split('\n').find((line) => icon.path && line.includes(`\`${icon.path}\``));
      if (row) expect(row, name).toContain(`| ${icon.size} / ${icon.line}`);
    }
  });

  it('gives up nine boxes only for long words at large text', () => {
    expect(fitsNineBoxes(['몸', '자격증 시험', '아이들과'], true)).toBe(true);
    expect(fitsNineBoxes(['몸', '자기계발하기'], true)).toBe(false);
    expect(fitsNineBoxes(['자기계발하기'], false)).toBe(true);
  });
});
