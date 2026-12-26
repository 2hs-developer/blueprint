// Builds daily.html: every day after the first, falling behind, coming back, fitting the plan to me.
// node docs/design/flows/build-daily.mjs   (edit daily-src.html)
// The look, the icons, the dates and the reading of "매일" come straight from start-src.html, so the approved screens cannot drift.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(join(here, f), 'utf8');
const start = read('start-src.html');
const between = (a, b) => {
  const i = start.indexOf(a), j = start.indexOf(b, i);
  if (i < 0 || j < 0) throw new Error(`start-src.html no longer has: ${i < 0 ? a : b}`);
  return start.slice(i, j);
};
const line = (name) => {
  const l = start.split(/\r?\n/).find((x) => x.startsWith(`const ${name}=`));
  if (!l) throw new Error(`start-src.html no longer has: const ${name}`);
  return l;
};
const parts = {
  FONTS: read('../year/decide.html').match(/@font-face\{[^}]*\}/g).join('\n'),
  CSS: between(':root{', '</style>'),
  BASE: between('const $=s=>', 'const LONG='),
  PIECES: ['os', 'H', 'gear', 'btn', 'link', 'nine', 'mark', 'SH', 'curve', 'hdr', 'ok', 'dates', 'edge'].map(line).join('\n'),
  READ: between('const TITLE=', 'let mid=1000;'),
};
writeFileSync(join(here, 'daily.html'), read('daily-src.html').replace(/\/\*(FONTS|CSS|BASE|PIECES|READ)\*\//g, (_, k) => parts[k]));
