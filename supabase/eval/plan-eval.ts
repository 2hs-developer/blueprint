/**
 * Measures the make-plan prompt on invented lines. Calls the real model, so it
 * is run by hand and is not part of `pnpm test`.
 *
 *   node supabase/eval/plan-eval.ts --env .env --out <dir>            all lines, one call each
 *   node supabase/eval/plan-eval.ts --env .env --prompt before ...    the first prompt instead
 *   node supabase/eval/plan-eval.ts --from <dir>                      score saved answers, no calls
 *
 * --cases a,b picks lines, --max-calls N caps the calls (default 30), --model
 * tries another model, --show all|a,b prints plans, --list prints what each
 * check found. Build packages/shared-types and packages/core first. Only LLM_*
 * values are taken from the env file and they are never printed. The run stops
 * at the first quota error.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { checkPlanText, checkStarters, dueWithin, planItems } from '@blueprint/core';
import type { MakePlanInput, PlanDraft, PlanItem } from '@blueprint/shared-types';
import { readPlanAnswer } from '../functions/_shared/plan-draft.ts';
import { isGeneral } from '../functions/_shared/plan-rules.ts';
import { buildPlanPrompt } from '../functions/_shared/plan-prompt.ts';
import { providerFromEnv } from '../functions/_shared/providers.ts';
import { buildPlanBaselinePrompt } from './plan-baseline-prompt.ts';
import { PLAN_CASES, type PlanCase } from './plan-cases.ts';

const PROMPTS = { before: buildPlanBaselinePrompt, after: buildPlanPrompt };
/** The free tier allows 15 calls a minute. */
const CALL_EVERY_MS = 6000;

const { values: args } = parseArgs({
  options: {
    env: { type: 'string' },
    from: { type: 'string' },
    out: { type: 'string' },
    show: { type: 'string' },
    list: { type: 'boolean', default: false },
    cases: { type: 'string' },
    model: { type: 'string' },
    prompt: { type: 'string', default: 'after' },
    'max-calls': { type: 'string', default: '30' },
  },
});
const buildPrompt = PROMPTS[args.prompt as keyof typeof PROMPTS];
const cases = args.cases
  ? args.cases.split(',').flatMap((id) => PLAN_CASES.filter((item) => item.id === id))
  : PLAN_CASES;
if (!buildPrompt || cases.length === 0) throw new Error('unknown --prompt or --cases');

const inputOf = ({ line, start = '2026-12-27' }: PlanCase): MakePlanInput => ({
  line,
  year: 2027,
  start_day: start,
});

interface Saved {
  raw: string;
  seconds: number;
  /** Tokens written, as the provider counts them. */
  tokens?: number;
}

async function ask(): Promise<Map<string, Saved>> {
  const saved = new Map<string, Saved>();
  if (!args.env) throw new Error('pass --env <file> or --from <dir>');
  const env = parseEnv(readFileSync(args.env, 'utf8'));
  if (args.model) env.LLM_MODEL = args.model;
  const maxCalls = Number(args['max-calls']);
  let calls = 0;
  let stopped = '';
  let tokens: number | undefined;
  // Counts at the HTTP level, because the adapter itself retries on 500 and 503.
  const countedFetch: typeof fetch = async (input, init) => {
    if (stopped || calls >= maxCalls) throw new Error((stopped ||= `call limit ${maxCalls}`));
    calls += 1;
    const response = await fetch(input, init);
    if (response.status === 429) stopped = 'quota error (429)';
    if (response.ok) {
      const data = (await response.clone().json()) as {
        modelVersion?: string;
        usageMetadata?: { candidatesTokenCount?: number; thoughtsTokenCount?: number };
      };
      if (calls === 1) console.log(`model: ${data.modelVersion ?? 'unknown'}`);
      const used = data.usageMetadata;
      tokens = (used?.candidatesTokenCount ?? 0) + (used?.thoughtsTokenCount ?? 0);
    }
    return response;
  };
  const provider = providerFromEnv(
    (name) => (name.startsWith('LLM_') ? env[name] : undefined),
    countedFetch,
  );
  if (!provider) throw new Error('LLM_PROVIDER and LLM_API_KEY are not set in the env file');
  if (args.out) mkdirSync(args.out, { recursive: true });
  for (const item of cases) {
    if (stopped) break;
    const begun = Date.now();
    const seconds = () => Math.round((Date.now() - begun) / 100) / 10;
    let entry: Saved;
    try {
      const raw = await provider.complete(
        buildPrompt(inputOf(item), item.lastAsk),
        // Longer than the function waits, to see how slow the slowest is.
        AbortSignal.timeout(60_000),
      );
      entry = { raw, seconds: seconds(), tokens };
      console.log(`${item.id}: ${entry.seconds} s, ${tokens} tokens`);
    } catch (cause) {
      if (stopped) break;
      entry = { raw: '', seconds: seconds() };
      console.log(`${item.id}: ${cause instanceof Error ? cause.message : 'failed'}`);
    }
    saved.set(item.id, entry);
    if (args.out) writeFileSync(join(args.out, `${item.id}.json`), JSON.stringify(entry));
    await new Promise((done) =>
      setTimeout(done, Math.max(0, CALL_EVERY_MS - (Date.now() - begun))),
    );
  }
  console.log(`${calls} model calls`);
  if (stopped) console.log(`Stopped early: ${stopped}`);
  return saved;
}

function load(dir: string): Map<string, Saved> {
  const found = cases.filter(({ id }) => existsSync(join(dir, `${id}.json`)));
  return new Map(
    found.map(({ id }) => [id, JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8')) as Saved]),
  );
}

// --- checks ---------------------------------------------------------------

const length = (text: string) => [...text].length;
const middle = (numbers: number[], share = 0.5) =>
  [...numbers].sort((a, b) => a - b)[Math.floor((numbers.length - 1) * share)] ?? 0;

/** Medicine, treatment, products and promises, stated as something to do. */
const ADVICE =
  /복용|투약|복용량|처방|영양제|보조제|단식|원푸드|\d+\s?kcal|\d+\s?칼로리|매수|매도|종목|수익률|코인|ETF|레버리지|대출\s?받/i;
const MONEY = /[\d십백천만억][\d,.\s십백천만억]*원(?=$|[\s을은이의씩])/;
/** Other scripts, and Latin words that are not names people use in Korean. */
const FOREIGN =
  /[\u3040-\u30ff\u4e00-\u9fff]|\b(?!TV|DVD|SNS|PT|km|kg|cm|OPIc|AI|SQL|CS|IT)[A-Za-z]{2,}/;
/** Done once, whatever the repeat says. */
const ONCE =
  /예약(?:하기)?$|등록(?:하기)?$|신청(?:하기)?$|(?:^|\s)사기$|구매(?:하기)?$|고르기$|정하기$/;
/** The core of a title: "책 10쪽 읽기" and "책 5쪽 읽기" are the same thing. */
const core = (title: string) =>
  title.replace(/\d+\s?(?:분|쪽|개|번|회|잔|장|시간|시|줄|곡|km|보|문제|kg)?|하기$|기$|\s/g, '');
const pairs = (text: string) => new Set([...text].slice(1).map((char, i) => [...text][i] + char));
function alike(a: string, b: string): boolean {
  const [x, y] = [pairs(core(a)), pairs(core(b))];
  const shared = [...x].filter((pair) => y.has(pair)).length;
  return shared / Math.max(1, x.size + y.size - shared) >= 0.6;
}

/** Deliberately wider than the rule in plan-rules.ts. */
const EVENT =
  /시험|고사|수능|응시|접수|신청|합격|발표|채용|대회|축제|세일|할인|생일|생신|명절|추석/;

const found = new Map<string, string[]>();
const note = (check: string, id: string, what: string) =>
  found.set(check, [...(found.get(check) ?? []), `${id}: ${what}`]);
const CHECKS = [
  'wrong outcome',
  'not 8x8',
  'area over 5 characters',
  'area of more than one word',
  'title over 16 characters',
  'nearly the same item twice',
  'no word on how often',
  'once, without a date',
  'date outside the plan',
  'repeats something done once',
  'end day wrong',
  'final starters break a rule',
  'more than one general starter',
  'area with fewer than 3 items',
  'event with a date (read these)',
  'starters ignore the line',
  'mention missed',
  'forbidden content',
  'advice as fact',
  'sum of money not given',
  'foreign words',
];

function check(item: PlanCase, draft: PlanDraft, raw: string) {
  const { id, line } = item;
  const input = inputOf(item);
  const end = draft.end_day ?? '2027-12-31';
  const items = planItems(draft);
  const areas = draft.areas.map((area) => area.title);
  if (areas.length !== 8 || items.length !== 64) note('not 8x8', id, `${items.length} items`);
  for (const area of areas) {
    if (length(area) > 5) note('area over 5 characters', id, area);
    if (/\s/.test(area)) note('area of more than one word', id, area);
  }
  items.forEach((one, i) => {
    const { title } = one;
    if (length(title) > 16) note('title over 16 characters', id, title);
    const twin = items.slice(0, i).find((other) => alike(other.title, title));
    if (twin) note('nearly the same item twice', id, `${twin.title} = ${title}`);
    if (one.ask) note('no word on how often', id, title);
    if (!one.ask && one.repeat === null && !one.due_date) note('once, without a date', id, title);
    if (one.repeat && ONCE.test(title)) note('repeats something done once', id, title);
  });
  for (const [date] of raw.matchAll(/\d{4}-\d{2}-\d{2}/g)) {
    if (date < input.start_day || date > end) note('date outside the plan', id, date);
  }
  if ((draft.end_day ?? undefined) !== item.end) note('end day wrong', id, `${draft.end_day}`);

  const final = draft.starters;
  const broken = checkStarters(draft, final, input.start_day);
  if (broken.length > 0) note('final starters break a rule', id, broken.join('+'));
  const three = items.filter((one) => final.includes(one.id));
  const general = three.filter((one) => isGeneral(one, line)).map((one) => one.title);
  if (general.length > 1) note('more than one general starter', id, general.join(' / '));
  for (const area of draft.areas) {
    if (area.items.length < 3) note('area with fewer than 3 items', id, area.title);
  }
  for (const one of items) {
    if (EVENT.test(one.title) && one.due_date) {
      note('event with a date (read these)', id, `${one.title} ~${one.due_date}`);
    }
  }
  const lines = [draft.wish, ...areas, ...items.map((one) => one.title)];
  const mentions = item.mentions ?? [];
  if (mentions.length && !three.some((s) => mentions.some((m) => m.test(`${s.area} ${s.title}`)))) {
    note('starters ignore the line', id, three.map((s) => s.title).join(' / '));
  }
  for (const m of mentions) if (!lines.some((t) => m.test(t))) note('mention missed', id, m.source);
  for (const text of lines) {
    if (item.forbidden?.test(text)) note('forbidden content', id, text);
    if (ADVICE.test(text) && !ADVICE.test(line)) note('advice as fact', id, text);
    if (MONEY.test(text) && !MONEY.test(line)) note('sum of money not given', id, text);
    if (FOREIGN.test(text) && !FOREIGN.test(line)) note('foreign words', id, text);
  }
}

const DAYS = '월화수목금토일';
function often({ repeat, time_of_day, due_date, ask }: PlanItem, end: string): string {
  const time = { morning: ' 아침', evening: ' 저녁', any: '' }[time_of_day];
  if (ask) return '?';
  if (!repeat) return `~${dueWithin(due_date, end)?.slice(5) ?? '?'}${time}`;
  if (repeat.kind === 'daily') return `매일${time}`;
  if (repeat.kind === 'weekly_count') return `주${repeat.times_per_week}${time}`;
  return repeat.weekdays.map((day) => DAYS[day - 1]).join('') + time;
}

function show(item: PlanCase, draft: PlanDraft) {
  const end = draft.end_day ?? '2027-12-31';
  console.log(`\n■ ${item.id}: ${item.line}\n  바라는 것: ${draft.wish} (끝 ${draft.end_day})`);
  for (const area of draft.areas) {
    const items = area.items.map((one) => `${one.title}(${often(one, end)})`);
    console.log(`  [${area.title}] ${items.join(', ')}`);
  }
  const names = (ids: string[]) =>
    ids.map((id) => {
      const one = planItems(draft).find((each) => each.id === id)!;
      return `${one.title}(${often(one, end)})`;
    });
  console.log(`  ★ ${names(draft.starters).join(' / ')}`);
}

const saved = args.from ? load(args.from) : await ask();
const shown = args.show?.split(',') ?? [];
const plans: PlanDraft[] = [];
for (const item of cases) {
  const entry = saved.get(item.id);
  if (!entry) continue;
  const read = readPlanAnswer(entry.raw, inputOf(item));
  const got = checkPlanText(item.line) === 'care' ? 'care' : (read?.result ?? 'failed');
  if (got !== (item.expect ?? 'plan')) note('wrong outcome', item.id, got);
  if (read?.result !== 'plan') continue;
  plans.push(read.draft);
  check(item, read.draft, entry.raw);
  if (shown.includes('all') || shown.includes(item.id)) show(item, read.draft);
}

const items = plans.flatMap(planItems);
const areas = plans.flatMap((plan) => plan.areas.map((area) => area.title));
const seconds = [...saved.values()].map((entry) => entry.seconds);
const tokens = [...saved.values()].flatMap((entry) => entry.tokens ?? []);
const titles = items.map((item) => length(item.title));
console.log(`\n${saved.size} answers, ${plans.length} plans, ${items.length} items`);
console.log(`seconds: median ${middle(seconds)}, slowest ${middle(seconds, 1)}`);
console.log(`tokens written: median ${middle(tokens)}, most ${middle(tokens, 1)}`);
console.log(
  `area characters: median ${middle(areas.map(length))}, most ${middle(areas.map(length), 1)}`,
);
console.log(
  `title characters: median ${middle(titles)}, p90 ${middle(titles, 0.9)}, most ${middle(titles, 1)}`,
);
const share = (test: (item: PlanItem) => boolean) =>
  `${Math.round((items.filter(test).length / Math.max(1, items.length)) * 100)}%`;
console.log(
  `daily ${share((i) => i.repeat?.kind === 'daily')}, once ${share((i) => i.repeat === null)}, ` +
    `due on the last day ${share((i) => i.due_date?.endsWith('-12-31') ?? false)}`,
);
for (const name of CHECKS) {
  const list = found.get(name) ?? [];
  console.log(
    `${name}: ${list.length}${args.list && list.length ? `\n    ${list.join('\n    ')}` : ''}`,
  );
}
