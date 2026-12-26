// Measures how far each week letter's ink sits from the centre of its circle, in real pixels.
// node docs/design/year/check-align.mjs <file.html> <scratch folder>
// Prints the worst offset for common display scales; fails above 0.85 CSS px (one physical pixel at 125% is 0.8 and cannot be avoided).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [file, scratch] = process.argv.slice(2);
const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const exec = promisify(execFile);
const run = async (args, id) => (await exec(chrome, ['--headless=new', '--hide-scrollbars', `--user-data-dir=${join(scratch, 'align-' + id)}`, ...args], { maxBuffer: 1 << 26, timeout: 40000 })).stdout;

function png(path) {
  const b = readFileSync(path); let p = 8, w, h, ch; const parts = [];
  while (p < b.length) { const n = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + n);
    if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ch = d[9] === 6 ? 4 : 3; } if (t === 'IDAT') parts.push(d); p += 12 + n; }
  const r = inflateSync(Buffer.concat(parts)), s = w * ch, o = Buffer.alloc(h * s);
  for (let y = 0; y < h; y++) { const f = r[y * (s + 1)]; for (let x = 0; x < s; x++) {
    const a = x >= ch ? o[y * s + x - ch] : 0, u = y ? o[(y - 1) * s + x] : 0, c = x >= ch && y ? o[(y - 1) * s + x - ch] : 0;
    const q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c);
    o[y * s + x] = r[y * (s + 1) + 1 + x] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f]; } }
  return { w, h, at: (x, y) => { const i = y * s + x * ch; return [o[i], o[i + 1], o[i + 2]]; } };
}

const html = readFileSync(resolve(file), 'utf8').replace('</body>', `<script>document.fonts.ready.then(()=>{document.title='x';const r=[...document.querySelectorAll('[data-mark]')].map(e=>{const b=e.getBoundingClientRect();return [e.textContent,b.left+scrollX,b.top+scrollY,b.width,b.height]});document.body.insertAdjacentHTML('beforeend','<pre id="boxes" hidden>'+JSON.stringify(r)+'</pre>')})</script></body>`);
const copy = join(scratch, 'align.html'); writeFileSync(copy, html);
const url = pathToFileURL(copy).href;
let bad = false;
// Marks below 4390px are not measured; no marks at all is an error.
const lines = await Promise.all([1, 1.25, 1.5, 2, 3].map(async (scale) => {
  const shot = join(scratch, `align-${scale}.png`), size = '--window-size=1000,4400', dpr = `--force-device-scale-factor=${scale}`;
  const dom = await run([size, dpr, '--virtual-time-budget=3000', '--dump-dom', url], scale);
  const boxes = JSON.parse(dom.match(/<pre id="boxes"[^>]*>(\[.*?\])<\/pre>/)[1]).filter(([, , y, , h]) => y + h < 4390);
  await run([size, dpr, '--virtual-time-budget=3000', `--screenshot=${shot}`, url], scale);
  const im = png(shot); const off = [];
  for (const [t, x, y, w, h] of boxes) {
    const m = 0.2; const X0 = Math.round((x + w * m) * scale), X1 = Math.round((x + w * (1 - m)) * scale), Y0 = Math.round((y + h * m) * scale), Y1 = Math.round((y + h * (1 - m)) * scale);
    const bg = im.at(X0, Y0); let l = 1e9, r = -1, u = 1e9, d = -1;
    for (let j = Y0; j < Y1; j++) for (let i = X0; i < X1; i++) { const c = im.at(i, j); if (Math.abs(c[0] - bg[0]) + Math.abs(c[1] - bg[1]) + Math.abs(c[2] - bg[2]) > 150) { l = Math.min(l, i); r = Math.max(r, i + 1); u = Math.min(u, j); d = Math.max(d, j + 1); } }
    off.push([t, (l + r) / 2 / scale - (x + w / 2), (u + d) / 2 / scale - (y + h / 2)]);
  }
  const by = {}; for (const [t, dx, dy] of off) (by[t] ??= []).push([dx, dy]);
  const worst = off.reduce((a, b) => Math.max(Math.abs(b[1]), Math.abs(b[2])) > Math.max(Math.abs(a[1]), Math.abs(a[2])) ? b : a);
  const max = Math.max(Math.abs(worst[1]), Math.abs(worst[2])); if (max > 0.85) bad = true;
  return (`x${scale} marks ${off.length} worst ${worst[0]} dx ${worst[1].toFixed(2)} dy ${worst[2].toFixed(2)} | ` + Object.entries(by).map(([t, v]) => t + ' ' + v.map((o) => o[1].toFixed(1)).filter((o, i, a) => a.indexOf(o) === i).join('/')).join('  '));
}));
console.log(lines.join('\n'));
process.exit(bad ? 1 : 0);
