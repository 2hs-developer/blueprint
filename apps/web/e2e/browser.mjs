/* global process, Buffer, WebSocket, URL, setTimeout */
// Headless Chrome with real mouse and keyboard events, without a library.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const chrome = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

async function connect(url, onEvent = () => undefined) {
  const socket = new WebSocket(url);
  await new Promise((done) => socket.addEventListener('open', done, { once: true }));
  const waiting = new Map();
  let id = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return onEvent(message);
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

export async function openBrowser() {
  const child = spawn(chrome, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--hide-scrollbars',
    '--lang=ko',
    `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bp-e2e-'))}`,
    'about:blank',
  ]);
  process.on('exit', () => child.kill());
  const address = await new Promise((done, failed) => {
    child.stderr.on('data', (data) => {
      const found = /ws:\/\/\S+/.exec(String(data));
      if (found) done(found[0]);
    });
    child.on('error', failed);
    setTimeout(() => failed(new Error('Chrome did not start')), 20000).unref();
  });
  const browser = await connect(address);

  /** A person with a browser of their own: no shared login or storage. */
  async function person({ width = 390, height = 844, dark = false, text = 1, now = null } = {}) {
    const { browserContextId } = await browser('Target.createBrowserContext');
    const { targetId } = await browser('Target.createTarget', {
      url: 'about:blank',
      browserContextId,
      newWindow: true,
      width: 1300,
      height: 1000,
    });
    const problems = [];
    const send = await connect(
      `ws://${new URL(address).host}/devtools/page/${targetId}`,
      ({ method, params }) => {
        if (method === 'Runtime.exceptionThrown') {
          problems.push(
            params.exceptionDetails.exception?.description ?? params.exceptionDetails.text,
          );
        }
        if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
          problems.push(params.args.map((arg) => arg.value ?? arg.description).join(' '));
        }
      },
    );
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Seoul' });
    const look = (options) =>
      send('Emulation.setEmulatedMedia', {
        features: [
          { name: 'prefers-color-scheme', value: options.dark ? 'dark' : 'light' },
          { name: 'prefers-reduced-motion', value: 'reduce' },
        ],
      });
    const size = (w, h) =>
      send('Emulation.setDeviceMetricsOverride', {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: false,
      });
    // The badge of `next dev` would cover the tabs.
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `addEventListener('DOMContentLoaded',()=>document.head.append(Object.assign(document.createElement('style'),{textContent:'nextjs-portal{display:none}'})))`,
    });
    await look({ dark });
    await size(width, height);
    // The clock of this person, and the text size set in the browser.
    let clockScript = null;
    const setNow = async (at) => {
      if (clockScript) {
        await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clockScript });
        clockScript = null;
      }
      if (!at) return;
      const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `(()=>{const R=Date,off=${Date.parse(at)}-R.now();class D extends R{constructor(...a){a.length?super(...a):super(R.now()+off)}static now(){return R.now()+off}}window.Date=D})()`,
      });
      clockScript = identifier;
    };
    await setNow(now);
    let textScript = null;
    const setText = async (scale) => {
      const css = `document.documentElement.style.fontSize='${16 * scale}px'`;
      if (textScript)
        await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: textScript });
      ({ identifier: textScript } = await send('Page.addScriptToEvaluateOnNewDocument', {
        source: `new MutationObserver((_, o)=>{if(document.documentElement){${css};o.disconnect()}}).observe(document,{childList:true});if(document.documentElement)${css}`,
      }));
      await run(`${css};window.dispatchEvent(new Event('resize'))`);
    };

    const run = async (expression) => {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      });
      if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      }
      return result.value;
    };
    if (text !== 1) await setText(text);

    const until = async (expression, name = expression, ms = 8000) => {
      const end = Date.now() + ms;
      for (;;) {
        if (await run(expression).catch(() => false)) return;
        if (Date.now() > end) {
          const seen = await run('document.body.innerText').catch(() => '');
          throw new Error(`waited for ${name}\n--- on screen ---\n${seen.slice(0, 900)}`);
        }
        await wait(25);
      }
    };
    /** Inside an open sheet when there is one, like a person sees it. */
    const FIND = `(name)=>{const top=[...document.querySelectorAll('dialog[open]')].at(-1)??document;
      const flat=(s)=>s.replace(/\\s+/g,' ').trim();
      const all=[...top.querySelectorAll('button,a,[role=checkbox],textarea,input,select')].filter(e=>e.checkVisibility());
      const label=(e)=>flat(e.getAttribute('aria-label')||e.labels?.[0]?.textContent||e.textContent||'');
      return all.find(e=>label(e)===name||flat(e.textContent)===name)??all.find(e=>label(e).startsWith(name)||flat(e.textContent).startsWith(name))}`;
    const at = async (name) => {
      await until(`!!(${FIND})(${JSON.stringify(name)})`, `“${name}”`);
      return run(
        `(()=>{const e=(${FIND})(${JSON.stringify(name)});e.scrollIntoView({block:'center',behavior:'instant'});const b=e.getBoundingClientRect();return[b.x+b.width/2,b.y+b.height/2]})()`,
      );
    };
    const click = async (x, y) => {
      const event = { x, y, button: 'left', clickCount: 1 };
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...event });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...event });
      await wait(60);
    };
    const KEYS = { Tab: 9, Enter: 13, Escape: 27, Backspace: 8, ' ': 32 };
    const me = {
      send,
      run,
      until,
      problems,
      setNow,
      setText,
      size,
      look,
      click,
      async go(url) {
        await send('Page.navigate', { url });
        await until('document.readyState==="complete"');
      },
      press: async (name) => click(...(await at(name))),
      async key(key, modifiers = 0) {
        const event = { key, code: key, windowsVirtualKeyCode: KEYS[key], modifiers };
        await send('Input.dispatchKeyEvent', {
          type: 'keyDown',
          ...event,
          ...(key === 'Enter' ? { text: '\r' } : {}),
        });
        await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
        await wait(40);
      },
      /** Replaces what is in a field, by selecting all and typing. */
      async type(name, value) {
        await me.press(name);
        await run('document.activeElement.select?.()');
        if (value) await send('Input.insertText', { text: value });
        else await me.key('Backspace');
        await wait(60);
      },
      sees: (words, ms) =>
        until(
          `document.body.innerText.replace(/\\s+/g,' ').includes(${JSON.stringify(words)})`,
          `“${words}”`,
          ms,
        ),
      has: (words) =>
        run(`document.body.innerText.replace(/\\s+/g,' ').includes(${JSON.stringify(words)})`),
      offline: (on) =>
        send('Network.emulateNetworkConditions', {
          offline: on,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        }),
      async picture(file) {
        const { data } = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(file, Buffer.from(data, 'base64'));
      },
      close: () => browser('Target.disposeBrowserContext', { browserContextId }),
    };
    return me;
  }
  return { person, stop: () => child.kill() };
}
