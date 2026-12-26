// Renders year.html to PNG at 2x with a local headless Chrome, and checks every phone.
// node docs/design/year/render.mjs [folder with the Pretendard woff2 files]
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const fonts = resolve(process.argv[2] ?? join(here, '../../../apps/web/node_modules/pretendard/dist/web/static/woff2'));
const temp = mkdtempSync(join(tmpdir(), 'year-'));
const page = join(temp, 'year.html');
writeFileSync(page, readFileSync(join(here, 'year.html'), 'utf8').replaceAll('FONTDIR', pathToFileURL(fonts).href));

const chrome = spawn(process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--remote-debugging-port=0', '--allow-file-access-from-files', '--hide-scrollbars',
  `--user-data-dir=${join(temp, 'profile')}`, 'about:blank',
]);
const port = await new Promise((done) => {
  chrome.stderr.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(String(d)); if (m) done(m[1]); });
});
const target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((done) => { ws.onopen = done; });
let id = 0;
const send = (method, params = {}) => new Promise((done, fail) => {
  const me = ++id;
  const on = (e) => { const m = JSON.parse(e.data); if (m.id === me) { ws.removeEventListener('message', on); if (m.error) fail(m.error); else done(m.result); } };
  ws.addEventListener('message', on);
  ws.send(JSON.stringify({ id: me, method, params }));
});
const run = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
};
await send('Emulation.setDeviceMetricsOverride', { width: 2000, height: 1200, deviceScaleFactor: 2, mobile: false });
await send('Page.navigate', { url: pathToFileURL(page).href });
await new Promise((r) => setTimeout(r, 1500));
console.log('fonts', await run(`document.fonts.ready.then(() => [...document.fonts].map((f) => f.weight + f.status).join(' '))`));
// Overflow, small touch targets, and how much room is left above the tab bar or button.
console.log(await run(`[...document.querySelectorAll('#single > div')].map((d) => {
  const p = d.firstElementChild, b = p.querySelector('.bd'), box = p.getBoundingClientRect(), out = [];
  if (p.scrollHeight > p.clientHeight) out.push('TOO TALL by ' + (p.scrollHeight - p.clientHeight));
  for (const e of p.querySelectorAll('*')) {
    const r = e.getBoundingClientRect();
    if (r.right > box.right + 1 || e.scrollWidth > e.clientWidth + 1 && e.clientWidth) out.push('wide: ' + e.className + ' ' + e.textContent.slice(0, 20));
    if (e.matches('.tap,.ck,.row,.btn,.link,.area,.quiet span,.cal .d,.nine div,.four div,.tabs div') && !e.closest('.ex') && (r.height < 44 || r.width < 44)) out.push('small: ' + e.className + ' ' + r.width + 'x' + r.height);
  }
  if (p.querySelector('.hd').getBoundingClientRect().height !== 48) out.push('header squeezed');
  const last = b.lastElementChild.getBoundingClientRect().bottom;
  return d.id + ' free ' + Math.round(b.getBoundingClientRect().bottom - last) + ' rows ' + p.querySelectorAll('.row').length + ' ' + out.join(' | ');
}).join('\\n')`));

const names = {
  s1: 'scene-1-before-signup', s2: 'scene-2-first-look', s2b: 'scene-2-box-opened', s3: 'scene-3-first-morning',
  s4: 'scene-4-ordinary-morning', s5: 'scene-5-bad-week', s6: 'scene-6-back-after-22-days', s7: 'scene-7-half-year',
  list: 'scene-7-list', s8: 'scene-8-year-end', area: 'area-body', areaAdd: 'area-body-adding', item1: 'item-passport',
  item1b: 'item-passport-typing', item2: 'item-walk', today20: 'today-20', year: 'year', q1: 'q1-start-three',
  q2: 'q2-daily-number', q3: 'q3-progress', q4: 'q4-before-signup',
};
for (const [key, file] of Object.entries(names)) {
  const clip = await run(`(() => { const r = document.getElementById('${key}').getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, scale: 1 }; })()`);
  const { data } = await send('Page.captureScreenshot', { format: 'png', clip, captureBeyondViewport: true });
  writeFileSync(join(here, `${file}.png`), Buffer.from(data, 'base64'));
}
await send('Browser.close').catch(() => {});
process.exit(0);
