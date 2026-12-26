import { START_COPY, itemRuleText, spacing } from '@blueprint/client';
import { linesOver, startChoice, type HandItem } from '@blueprint/core';
import { useState } from 'react';
import { View } from 'react-native';
import { announce } from '../plan/sheets';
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
  Text,
  Title,
  TopRow,
} from '../start';
import { DraftItemSheet } from './draft-sheets';
import { localClock } from './model';
import type { Flow } from './use-flow';

const { manual: SAYS } = START_COPY;
/** From here on the text itself needs the room. */
const CHIPS_UNTIL = 8;

/** S-start-12. */
export function ManualScreen({ flow }: { flow: Flow }) {
  const { hand, plan, member } = flow;
  const { items, text } = hand;
  const [open, setOpen] = useState<string | null>(null);
  const n = items.length;
  const over = linesOver(items);
  const line = flow.write.line.trim();
  const removes = hand.adds && n === 0 && hand.hasAdded;
  const chips =
    n >= CHIPS_UNTIL
      ? []
      : SAYS.chips.filter((chip) => !items.some((item) => item.source === chip));
  const item = items.find(({ id }) => id === open);
  const { start_day, end_day } = startChoice(localClock());

  return (
    <>
      <Screen
        top={<TopRow onBack={flow.back} />}
        buttons={
          <ButtonArea note={plan.error ? <ErrorText top={0}>{plan.error}</ErrorText> : null}>
            <MainButton
              busy={plan.starting}
              disabled={over > 0 || (n === 0 && !removes)}
              onPress={hand.submit}
            >
              {plan.starting
                ? SAYS.busy
                : removes
                  ? SAYS.submitRemove
                  : n === 0
                    ? SAYS.submitEmpty
                    : hand.adds
                      ? SAYS.submitAdd(n)
                      : SAYS.submit(n, !member)}
            </MainButton>
          </ButtonArea>
        }
      >
        <Title help={line || undefined}>{SAYS.title}</Title>
        {hand.canAdd ? (
          <Chips
            columns={2}
            top={spacing.md}
            name={SAYS.withPlan.name}
            items={[
              {
                key: 'add',
                text: SAYS.withPlan.add,
                selected: hand.adds,
                onPress: () => hand.setMode('add'),
              },
              {
                key: 'only',
                text: SAYS.withPlan.only,
                selected: !hand.adds,
                onPress: () => hand.setMode('only'),
              },
            ]}
          />
        ) : null}
        {hand.besideAi ? (
          <Text small top={spacing.sm}>
            {hand.adds ? SAYS.withPlan.addHelp : SAYS.withPlan.onlyHelp}
          </Text>
        ) : null}
        <MultilineField
          top={spacing.md}
          minHeight={130}
          name={SAYS.fieldName}
          value={text}
          placeholder={SAYS.placeholder.join('\n')}
          error={over > 0 ? SAYS.tooMany(over) : null}
          editable={!plan.starting}
          onChange={hand.setText}
        />
        <Text small top={spacing.sm}>
          {SAYS.note}
        </Text>
        {chips.length > 0 ? (
          <>
            <Text small top={spacing.md}>
              {SAYS.chipsTitle}
            </Text>
            <Chips top={spacing.sm}>
              {chips.map((chip) => (
                <Chip
                  key={chip}
                  disabled={plan.starting}
                  onPress={() => {
                    const before = text.replace(/\s+$/, '');
                    hand.setText(before === '' ? chip : `${before}\n${chip}`);
                    announce(SAYS.saidAdded(chip));
                  }}
                >
                  {chip}
                </Chip>
              ))}
            </Chips>
          </>
        ) : null}
        {n > 0 ? (
          <View style={{ marginTop: spacing.xl }}>
            <Heading>{SAYS.result}</Heading>
            <Card top={12}>
              {items.map((one, index) => (
                <Row
                  key={one.id}
                  first={index === 0}
                  small={one.ask ? SAYS.howOften : itemRuleText(one)}
                  smallTone={one.ask ? 'accent' : 'small'}
                  disabled={plan.starting}
                  onPress={() => setOpen(one.id)}
                >
                  {one.title}
                </Row>
              ))}
            </Card>
          </View>
        ) : null}
      </Screen>
      {item ? (
        <DraftItemSheet
          key={item.id}
          fixedName
          item={item}
          startDay={start_day}
          endDay={end_day}
          onDone={(next) => {
            if (next) {
              const edited: HandItem = { ...item, ...next, edited: true };
              hand.setItems(items.map((one) => (one.id === item.id ? edited : one)));
            }
            setOpen(null);
          }}
        />
      ) : null}
    </>
  );
}
