// Builds start.html: the first flow, tapped through from the first line to the first tick.
// node docs/design/flows/build-start.mjs   (edit start-src.html; the fonts come from ../year/decide.html)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = readFileSync(join(here, '../year/decide.html'), 'utf8').match(/@font-face\{[^}]*\}/g).join('\n');
writeFileSync(join(here, 'start.html'), readFileSync(join(here, 'start-src.html'), 'utf8').replace('/*FONTS*/', () => fonts));
