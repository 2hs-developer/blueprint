// Builds first.html: what a person who is not signed in meets first.
// node docs/design/flows/first-build.mjs   (edit first-src.html; the fonts come from ../year/decide.html)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = readFileSync(join(here, '../year/decide.html'), 'utf8').match(/@font-face\{[^}]*\}/g).join('\n');
// The mark of Google is their own file, kept in one place.
const google = readFileSync(join(here, '../../../packages/client/src/start/provider-look.ts'), 'utf8').match(/google:\s*'(data:image\/png;base64,[^']+)'/)[1];
writeFileSync(join(here, 'first.html'), readFileSync(join(here, 'first-src.html'), 'utf8').replace('/*FONTS*/', () => fonts).replace('/*GOOGLE*/', () => google));
