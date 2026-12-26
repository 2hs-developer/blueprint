import { START_COPY, itemRuleText } from '@blueprint/client';
import { dueWithin } from '@blueprint/core';
import { memo, useCallback, useEffect, useRef } from 'react';
import { View } from 'react-native';
import { announce } from '../plan/sheets';
import {
  ButtonArea,
  Card,
  ErrorText,
  GroupTitle,
  MainButton,
  Row,
  Screen,
  Text,
  TextButton,
  Title,
  TopRow,
} from '../start';
import { pickedOf, startWords } from './model';
import type { Flow } from './use-flow';

const { pick: PICK } = START_COPY;

/** Alone, so that a press draws one row again and not all 64. */
const PickRow = memo(function PickRow({
  id,
  title,
  rule,
  checked,
  first,
  disabled,
  onToggle,
}: {
  id: string;
  title: string;
  rule: string;
  checked: boolean;
  first: boolean;
  disabled: boolean;
  onToggle(id: string): void;
}) {
  return (
    <Row
      size="tight"
      first={first}
      small={rule}
      checked={checked}
      disabled={disabled}
      onPress={() => onToggle(id)}
    >
      {title}
    </Row>
  );
});

/** S-start-11. */
export function PickScreen({ flow }: { flow: Flow }) {
  const { plan } = flow;
  const { open: own, draft, period, starting } = plan;

  const toggle = (id: string) => {
    if (!own) return;
    const next = own.picks.includes(id)
      ? own.picks.filter((one) => one !== id)
      : [...own.picks, id];
    plan.setPicks(next);
    announce(PICK.saidPicked(next.length));
  };
  const latest = useRef(toggle);
  useEffect(() => {
    latest.current = toggle;
  });
  const onToggle = useCallback((id: string) => latest.current(id), []);

  if (!own || !draft || !period) return null;
  const byAi = own.source === 'ai';
  const picked = pickedOf(draft, own.picks);
  const { note } = startWords(own, draft, period, false);
  const starters = byAi ? pickedOf(draft, own.starters) : [];
  const groups = [
    { key: 'ai', title: PICK.aiGroup, items: starters },
    ...draft.areas.map((area, index) => ({
      key: `${index}`,
      title: area.title,
      items: area.items.filter((item) => !starters.includes(item)),
    })),
  ].filter(({ items }) => items.length > 0);
  const reset = byAi && plan.changed;

  return (
    <Screen
      endsWithText={reset}
      top={<TopRow onBack={flow.back} />}
      buttons={
        <ButtonArea
          note={
            (note && picked.length > 0) || plan.error ? (
              <>
                {note && picked.length > 0 ? <Text center>{note}</Text> : null}
                {plan.error ? <ErrorText>{plan.error}</ErrorText> : null}
              </>
            ) : null
          }
        >
          <MainButton busy={starting} disabled={picked.length === 0} onPress={plan.begin}>
            {starting ? PICK.busy : PICK.submit(picked.length)}
          </MainButton>
          {reset ? (
            <TextButton
              disabled={starting}
              onPress={() => {
                plan.setPicks(own.starters);
                announce(PICK.saidReset);
              }}
            >
              {PICK.reset}
            </TextButton>
          ) : null}
        </ButtonArea>
      }
    >
      <Title help={PICK.help}>{byAi ? PICK.title : PICK.titleOwn}</Title>
      {groups.map((group) => (
        <View key={group.key}>
          <GroupTitle>{group.title}</GroupTitle>
          <Card>
            {group.items.map((item, index) => (
              <PickRow
                key={item.id}
                id={item.id}
                title={item.title}
                rule={itemRuleText({
                  ...item,
                  due_date: dueWithin(item.due_date, period.end_day),
                })}
                first={index === 0}
                checked={own.picks.includes(item.id)}
                disabled={starting}
                onToggle={onToggle}
              />
            ))}
          </Card>
        </View>
      ))}
    </Screen>
  );
}
