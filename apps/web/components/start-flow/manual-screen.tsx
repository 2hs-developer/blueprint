'use client';

import {
  START_COPY,
  formOf,
  itemOf,
  itemRuleText,
  writeHand,
  type HandLines,
  type ItemForm,
} from '@blueprint/client';
import { linesOver, planLines } from '@blueprint/core';
import { useState } from 'react';
import { ItemFields } from '../plan/item-form';
import {
  ButtonArea,
  Card,
  Chip,
  Chips,
  ErrorText,
  Heading,
  MainButton,
  MultilineField,
  Row,
  Screen,
  Sheet,
  Text,
  Title,
  TopRow,
} from '../start';

const c = START_COPY.manual;
/** From so many lines on nobody needs ideas. */
const IDEAS_BELOW = 8;

/** S-start-12. Nothing here goes to the AI. */
export function ManualScreen({
  hand,
  onHand,
  line,
  guest,
  start,
  end,
  withPlan,
  busy = false,
  error,
  onSubmit,
  onBack,
}: {
  hand: HandLines;
  onHand(hand: HandLines): void;
  /** What was written for the AI before. */
  line: string;
  guest: boolean;
  start: string;
  end: string;
  /** There is an AI plan: together with it, or only these. */
  withPlan?: {
    way: 'add' | 'only';
    /** False: no room for one more area. */
    canAdd: boolean;
    /** Lines were added to it before. */
    added: boolean;
    onWay(way: 'add' | 'only'): void;
  };
  busy?: boolean;
  error?: string | null;
  onSubmit(): void;
  onBack(): void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const { items, text } = hand;
  const over = linesOver(items);
  const lines = planLines(text);
  const ideas = lines.length < IDEAS_BELOW ? c.chips.filter((chip) => !lines.includes(chip)) : [];
  const adding = withPlan?.way === 'add';
  const removing = adding && withPlan.added && items.length === 0;
  const edited = items.find(({ id }) => id === editing);

  const change = (id: string, form: ItemForm) =>
    onHand({
      ...hand,
      items: items.map((item) => (item.id === id ? { ...itemOf(item, form), edited: true } : item)),
    });

  return (
    <>
      <Screen
        top={<TopRow onBack={onBack} />}
        buttons={
          <ButtonArea note={error ? <ErrorText top={0}>{error}</ErrorText> : null}>
            <MainButton
              disabled={(items.length === 0 && !removing) || over > 0}
              busy={busy}
              onClick={onSubmit}
            >
              {busy
                ? c.busy
                : removing
                  ? c.submitRemove
                  : items.length === 0
                    ? c.submitEmpty
                    : adding
                      ? c.submitAdd(items.length)
                      : c.submit(items.length, guest)}
            </MainButton>
          </ButtonArea>
        }
      >
        <Title help={line || undefined}>{c.title}</Title>
        {withPlan ? (
          <>
            <Chips top={16} name={c.withPlan.name}>
              {withPlan.canAdd ? (
                <Chip selected={adding} onClick={() => withPlan.onWay('add')}>
                  {c.withPlan.add}
                </Chip>
              ) : null}
              <Chip selected={!adding} onClick={() => withPlan.onWay('only')}>
                {c.withPlan.only}
              </Chip>
            </Chips>
            <Text small top={8}>
              {adding ? c.withPlan.addHelp : c.withPlan.onlyHelp}
            </Text>
          </>
        ) : null}
        <MultilineField
          top={16}
          minHeight={130}
          name={c.fieldName}
          value={text}
          onChange={(next) => onHand(writeHand(hand, next))}
          placeholder={c.placeholder.join('\n')}
          error={over > 0 ? c.tooMany(over) : null}
        />
        <Text small top={8}>
          {c.note}
        </Text>
        {ideas.length > 0 ? (
          <>
            <Text small top={16}>
              {c.chipsTitle}
            </Text>
            <Chips top={8}>
              {ideas.map((chip) => (
                <Chip
                  key={chip}
                  onClick={() => {
                    const before = text.trimEnd();
                    onHand(writeHand(hand, before ? `${before}\n${chip}` : chip));
                    setSaid(c.saidAdded(chip));
                  }}
                >
                  {chip}
                </Chip>
              ))}
            </Chips>
          </>
        ) : null}
        {items.length > 0 ? (
          <>
            <Heading top={32}>{c.result}</Heading>
            <Card top={12}>
              {items.map((item) => (
                <Row
                  key={item.id}
                  aria-haspopup="dialog"
                  onClick={() => setEditing(item.id)}
                  small={
                    item.ask ? (
                      <span style={{ color: 'var(--bp-accent)' }}>{c.howOften}</span>
                    ) : (
                      itemRuleText(item)
                    )
                  }
                >
                  {item.title}
                </Row>
              ))}
            </Card>
          </>
        ) : null}
        <p className="sr-only" role="status">
          {said}
        </p>
      </Screen>
      {edited ? (
        <Sheet open done onClose={() => setEditing(null)} title={START_COPY.edit.title}>
          <ItemFields
            fixedName
            value={formOf(edited)}
            onChange={(form) => change(edited.id, form)}
            onEnter={() => setEditing(null)}
            start={start}
            end={end}
          />
        </Sheet>
      ) : null}
    </>
  );
}
