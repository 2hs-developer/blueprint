import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { StartWord } from '@blueprint/core';
import { describe, expect, it } from 'vitest';
import { START_COPY as C, itemRuleText, startProviders } from '../src/start/index.js';

const DOCS = join(import.meta.dirname, '../../../docs/screens');
const read = (name: string) => readFileSync(join(DOCS, name), 'utf8');
const files = readdirSync(DOCS).filter((name) => /^S-start-\d\d.*\.md$/.test(name));

/** `{n}` stands for any value, in the document and here. */
const n = '{n}' as unknown as number;
const WHENS: StartWord[] = ['today', 'tomorrow', 'after_sleep', 'january'];
const newYearsEve = '2027-12-31';
const wedding = '2027-05-22';
const area = '몸';

/** What the functions say, called the way the screens in the document call them. */
const said: string[] = [
  C.common.percent(n),
  C.common.count(n),
  C.line.question({ month: 12, hasPlan: false }),
  C.line.question({ month: 3, hasPlan: false }),
  C.line.question({ month: 3, hasPlan: true }),
  C.line.placeholder(11),
  C.line.placeholder(10),
  C.line.length(164),
  C.line.example.center(2027),
  ...(['text', 'items', 'nothing'] as const).flatMap((has) => [
    C.join.help(has),
    C.login.help(has),
  ]),
  C.join.ownItems(n),
  ...startProviders('ios').flatMap((provider) => [
    C.join.provider(provider),
    C.join.providerLetter(provider),
  ]),
  // The document gives one company as the example for all four.
  C.join.cancelled('kakao'),
  C.join.failed('kakao'),
  C.join.unconfirmed('kakao'),
  C.join.blocked('kakao'),
  C.mailLogin.joinedElsewhere(startProviders('ios')),
  C.mailLogin.forgotSent(startProviders('ios')),
  C.agree.required(C.agree.terms),
  C.agree.required(C.agree.privacy),
  C.agree.viewName(C.agree.terms),
  C.agree.viewName(C.agree.privacy),
  C.mail.resendIn(n),
  C.three.title(newYearsEve),
  C.three.title(wedding),
  ...WHENS.map((when) => C.three.lead(when, n)),
  C.three.lead('tomorrow', n, 1),
  C.three.lead('tomorrow', 9),
  C.three.othersStay(n),
  C.three.restFirst('tomorrow', 1),
  C.three.areaName(area, 8),
  C.three.period('tomorrow', '2027-01-01', newYearsEve, 2026),
  C.three.period('today', '2027-01-02', newYearsEve, 2027),
  C.three.period('after_sleep', '2027-01-01', newYearsEve, 2027),
  C.three.fromDay('tomorrow'),
  C.three.fromDay('today'),
  C.three.withOtherPlan('집 정리하기'),
  C.three.submit(n),
  C.pick.submit(n),
  C.pick.submit(0),
  C.pick.load('tomorrow', 6)!.replace('6', '{n}'),
  C.pick.load('tomorrow', 20)!.replace('20', '{n}'),
  C.pick.saidPicked(n),
  C.manual.saidAdded(C.manual.chips[0]),
  C.manual.submit(5, false).replace('5', '{n}'),
  C.manual.submit(5, true).replace('5', '{n}'),
  C.manual.submit(6, false),
  C.manual.submit(6, true),
  C.manual.submitAdd(n),
  C.manual.tooMany(n),
  C.manual.area(0),
  C.manual.area(1),
  C.today.date('2027-01-01', 5),
  ...(['tomorrow', 'after_sleep', 'january'] as const).flatMap((when) => [
    C.today.askAlarm(when),
    C.today.before(when),
  ]),
  C.today.restDay(1, '근력 운동 10분'),
  C.today.justOne('물 한 잔'),
  C.today.shortWeek(n),
  C.today.onOtherDays(n),
  C.today.othersInPlan(n),
  C.today.tickName('물 한 잔', false),
  C.today.tickName('물 한 잔', true),
  C.today.saidUndone('물 한 잔'),
  C.today.weekName(1),
  C.today.weekName(0),
  C.plan.times(n, true),
  C.plan.times(n, false),
  C.plan.areaName(area, 0),
  C.edit.timesName(3),
  C.edit.monthOption(1),
  C.edit.dayOption(8),
  C.edit.begin('today'),
  C.edit.begin('tomorrow'),
  C.edit.saidStarted('스트레칭', 'today'),
  C.edit.saidStopped('스트레칭'),
  C.period.fromNow('today'),
  C.period.fromNow('tomorrow'),
  C.edit.monthOption(12),
  C.edit.dayOption(31),
  C.period.moved(n),
  '월',
  itemRuleText({ repeat: { kind: 'weekly_count', times_per_week: 3 } }),
];

function constants(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(constants);
  return [];
}

const copy = new Set([...constants(C), ...said].map((text) => text.replaceAll('\u00a0', ' ')));
/** Two lines of the screen are sometimes one sentence of the document. */
const everything = [...copy].join('\n');

const quoted = (text: string) => [...text.matchAll(/"([^"\n]+)"/g)].map((match) => match[1]!);

/** In quotes in the documents, but not something a screen says from here. */
const NOT_COPY = new Set([
  '잘 살고 싶어',
  '산책 20분',
  // Parts of a sentence, or a sentence with its number filled in.
  '카카오, 네이버, Google',
  '이 3개로 시작하기',
  '내일',
  '1월 1일',
]);

describe('the words of the first flow', () => {
  it('has every sentence of docs/screens, letter for letter', () => {
    expect(files).toHaveLength(20);
    const missing = files.flatMap((file) =>
      quoted(read(file))
        .filter((text) => !copy.has(text) && !NOT_COPY.has(text))
        .map((text) => `${file}: ${text}`),
    );
    expect(missing).toEqual([]);
  });

  it('says nothing that docs/screens does not have', () => {
    const documents = [...files, 'common.md', 'README.md'].map(read).join('\n');
    const extra = [...copy].filter((text) => !documents.includes(text));
    expect(extra).toEqual([]);
  });

  it('has the sentences that are decided later', () => {
    const later = read('README.md').split('### 글에는 있고')[1]!.split('### 두 화면')[0]!;
    for (const [, text] of later.matchAll(/『([^』]+)』/g)) expect(everything).toContain(text);
  });

  it('says how often, when and until when (common.md §9)', () => {
    expect(itemRuleText({ repeat: { kind: 'daily' }, time_of_day: 'morning' })).toBe('매일, 아침');
    expect(itemRuleText({ repeat: { kind: 'weekdays', weekdays: [5, 1, 3] } })).toBe('월, 수, 금');
    expect(itemRuleText({ repeat: { kind: 'weekdays', weekdays: [1, 2, 3, 4, 5, 6, 7] } })).toBe(
      '매일',
    );
    expect(
      itemRuleText({ repeat: { kind: 'weekly_count', times_per_week: 3 }, time_of_day: 'evening' }),
    ).toBe('일주일에 3번, 저녁');
    expect(itemRuleText({ repeat: null, due_date: '2027-01-08', time_of_day: 'morning' })).toBe(
      '1월 8일까지',
    );
    expect(itemRuleText({ repeat: null })).toBe('한 번');
  });

  it('leaves Apple out on Android, in the buttons and in the sentences', () => {
    expect(startProviders('android')).not.toContain('apple');
    expect(startProviders('web')).toHaveLength(4);
    expect(C.mailLogin.joinedElsewhere(startProviders('android'))).toBe(
      '카카오, 네이버, Google로 가입했다면 그 방법으로 로그인해 주세요.',
    );
    expect(C.mailLogin.forgotSent(startProviders('android'))).not.toContain('Apple');
  });

  it('is quiet about five items on the first day', () => {
    expect(C.pick.load('tomorrow', 5)).toBeNull();
    expect(C.pick.load('january', 19)).toBe('1월 1일 할 일은 19개예요. 나중에 빼도 돼요.');
  });
});
