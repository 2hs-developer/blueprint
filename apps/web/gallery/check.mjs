/* global console, process, Buffer, WebSocket, URL, setTimeout, document, NodeFilter */
// Lays the gallery over the approved screens (docs/design/flows/start.html) and
// measures: node apps/web/gallery/check.mjs [folder for pictures]
// 1. every word, button, field and icon within 1px, at 390px, light
// 2. every letter in the middle of its circle (docs/design/year/check-align.mjs)
// 3. nothing sticks out sideways: dark, 320px and double text size
// Fails when one of them does not hold.
import { execFile, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { build, here, out } from './build.mjs';

const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const pictures = process.argv[2] ? resolve(process.argv[2]) : null;
const work = mkdtempSync(join(tmpdir(), 'bp-gallery-'));
if (pictures) mkdirSync(pictures, { recursive: true });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let bad = false;

await build();

const browser = spawn(chrome, [
  '--headless=new',
  '--remote-debugging-port=0',
  '--allow-file-access-from-files',
  '--hide-scrollbars',
  `--user-data-dir=${join(work, 'profile')}`,
  'about:blank',
]);
const address = await new Promise((done, failed) => {
  browser.stderr.on('data', (data) => {
    const found = /ws:\/\/\S+/.exec(String(data));
    if (found) done(found[0]);
  });
  browser.on('error', failed);
  setTimeout(() => failed(new Error('Chrome did not start')), 20000).unref();
});

process.on('exit', () => browser.kill());
setTimeout(() => {
  console.log('Stopped: it took longer than 90 seconds.');
  process.exit(1);
}, 90000).unref();

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((done) => socket.addEventListener('open', done, { once: true }));
  const waiting = new Map();
  let id = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  return (method, params = {}) =>
    new Promise((done, failed) => {
      waiting.set(++id, (message) =>
        message.error
          ? failed(new Error(`${method}: ${message.error.message}`))
          : done(message.result),
      );
      socket.send(JSON.stringify({ id, method, params }));
    });
}
const chromeSend = await connect(address);

async function page(url, width, height) {
  // A window of its own: a tab in the background is never drawn.
  const { targetId } = await chromeSend('Target.createTarget', {
    url: 'about:blank',
    newWindow: true,
    width: 1200,
    height: 1000,
  });
  const send = await connect(`ws://${new URL(address).host}/devtools/page/${targetId}`);
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails)
      throw new Error(
        `${url}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`,
      );
    return result.value;
  };
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.enable');
  await send('Page.navigate', { url });
  for (let tries = 0; tries < 200; tries += 1) {
    if (
      await run('document.readyState==="complete"&&!!document.querySelector("#ph,.st")').catch(
        () => false,
      )
    )
      break;
    await wait(25);
  }
  await run(
    'document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1)))))',
  );
  return {
    run,
    press: async (key, code, shift = false) => {
      const event = { key, code: key, windowsVirtualKeyCode: code, modifiers: shift ? 8 : 0 };
      await send('Input.dispatchKeyEvent', { type: 'keyDown', ...event });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
      await wait(60);
    },
    click: async (x, y) => {
      const event = { x, y, button: 'left', clickCount: 1 };
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...event });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...event });
      await wait(60);
    },
    picture: async (name) => {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(pictures, `${name}.png`), Buffer.from(data, 'base64'));
    },
    close: () => chromeSend('Target.closeTarget', { targetId }),
  };
}

/** Runs in the page: where every word, control and drawing is. */
const measure = (root, left, top) => {
  const found = [];
  const add = (kind, box) => {
    if (box.width && box.height)
      found.push([kind, box.left - left, box.top - top, box.width, box.height]);
  };
  const seen = (element) => element.checkVisibility({ visibilityProperty: true });
  for (const element of root.querySelectorAll('*')) {
    if (!seen(element) && !element.matches('svg')) continue;
    const box = element.getBoundingClientRect();
    if (element.matches('button') && !element.matches('.dim'))
      add(`button ${element.textContent.replace(/\s/g, '')}`, box);
    if (element.matches('input,textarea,select'))
      add(`field ${element.value || element.placeholder}`, box);
    if (element.matches('svg') && !element.matches('.mm svg'))
      add(`icon ${element.innerHTML.replace(/\s|<\/\w+>|\/?>|<|"/g, '').slice(0, 40)}`, box);
    if (
      element.matches(
        '.card,.st-card,.ex,.st-example,.saved,.st-written,.sheet,.st-sheet,.nine > div,.st-nine > div,.bar,.st-progress',
      )
    )
      add('surface', box);
  }
  const words = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node; (node = words.nextNode());) {
    const text = node.data.replace(/\s+/g, ' ').trim();
    if (!text || !seen(node.parentElement) || node.parentElement.closest('option,textarea,style'))
      continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    add(`text ${text}`, range.getBoundingClientRect());
  }
  return found;
};

const ready = 'ready();';
/** Our scene, and how the approved page gets to the same state. */
const SAME = {
  line: 'S=fresh();setStart();',
  'line-unclear':
    "S=fresh({text:'잘 살고 싶어'});setStart();S.unclear=1;S.asked1=1;S.chips=new Set();",
  'line-over':
    "S=fresh({text:'매일 아침 물 한 잔\\n저녁 산책 주 3번\\n'.repeat(11)});setStart();S.over=1;",
  join: "S=fresh({text:LINE,scr:'join',back:['write']});setStart();",
  'mail-join': "S=fresh({text:LINE,scr:'mailjoin',back:['write']});setStart();",
  'mail-join-wrong':
    "S=fresh({text:LINE,scr:'mailjoin',back:['write']});setStart();A.signup();document.activeElement.blur();",
  confirmed: "S=fresh({text:LINE,scr:'pressed'});setStart();",
  making: `${ready}S.scr='making';S.mk='';S.drop=3;`,
  three: ready,
  'three-failed': `${ready}S.err={start:'시작하지 못했어요. 다시 눌러 주세요. 고른 것은 그대로 있어요.'};`,
  pick: `${ready}S.scr='pick';S.back=['start'];`,
  manual:
    "S=fresh();setStart();S.scr='manual';S.hand='물 한 잔 매일\\n산책 20분 주 3번\\n여권 새로 만들기';",
  today: `${ready}S.started=1;S.scr='today';`,
  'today-morning': `${ready}morning();S.ticks[S.items[0].id]=[S.now];`,
  plan: `${ready}morning();S.ticks[S.items[0].id]=[S.now];S.scr='plan';`,
  agree: "S=fresh({text:LINE,scr:'join'});setStart();S.sheet=['agree'];",
  area: `${ready}S.sheet=['area','몸'];`,
  'area-started': `${ready}S.started=1;S.scr='plan';S.sheet=['area','몸'];`,
  edit: `${ready}S.sheet=['edit',S.items.find(i=>i.n==='산책 20분').id];`,
  'edit-once': `${ready}S.sheet=['edit',S.items.find(i=>i.n==='여권 새로 만들기').id];`,
  wish: `${ready}S.sheet=['wish'];`,
  period: `${ready}S.sheet=['period'];`,
  shape: `${ready}S.sheet=['shape'];`,
  hard: "S=fresh({text:'그냥'});setStart();S.sheet=['hard'];",
};
const gallery = pathToFileURL(join(out, 'index.html')).href;
const approved = pathToFileURL(join(here, '../../../docs/design/flows/start.html')).href;
/** The scene shows only the first areas of a long list. */
const SHORTER = ['pick'];
/**
 * Not compared at double text size, on purpose: two chips side by side have 8px
 * inside instead of 16, so fewer of them need two lines, and the boxes of the
 * example grow as much as the text around them.
 */
const OWN_LARGE = ['edit', 'edit-once', 'line'];
const report = [];

async function compare(name, text = 1) {
  const theirs = await page(approved, 1200, 900);
  const ours = await page(`${gallery}?scene=${name}&text=${text}`, 390, 800);
  await theirs.run(`stop();${SAME[name]}S.z=${text};draw();document.activeElement?.blur();0`);
  await wait(400);
  // The phone's clock takes the first 44px of the approved page.
  const a = await theirs.run(
    `(${measure})(PH.querySelector(S.sheet?'.sheet':'.bd').closest(S.sheet?'.sheet':'#ph'),PH.getBoundingClientRect().left,S.sheet&&${text}>1?PH.querySelector('.sheet').getBoundingClientRect().top:PH.getBoundingClientRect().top+44)`,
  );
  const b = await ours.run(
    `document.activeElement?.blur();(${measure})(document.querySelector('dialog[open]')??document.querySelector('main'),0,${text}>1?document.querySelector('dialog[open]')?.getBoundingClientRect().top??0:0)`,
  );
  const clock = a.findIndex(([kind, , y]) => kind.startsWith('text') && y < 0);
  if (clock >= 0) a.splice(clock, 1);
  const order = (list) => {
    const groups = new Map();
    for (const item of list) groups.set(item[0], [...(groups.get(item[0]) ?? []), item]);
    for (const group of groups.values()) group.sort((p, q) => p[2] - q[2] || p[1] - q[1]);
    return groups;
  };
  const [left, right] = [order(a), order(b)];
  const wrong = [];
  let count = 0;
  let worst = 0;
  for (const kind of new Set([...left.keys(), ...right.keys()])) {
    const [p, q] = [left.get(kind) ?? [], right.get(kind) ?? []];
    if (p.length !== q.length && !(SHORTER.includes(name) && p.length > q.length))
      wrong.push(`${kind}: ${p.length} approved, ${q.length} here`);
    for (let at = 0; at < Math.min(p.length, q.length); at += 1) {
      const off = Math.max(...[1, 2, 3, 4].map((side) => Math.abs(p[at][side] - q[at][side])));
      count += 1;
      worst = Math.max(worst, off);
      if (off > 1)
        wrong.push(
          `${kind}: approved ${p[at].slice(1).map(Math.round)} here ${q[at].slice(1).map(Math.round)}`,
        );
    }
  }
  if (wrong.length) bad = true;
  report.push(
    `${wrong.length ? 'DIFFERENT' : 'same'} ${name} x${text}: ${count} places, worst ${worst.toFixed(2)}px${wrong.map((line) => `\n    ${line}`).join('')}`,
  );
  if (pictures) {
    await theirs.picture(`${name}-x${text}-approved`);
    await ours.picture(`${name}-x${text}-here`);
  }
  await Promise.all([theirs.close(), ours.close()]);
}

async function fits(name, theme, text, width) {
  const view = await page(`${gallery}?scene=${name}&theme=${theme}&text=${text}`, width, 800);
  const wide =
    await view.run(`(()=>{const root=document.querySelector('dialog[open]')??document.documentElement;const out=[];
    if(root.scrollWidth>root.clientWidth)out.push('scrolls sideways');
    for(const e of root.querySelectorAll('*')){if(e.closest('svg'))continue;const b=e.getBoundingClientRect();if(b.width&&(b.right>innerWidth+.5||b.left<-.5))out.push(e.className+' '+e.textContent.slice(0,20));
      if(e.children.length===0&&e.scrollWidth>e.clientWidth+1&&e.clientWidth&&!e.matches('input,select'))out.push('cut: '+e.className+' '+e.textContent.slice(0,20))}
    for(const e of root.querySelectorAll('button,select')){const b=e.getBoundingClientRect();if(b.width&&(b.width<43.5||b.height<43.5))out.push('small to press: '+e.className+' '+Math.round(b.width)+'x'+Math.round(b.height)+' '+e.textContent.slice(0,20))}
    return out})()`);
  if (wide.length) {
    bad = true;
    report.push(
      `DOES NOT FIT ${name} ${theme} x${text} ${width}px\n    ${wide.slice(0, 6).join('\n    ')}`,
    );
  }
  if (pictures) await view.picture(`${name}-${theme}-x${text}-${width}`);
  await view.close();
}

/** What cannot be seen in a picture: focus, Escape, the dimmed background, the line. */
async function behaves() {
  const view = await page(`${gallery}?scene=parts`, 390, 800);
  const expect = async (what, expression) => {
    if (await view.run(expression)) return;
    bad = true;
    report.push(`DOES NOT WORK: ${what}`);
  };
  const line = `document.querySelector('.st-buttons').classList.contains('covers')`;
  await expect('a line while something is hidden below', line);
  await view.run('scrollTo(0,1e6)');
  await wait(100);
  await expect('no line at the end', `!${line}`);
  const main = `document.querySelector('.st-buttons .st-main')`;
  const inside = `document.querySelector('dialog[open]')?.contains(document.activeElement)`;
  await view.run(`${main}.focus();${main}.click()`);
  await wait(100);
  await expect('focus on the title of the sheet', `document.activeElement.matches('dialog h2')`);
  await expect(
    'the sheet has the name of its title',
    `(d=>document.getElementById(d.getAttribute('aria-labelledby')).textContent==='첫 번째 창')(document.querySelector('dialog'))`,
  );
  for (let count = 0; count < 5; count += 1) {
    await view.press('Tab', 9, count > 2);
    // The browser itself (its address bar) is part of the round: then nothing on the page has it.
    await expect('Tab stays in the sheet', `${inside}||document.activeElement===document.body`);
  }
  await view.run(`document.querySelector('dialog .st-row').click()`);
  await wait(100);
  await expect(
    'the second sheet starts at its title',
    `document.activeElement.textContent==='두 번째 창'`,
  );
  await expect(
    'a long sheet scrolls inside',
    `(d=>d.scrollHeight>d.clientHeight&&d.getBoundingClientRect().top>=67)(document.querySelector('dialog'))`,
  );
  await view.press('Escape', 27);
  await expect(
    'Escape goes back to the first sheet',
    `document.activeElement.textContent==='첫 번째 창'`,
  );
  await view.click(100, 30);
  await expect('the dimmed background closes', `!document.querySelector('dialog[open]')`);
  await expect('focus returns to what was pressed first', `document.activeElement===${main}`);
  report.push('sheet, focus and line: tried');
  await view.close();
}

async function pool(jobs, size) {
  const left = [...jobs];
  await Promise.all(
    Array.from({ length: size }, async () => {
      for (let job; (job = left.shift());) await job();
    }),
  );
}

async function letters() {
  // The same measurement as for the approved screens, on a page of circles only.
  const view = await page(`${gallery}?scene=parts`, 390, 800);
  const styles = await view.run(
    `[...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(r=>!(r instanceof CSSFontFaceRule)).map(r=>r.cssText).join('\\n')`,
  );
  const circles = await view.run(
    `[...document.querySelectorAll('.st-marks,.st-circles')].map(e=>e.outerHTML).join('')+'<div class="st-marks">'+[1,2,3,4,5,6].map(n=>'<i class="st-mark is-open" data-mark>'+n+'</i><i class="st-mark is-done" data-mark>'+n+'</i>').join('')+'</div>'`,
  );
  await view.close();
  const font = join(
    here,
    '../node_modules/pretendard/dist/web/variable/woff2/PretendardVariable.woff2',
  );
  copyFileSync(font, join(work, 'font.woff2'));
  const file = join(work, 'circles.html');
  writeFileSync(
    file,
    `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>@font-face{font-family:"Pretendard Variable";font-weight:45 920;src:url(font.woff2)}${styles}</style></head><body><main class="st" style="padding:24px;width:390px;background:var(--bp-surface)">${circles}</main></body></html>`,
  );
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [join(here, '../../../docs/design/year/check-align.mjs'), file, work],
    { maxBuffer: 1 << 24 },
  ).catch((error) => {
    bad = true;
    return { stdout: `LETTERS OFF CENTRE\n${error.stdout || error.message}` };
  });
  report.push(
    `letters in circles (limit 0.85px)\n${stdout
      .trim()
      .split('\n')
      .map((line) => `    ${line.split('|')[0]}`)
      .join('\n')}`,
  );
}

const names = [
  ...readFileSync(join(here, 'scenes.tsx'), 'utf8')
    .split('SCENES')[1]
    .matchAll(/^ {2}'?([\w-]+)'?: \{/gm),
].map((match) => match[1]);
const started = Date.now();
await Promise.all([
  letters(),
  behaves(),
  pool(
    [
      ...Object.keys(SAME).flatMap((name) => [
        () => compare(name),
        ...(OWN_LARGE.includes(name) ? [] : [() => compare(name, 2)]),
      ]),
      ...names.flatMap((name) => [
        () => fits(name, 'dark', 1, 390),
        () => fits(name, 'light', 1, 320),
        () => fits(name, 'light', 2, 390),
        () => fits(name, 'light', 1, 1280),
      ]),
    ],
    12,
  ),
]);
await chromeSend('Browser.close').catch(() => undefined);
await wait(500);
try {
  rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
} catch {
  console.log(`Chrome still holds ${work}; it can be deleted later.`);
}
console.log(report.sort().join('\n'));
console.log(`${names.length} scenes, ${Math.round((Date.now() - started) / 1000)}s`);
process.exit(bad ? 1 : 0);
