import { START_COPY as C, itemRuleText, startProviders, type ItemRule } from '@blueprint/client';
import { useState, type ReactNode } from 'react';
import {
  AddRow,
  AskLine,
  BottomTabs,
  ButtonArea,
  Card,
  CheckLine,
  Chip,
  Chips,
  CircleButtons,
  DateSelects,
  ErrorText,
  ExampleBox,
  GroupTitle,
  Heading,
  IconButton,
  Lines,
  MainButton,
  MultilineField,
  NineBoxes,
  OrLine,
  PasswordField,
  PickerButton,
  ProgressBar,
  ProgressItem,
  ProviderButton,
  RoundPicture,
  Row,
  Screen,
  Sheet,
  SmallAction,
  TalkLine,
  Text,
  TextButton,
  TextField,
  TickCircle,
  Title,
  TitleRow,
  TodayItem,
  TopRow,
  WeekMarks,
  WishLine,
  WrittenBox,
  useLargeText,
  type MarkState,
  type NineCell,
} from '../components/start';

// The same person and plan as docs/design/flows/start.html, on 31 December 2026
// in the evening, so check.mjs can lay one over the other.
const LINE = '내년엔 몸 좀 챙기고 엄마랑 여행도 가고 싶어';
const WISH = '몸을 챙기고 엄마와 여행 가기';
const END = '2027-12-31';
const AREAS = ['몸', '여행', '검진', '영어', '식사', '잠', '돈', '마음'];
const none = () => undefined;

interface Item {
  title: string;
  rule: ItemRule;
}
const daily = { kind: 'daily' } as const;
const week = (times: number) => ({ kind: 'weekly_count', times_per_week: times }) as const;
const days = (...weekdays: number[]) => ({ kind: 'weekdays', weekdays }) as const;
const WATER: Item = { title: '물 한 잔', rule: { repeat: daily, time_of_day: 'morning' } };
const WALK: Item = { title: '산책 20분', rule: { repeat: week(3), time_of_day: 'evening' } };
const PASSPORT: Item = {
  title: '여권 새로 만들기',
  rule: { repeat: null, due_date: '2027-01-08' },
};
const FIRST = [WATER, WALK, PASSPORT];
const BODY: Item[] = [
  WATER,
  { title: '스트레칭', rule: { repeat: daily, time_of_day: 'morning' } },
  WALK,
  { title: '물병 들고 다니기', rule: { repeat: daily } },
  { title: '계단으로 올라가기', rule: { repeat: days(1, 2, 3, 4, 5) } },
  { title: '점심 먹고 10분 걷기', rule: { repeat: days(1, 2, 3, 4, 5) } },
  { title: '근력 운동 10분', rule: { repeat: days(1, 3, 5), time_of_day: 'evening' } },
  { title: '주말에 뒷산 오르기', rule: { repeat: days(6), time_of_day: 'morning' } },
];

const back = <TopRow onBack={none} />;
const backAndLogin = (
  <TopRow onBack={none} right={<SmallAction onClick={none}>{C.join.login}</SmallAction>} />
);

function Line({ text = '', state }: { text?: string; state?: 'over' | 'unclear' }) {
  const [value, setValue] = useState(text);
  const [chips, setChips] = useState<string[]>([]);
  const over = state === 'over';
  const example = (
    <ExampleBox
      top={16}
      tag={C.line.example.tag}
      title={C.line.example.title}
      areas={C.line.example.areas}
      centre={C.line.example.center(2027)}
      listTitle={C.line.example.firstThree}
      items={C.line.example.items}
    />
  );
  return (
    <Screen
      top={<TopRow right={<SmallAction onClick={none}>{C.line.login}</SmallAction>} />}
      scrollButtons
      buttonsFirst
      second={state ? undefined : example}
      buttons={
        <ButtonArea endsWithText={!over}>
          <MainButton>
            {over
              ? C.line.moveAsIs
              : state === 'unclear' && !chips.length
                ? C.line.unclear.submitAsIs
                : C.line.submitGuest}
          </MainButton>
          {over ? null : <TextButton quiet>{C.line.writeMyself}</TextButton>}
        </ButtonArea>
      }
    >
      <Title>{C.line.question({ month: 12, hasPlan: false })}</Title>
      <MultilineField
        top={16}
        name={C.line.fieldName}
        value={value}
        onChange={setValue}
        placeholder={C.line.placeholder(12)}
        count={value.length >= 160 ? C.line.length(value.length) : null}
        error={over ? C.line.tooLong : null}
      />
      {over ? null : (
        <Text small top={8}>
          <Lines lines={C.line.guestNote} />
        </Text>
      )}
      {state === 'unclear' ? (
        <>
          <Text top={16}>{C.line.unclear.ask}</Text>
          <Chips top={12}>
            {C.line.unclear.chips.map((chip) => (
              <Chip
                key={chip}
                selected={chips.includes(chip)}
                onClick={() =>
                  setChips(
                    chips.includes(chip) ? chips.filter((one) => one !== chip) : [...chips, chip],
                  )
                }
              >
                {chip}
              </Chip>
            ))}
          </Chips>
        </>
      ) : null}
    </Screen>
  );
}

const providers = startProviders('ios').map((provider) => (
  <ProviderButton key={provider} letter={C.join.providerLetter(provider)}>
    {C.join.provider(provider)}
  </ProviderButton>
));

function Join() {
  return (
    <Screen top={backAndLogin}>
      <Title help={C.join.help('text')}>{C.join.title}</Title>
      <WrittenBox>{LINE}</WrittenBox>
      <div style={{ marginTop: 24 }}>{providers}</div>
      <OrLine>{C.join.or}</OrLine>
      <TextButton>{C.join.byMail}</TextButton>
    </Screen>
  );
}

function Agreement() {
  const [agreed, setAgreed] = useState([false, false]);
  const all = agreed.every(Boolean);
  const { terms, privacy } = C.agree;
  return (
    <>
      <CheckLine lined checked={all} onChange={(value) => setAgreed([value, value])}>
        {C.agree.all}
      </CheckLine>
      {[terms, privacy].map((name, index) => (
        <CheckLine
          key={name}
          checked={agreed[index] ?? false}
          onChange={(value) => setAgreed(agreed.map((old, at) => (at === index ? value : old)))}
          small={index ? <Lines lines={C.agree.privacyNote} /> : null}
          action={
            <SmallAction flush="end" aria-label={C.agree.viewName(name)}>
              {C.agree.view}
            </SmallAction>
          }
        >
          {C.agree.required(name)}
        </CheckLine>
      ))}
    </>
  );
}

function MailJoin({ wrong }: { wrong?: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const c = C.mailJoin;
  return (
    <Screen
      top={backAndLogin}
      buttons={
        <ButtonArea>
          <MainButton>{c.submit}</MainButton>
        </ButtonArea>
      }
    >
      <Title>{c.title}</Title>
      <TextField
        label={c.email}
        type="email"
        autoComplete="email"
        value={email}
        onChange={setEmail}
        hint={c.emailHelp}
        error={wrong ? c.emailWrong : null}
      />
      <PasswordField
        label={c.password}
        autoComplete="new-password"
        value={password}
        onChange={setPassword}
        hint={c.passwordHelp}
        error={wrong ? c.passwordShort : null}
      />
      <div style={{ marginTop: 16 }}>
        <Agreement />
        {wrong ? <ErrorText>{c.agreeMissing}</ErrorText> : null}
      </div>
    </Screen>
  );
}

function Mail() {
  return (
    <Screen
      top={back}
      buttons={
        <ButtonArea endsWithText>
          <MainButton>{C.mail.open}</MainButton>
          <TextButton>{C.mail.resend}</TextButton>
          <TextButton>{C.mail.pressed}</TextButton>
        </ButtonArea>
      }
    >
      <RoundPicture icon="mail" />
      <Title>{C.mail.title}</Title>
      <Text tone="muted" top={4}>
        {C.mail.help}
      </Text>
      <Text small top={24}>
        {C.mail.notSeen}
      </Text>
    </Screen>
  );
}

function Confirmed() {
  return (
    <Screen
      white
      top={<TopRow />}
      buttons={
        <ButtonArea>
          <MainButton>{C.confirmed.submit}</MainButton>
          <Text small center top={12}>
            {C.confirmed.note}
          </Text>
        </ButtonArea>
      }
    >
      <RoundPicture icon="finished" />
      <Title>{C.confirmed.title}</Title>
      <Text top={12}>{C.confirmed.help}</Text>
    </Screen>
  );
}

function Making() {
  const cell = (title: string): NineCell => ({ title, value: C.common.count(8), zero: true });
  return (
    <Screen>
      <TitleRow tall action={<SmallAction>{C.making.quit}</SmallAction>}>
        {C.making.title}
      </TitleRow>
      <div style={{ minHeight: 48, margin: '8px 0' }}>
        <Text tone="muted" role="status">
          {C.making.soon}
        </Text>
      </div>
      <NineBoxes
        look="making"
        cells={AREAS.slice(0, 3).map((area) => ({ ...cell(area), zero: false }))}
        centre={{ title: C.making.whole, value: C.common.count(24), zero: true }}
      />
      <WrittenBox>{LINE}</WrittenBox>
    </Screen>
  );
}

const boxes = (value: string, zero: boolean, name: (area: string) => string): NineCell[] =>
  AREAS.map((area) => ({ title: area, value, zero, name: name(area), onPress: none }));

function Three({ failed }: { failed?: boolean }) {
  return (
    <Screen
      second={
        <>
          <Heading top={8}>{C.three.lead('tomorrow', 3)}</Heading>
          <Text tone="muted" top={4}>
            {C.three.pickedByAi}
          </Text>
          <Card top={8}>
            {FIRST.map(({ title, rule }) => (
              <Row key={title} size="snug" small={itemRuleText(rule)}>
                {title}
              </Row>
            ))}
            <AddRow low>{C.three.more}</AddRow>
          </Card>
          <Card top={16}>
            <Row>{C.three.period('tomorrow', '2027-01-01', END, 2026)}</Row>
          </Card>
        </>
      }
      buttons={
        <ButtonArea note={failed ? <ErrorText top={0}>{C.three.failed}</ErrorText> : null}>
          <MainButton>{C.three.submit(3)}</MainButton>
        </ButtonArea>
      }
    >
      <TitleRow>{C.three.title(END)}</TitleRow>
      <WishLine name={C.three.editWish}>{WISH}</WishLine>
      <div className="st-title-row" style={{ margin: '12px 0 4px' }}>
        <PickerButton>{C.shape.mandalart}</PickerButton>
      </div>
      <NineBoxes
        look="start"
        cells={boxes(C.common.count(8), false, (area) => C.three.areaName(area, 8))}
        centre={{ title: C.three.whole, value: C.common.count(64) }}
      />
      <AskLine action={C.three.redo}>{C.three.redoAsk}</AskLine>
    </Screen>
  );
}

function Pick() {
  const [picked, setPicked] = useState(FIRST.map(({ title }) => title));
  const row = ({ title, rule }: Item) => (
    <Row
      key={title}
      size="tight"
      small={itemRuleText(rule)}
      checked={picked.includes(title)}
      onClick={() =>
        setPicked(
          picked.includes(title) ? picked.filter((one) => one !== title) : [...picked, title],
        )
      }
    >
      {title}
    </Row>
  );
  return (
    <Screen
      top={back}
      buttons={
        <ButtonArea>
          <MainButton disabled={!picked.length}>{C.pick.submit(picked.length)}</MainButton>
        </ButtonArea>
      }
    >
      <Title help={C.pick.help}>{C.pick.title}</Title>
      <GroupTitle>{C.pick.aiGroup}</GroupTitle>
      <Card>{FIRST.map(row)}</Card>
      <GroupTitle>{AREAS[0]}</GroupTitle>
      <Card>{BODY.filter((item) => !FIRST.includes(item)).map(row)}</Card>
    </Screen>
  );
}

function Manual() {
  const [text, setText] = useState('물 한 잔 매일\n산책 20분 주 3번\n여권 새로 만들기');
  const c = C.manual;
  return (
    <Screen
      top={back}
      buttons={
        <ButtonArea>
          <MainButton>{c.submit(3, true)}</MainButton>
        </ButtonArea>
      }
    >
      <Title>{c.title}</Title>
      <MultilineField
        top={16}
        minHeight={130}
        name={c.fieldName}
        value={text}
        onChange={setText}
        placeholder={c.placeholder.join('\n')}
      />
      <Text small top={8}>
        {c.note}
      </Text>
      <Text small top={16}>
        {c.chipsTitle}
      </Text>
      <Chips top={8}>
        {c.chips.slice(2).map((chip) => (
          <Chip key={chip}>{chip}</Chip>
        ))}
      </Chips>
      <Heading top={32}>{c.result}</Heading>
      <Card top={12}>
        <Row small={itemRuleText({ repeat: daily })}>물 한 잔</Row>
        <Row small={itemRuleText({ repeat: week(3) })}>산책 20분</Row>
        <Row small={<span style={{ color: 'var(--bp-accent)' }}>{c.howOften}</span>}>
          여권 새로 만들기
        </Row>
      </Card>
    </Screen>
  );
}

function weekOf(states: MarkState[], letters: readonly string[]) {
  return states.map((state, index) => ({ state, text: letters[index]! }));
}
const LETTERS = ['월', '화', '수', '목', '금', '토', '일'];
const off: MarkState[] = ['off', 'off', 'off', 'off'];

function Today({ morning }: { morning?: boolean }) {
  const [done, setDone] = useState<string[]>(morning ? [WATER.title] : []);
  const [tab, setTab] = useState<'today' | 'plan'>('today');
  const item = ({ title, rule }: Item, marks?: (isDone: boolean) => ReturnType<typeof weekOf>) => {
    const isDone = done.includes(title);
    return (
      <TodayItem
        key={title}
        title={title}
        small={[itemRuleText(rule)]}
        done={isDone}
        onToggle={() => setDone(isDone ? done.filter((one) => one !== title) : [...done, title])}
        onOpen={none}
        week={marks ? { marks: marks(isDone), name: C.today.weekName(isDone ? 1 : 0) } : undefined}
      />
    );
  };
  const now: MarkState = morning ? 'today' : 'open';
  return (
    <Screen tabs={<BottomTabs active={tab} onSelect={setTab} />}>
      <TitleRow action={<IconButton icon="settings" name={C.plan.settings} />}>
        {morning ? C.today.date('2027-01-01', 5) : C.today.date('2026-12-31', 4)}
      </TitleRow>
      <TalkLine reserve={morning ? C.today.firstDayBegun : undefined}>
        {morning ? C.today.firstDayBegun : C.today.askAlarm('tomorrow')}
      </TalkLine>
      {morning ? null : (
        <div style={{ margin: '12px 0 20px' }}>
          <Chips>
            <Chip accent>{C.today.alarmYes}</Chip>
            <Chip>{C.today.alarmNo}</Chip>
          </Chips>
        </div>
      )}
      <Card>
        {item(WATER, (is) => weekOf([...off, is ? 'done' : now, 'open', 'open'], LETTERS))}
        {item(PASSPORT)}
        {item(WALK, (is) => weekOf([is ? 'done' : 'open', 'open', 'open'], ['1', '2', '3']))}
      </Card>
      <Text tone="muted" center top={16}>
        {C.today.othersInPlan(61)}
      </Text>
    </Screen>
  );
}

function Plan() {
  return (
    <Screen
      tabs={<BottomTabs active="plan" onSelect={none} />}
      second={
        <>
          <Heading top={32}>{C.plan.doing}</Heading>
          <Card top={12}>
            {FIRST.map(({ title }, index) => (
              <ProgressItem
                key={title}
                area={index === 2 ? '여행' : '몸'}
                title={title}
                percent={index === 0 ? 1 : 0}
                times={index === 0 ? C.plan.times(1, true) : null}
              />
            ))}
          </Card>
        </>
      }
    >
      <TitleRow action={<IconButton icon="settings" name={C.plan.settings} />}>
        {C.three.title(END)}
      </TitleRow>
      <WishLine pencil={false}>{WISH}</WishLine>
      <div className="st-title-row" style={{ margin: '12px 0 4px' }}>
        <PickerButton>{C.shape.mandalart}</PickerButton>
        <div style={{ marginRight: 0 }}>
          <SmallAction tone="text" flush="end">
            {C.plan.print}
          </SmallAction>
        </div>
      </div>
      <NineBoxes
        cells={boxes(C.common.percent(0), true, (area) => C.plan.areaName(area, 0))}
        centre={{ title: C.three.whole, value: C.common.percent(0), zero: true }}
      />
      <Text small center top={12}>
        {C.plan.note}
      </Text>
    </Screen>
  );
}

/** A sheet over a screen, with the button that opens it again. */
function Over({ title, done, children }: { title: string; done?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <Screen>
      <Title>{title}</Title>
      <TextButton start onClick={() => setOpen(true)}>
        {title}
      </TextButton>
      <Sheet open={open} onClose={() => setOpen(false)} title={title} done={done}>
        {children}
      </Sheet>
    </Screen>
  );
}

const AgreeSheet = () => (
  <Over title={C.agree.title}>
    <Agreement />
    <Text small top={16} id="why">
      {C.agree.why}
    </Text>
    <MainButton disabled aria-describedby="why">
      {C.agree.submitPlan}
    </MainButton>
  </Over>
);

function AreaSheet({ started }: { started?: boolean }) {
  const [picked, setPicked] = useState(['물 한 잔', '산책 20분']);
  return (
    <Over title="몸">
      {BODY.map(({ title, rule }) => (
        <Row
          key={title}
          size="tight"
          small={itemRuleText(rule)}
          {...(started
            ? { value: picked.includes(title) ? C.area.doing : null }
            : {
                checked: picked.includes(title),
                onClick: () =>
                  setPicked(
                    picked.includes(title)
                      ? picked.filter((one) => one !== title)
                      : [...picked, title],
                  ),
              })}
        >
          {title}
        </Row>
      ))}
      {started ? <AddRow>{C.area.add}</AddRow> : null}
    </Over>
  );
}

type Often = keyof typeof C.edit.often;

function EditSheet({ item, start }: { item: Item; start: Often }) {
  const e = C.edit;
  const [name, setName] = useState(item.title);
  const [often, setOften] = useState<Often>(start);
  const [times, setTimes] = useState(3);
  const [weekdays, setWeekdays] = useState([1, 3, 5]);
  const [when, setWhen] = useState<string>(item.rule.time_of_day ?? 'any');
  const [due, setDue] = useState([1, 8]);
  return (
    <Over title={e.title} done>
      <MultilineField
        name={e.fieldName}
        minHeight={56}
        value={name}
        onChange={setName}
        onEnter={none}
        error={name.trim() ? null : e.nameEmpty}
      />
      <Text top={20}>{e.howOften}</Text>
      <Chips columns={2} name={e.howOften} top={8}>
        {(Object.keys(e.often) as Often[]).map((key) => (
          <Chip key={key} selected={often === key} onClick={() => setOften(key)}>
            {e.often[key]}
          </Chip>
        ))}
      </Chips>
      {often === 'weekdays' ? (
        <CircleButtons
          name={e.often.weekdays}
          options={LETTERS.map((text, index) => ({ value: index + 1, text }))}
          isOn={(value) => weekdays.includes(value)}
          onPress={(value) =>
            setWeekdays(
              weekdays.includes(value)
                ? weekdays.filter((day) => day !== value)
                : [...weekdays, value],
            )
          }
        />
      ) : null}
      {often === 'weekly' ? (
        <CircleButtons
          name={e.often.weekly}
          unit={e.timesUnit}
          options={[1, 2, 3, 4, 5, 6].map((value) => ({
            value,
            text: `${value}`,
            name: e.timesName(value),
          }))}
          isOn={(value) => value === times}
          onPress={setTimes}
        />
      ) : null}
      {often === 'once' ? (
        <>
          <Text top={20}>{e.until}</Text>
          <Chips columns={2} name={e.until} top={8}>
            <Chip selected>{e.dueSet}</Chip>
            <Chip selected={false}>{e.dueNone}</Chip>
          </Chips>
          <DateSelects
            top={8}
            month={due[0]!}
            day={due[1]!}
            daysInMonth={31}
            onChange={(month, day) => setDue([month, day])}
          />
        </>
      ) : (
        <>
          <Text top={20}>{e.when}</Text>
          <Chips columns={3} name={e.when} top={8}>
            {Object.entries(e.times).map(([key, text]) => (
              <Chip key={key} selected={when === key} onClick={() => setWhen(key)}>
                {text}
              </Chip>
            ))}
          </Chips>
        </>
      )}
      <TextButton start top={12}>
        {e.swap}
      </TextButton>
    </Over>
  );
}

function ShapeSheet() {
  const [shape, setShape] = useState('mandalart');
  const large = useLargeText();
  return (
    <Over title={C.shape.title}>
      {(
        [
          ['mandalart', 'plan'],
          ['taskList', 'list'],
          ['mindmap', 'mindmap'],
        ] as const
      )
        .filter(([key]) => !large || key !== 'mindmap')
        .map(([key, icon]) => (
          <Row
            key={key}
            size="snug"
            icon={icon}
            chosen={shape === key}
            onClick={() => setShape(key)}
          >
            {C.shape[key]}
          </Row>
        ))}
      <Text small top={12}>
        {C.shape.note}
      </Text>
    </Over>
  );
}

function WishSheet() {
  const [wish, setWish] = useState(WISH);
  return (
    <Over title={C.wish.title} done>
      <MultilineField
        name={C.wish.title}
        value={wish}
        onChange={setWish}
        hint={C.wish.help}
        error={wish.trim() ? null : C.wish.empty}
      />
    </Over>
  );
}

const PeriodSheet = () => (
  <Over title={C.period.title} done>
    <Text small top={24}>
      {C.period.lastDay}
    </Text>
    <DateSelects top={8} month={12} day={31} daysInMonth={31} onChange={none} />
  </Over>
);

const HardSheet = () => (
  <Over title={C.hard.title}>
    <Text>{C.hard.help}</Text>
    <Text top={12}>{C.hard.line}</Text>
    <MainButton>{C.hard.call}</MainButton>
    <TextButton quiet>{C.hard.fix}</TextButton>
  </Over>
);

/** Every part in the states that no screen above shows. */
function Parts() {
  const [on, setOn] = useState(true);
  const [text, setText] = useState('');
  const [step, setStep] = useState(0);
  return (
    <Screen
      top={back}
      buttons={
        <ButtonArea note={<ErrorText top={0}>{C.common.offline}</ErrorText>} endsWithText>
          <MainButton onClick={() => setStep(1)}>{C.agree.title}</MainButton>
          <TextButton quiet>{C.line.writeMyself}</TextButton>
        </ButtonArea>
      }
    >
      <Title help="제목 아래 설명">부품</Title>
      <Heading top={24}>버튼</Heading>
      <MainButton top={12}>주 버튼</MainButton>
      <MainButton top={8} disabled>
        못 누름
      </MainButton>
      <MainButton top={8} busy>
        {C.three.busy}
      </MainButton>
      <MainButton top={8}>
        글이 두 줄이 되면 버튼이 높아지고 글은 모두 가운데에 그대로 보여요
      </MainButton>
      <TextButton>다음 할 일</TextButton>
      <TextButton quiet>다른 길</TextButton>
      <TextButton start>왼쪽 정렬</TextButton>
      <Heading top={24}>입력칸</Heading>
      <TextField
        label="이름표"
        value={text}
        onChange={setText}
        hint="도움말"
        placeholder="흐린 글"
      />
      <TextField label="오류" value={text} onChange={setText} error={C.mailJoin.emailWrong} />
      <PasswordField label="비밀번호" value={text} onChange={setText} />
      <MultilineField
        top={16}
        name="여러 줄"
        value={text}
        onChange={setText}
        placeholder="여러 줄"
      />
      <DateSelects top={16} month={2} day={3} daysInMonth={28} onChange={none} />
      <Heading top={24}>칩</Heading>
      <Chips top={12}>
        <Chip selected={on} onClick={() => setOn(!on)}>
          고름
        </Chip>
        <Chip selected={!on} onClick={() => setOn(!on)}>
          안 고름
        </Chip>
        <Chip accent>누르는 글</Chip>
      </Chips>
      <Heading top={24}>동그라미와 막대</Heading>
      <Text top={12}>한 날, 안 한 날, 오늘, 쉬는 날</Text>
      <WeekMarks
        name={C.today.weekName(1)}
        marks={weekOf(['done', 'open', 'today', 'off', 'done', 'today', 'open'], LETTERS)}
      />
      <CircleButtons
        name="요일"
        options={LETTERS.map((letter, index) => ({ value: index, text: letter }))}
        isOn={(value) => value % 2 === 0}
        onPress={none}
      />
      <div style={{ display: 'flex' }}>
        <TickCircle item="물 한 잔" done={on} onToggle={() => setOn(!on)} />
        <TickCircle item="산책" done={!on} onToggle={() => setOn(!on)} />
      </div>
      {[0, 1, 50, 100].map((value) => (
        <ProgressBar key={value} top={8} value={value} name={`${value}%`} />
      ))}
      <Heading top={24}>카드와 줄</Heading>
      <Card top={12}>
        <Row small="작은 글">보통 줄</Row>
        <Row size="tight" small="매일, 아침" checked={on} onClick={() => setOn(!on)}>
          촘촘한 줄
        </Row>
        <Row value="하는 중">
          아침에 일어나자마자 미지근한 물 한 잔 천천히 마시기처럼 이름이 아주 긴 할 일
        </Row>
        <AddRow>더하기 줄</AddRow>
      </Card>
      <Card top={16}>
        <ProgressItem area="몸" title="물 한 잔" times="180일" percent={99} />
        <ProgressItem area="여행" title="여권 새로 만들기" done={C.plan.finishedMark} />
      </Card>
      <Heading top={24}>아홉 칸</Heading>
      <div style={{ marginTop: 12 }}>
        <NineBoxes
          cells={['몸과 마음을 함께 돌보기', '여행', null, '영어', '식사'].map((title) =>
            title ? { title, value: '12%', onPress: none } : null,
          )}
          centre={{ title: '전체', value: '0%', zero: true }}
        />
      </div>
      <Sheet
        open={step > 0}
        onClose={() => setStep(step - 1)}
        title={step === 1 ? '첫 번째 창' : '두 번째 창'}
      >
        {step === 1 ? (
          <Row onClick={() => setStep(2)}>창 위에서 다른 창 열기</Row>
        ) : (
          Array.from({ length: 40 }, (_, index) => <Text key={index}>긴 창 {index + 1}</Text>)
        )}
      </Sheet>
    </Screen>
  );
}

export const SCENES: Record<string, { title: string; Page: () => ReactNode }> = {
  parts: { title: '부품 모두', Page: Parts },
  line: { title: '한 줄 적기', Page: () => <Line /> },
  'line-over': {
    title: '200자 넘음',
    Page: () => <Line text={'매일 아침 물 한 잔\n저녁 산책 주 3번\n'.repeat(11)} state="over" />,
  },
  'line-unclear': { title: '뜻을 모름', Page: () => <Line text="잘 살고 싶어" state="unclear" /> },
  join: { title: '가입하기', Page: Join },
  'mail-join': { title: '이메일로 가입', Page: () => <MailJoin /> },
  'mail-join-wrong': { title: '이메일로 가입, 오류', Page: () => <MailJoin wrong /> },
  mail: { title: '메일 확인', Page: Mail },
  confirmed: { title: '메일을 누른 뒤', Page: Confirmed },
  making: { title: '만드는 중', Page: Making },
  three: { title: '3개로 시작', Page: () => <Three /> },
  'three-failed': { title: '3개로 시작, 오류', Page: () => <Three failed /> },
  pick: { title: '더 고르기', Page: Pick },
  manual: { title: '직접 적기', Page: Manual },
  today: { title: '오늘, 저녁', Page: () => <Today /> },
  'today-morning': { title: '오늘, 하나 함', Page: () => <Today morning /> },
  plan: { title: '계획', Page: Plan },
  agree: { title: '창: 필수 동의', Page: AgreeSheet },
  area: { title: '창: 한 칸, 시작 전', Page: () => <AreaSheet /> },
  'area-started': { title: '창: 한 칸, 시작 뒤', Page: () => <AreaSheet started /> },
  edit: { title: '창: 할 일 고치기', Page: () => <EditSheet item={WALK} start="weekly" /> },
  'edit-once': { title: '창: 한 번만', Page: () => <EditSheet item={PASSPORT} start="once" /> },
  wish: { title: '창: 바라는 것', Page: WishSheet },
  period: { title: '창: 기간', Page: PeriodSheet },
  shape: { title: '창: 모양', Page: ShapeSheet },
  hard: { title: '창: 힘든 글', Page: HardSheet },
};
