/* global console, document, NodeFilter, URL */
// Lays the running app over the approved page (docs/design/flows/start.html),
// the way gallery/check.mjs does for the parts.
import { fileURLToPath, pathToFileURL } from 'node:url';
import { wait } from './browser.mjs';

const FILE = pathToFileURL(
  fileURLToPath(new URL('../../../docs/design/flows/start.html', import.meta.url)),
).href;

/** Runs in the page: where every word, control and surface is. */
const measure = (root, left, top) => {
  const found = [];
  const add = (kind, box) => {
    if (box.width && box.height)
      found.push([kind, box.left - left, box.top - top, box.width, box.height]);
  };
  const seen = (element) =>
    element.checkVisibility({ visibilityProperty: true }) && !element.closest('.sr-only');
  for (const element of root.querySelectorAll('*')) {
    if (!seen(element)) continue;
    const box = element.getBoundingClientRect();
    if (element.matches('button') && !element.matches('.dim'))
      add(`button ${element.textContent.replace(/\s/g, '')}`, box);
    if (element.matches('input,textarea,select'))
      add(`field ${element.value || element.placeholder}`, box);
    if (
      element.matches(
        '.card,.st-card,.st-area,.ex,.st-example,.saved,.st-written,.sheet,.st-sheet,.nine > div,.st-nine > div,.bar,.st-progress',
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

export async function openApproved(browser) {
  const page = await browser.person({ width: 1200, height: 900 });
  await page.go(FILE);

  /**
   * `setup`: how the approved page gets there. `but`: kinds that differ on
   * purpose (part of the text). `down`: how much lower all but the title stands here.
   */
  return async function sameAs(person, name, setup, but = [], down = 0) {
    await page.run(`stop();${setup}draw();document.activeElement?.blur();0`);
    await wait(350);
    const theirs = await page.run(
      `(${measure})(PH.querySelector(S.sheet?'.sheet':'.bd').closest(S.sheet?'.sheet':'#ph'),PH.getBoundingClientRect().left,PH.getBoundingClientRect().top+44)`,
    );
    const ours = await person.run(
      `document.activeElement?.blur();(${measure})(document.querySelector('dialog[open]')??document.querySelector('main'),0,document.querySelector('dialog[open]')?0:-scrollY)`,
    );
    const clock = theirs.findIndex(([kind, , y]) => kind.startsWith('text') && y < 0);
    if (clock >= 0) theirs.splice(clock, 1);
    const groups = (list) => {
      const map = new Map();
      for (const item of list) map.set(item[0], [...(map.get(item[0]) ?? []), item]);
      for (const group of map.values()) group.sort((p, q) => p[2] - q[2] || p[1] - q[1]);
      return map;
    };
    for (const item of theirs) if (item[2] > 50) item[2] += down;
    const [left, right] = [groups(theirs), groups(ours)];
    const wrong = [];
    let count = 0;
    for (const kind of new Set([...left.keys(), ...right.keys()])) {
      if (but.some((part) => kind.includes(part))) continue;
      const [p, q] = [left.get(kind) ?? [], right.get(kind) ?? []];
      if (p.length !== q.length) wrong.push(`${kind}: ${p.length} approved, ${q.length} here`);
      for (let at = 0; at < Math.min(p.length, q.length); at += 1) {
        count += 1;
        if ([1, 2, 3, 4].some((side) => Math.abs(p[at][side] - q[at][side]) > 1)) {
          wrong.push(
            `${kind}: approved ${p[at].slice(1).map(Math.round)} here ${q[at].slice(1).map(Math.round)}`,
          );
        }
      }
    }
    if (wrong.length)
      throw new Error(`${name} is not as approved\n    ${wrong.slice(0, 12).join('\n    ')}`);
    console.log(`      ${name}: ${count} places as approved`);
  };
}
