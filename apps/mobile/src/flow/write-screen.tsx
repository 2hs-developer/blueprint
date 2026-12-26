import { PLAN_WORDS, START_COPY, spacing, localClock } from '@blueprint/client';
import { PLAN_TEXT_MAX_LENGTH } from '@blueprint/shared-types';
import { startChoice } from '@blueprint/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { BoardSwitcher } from '../board-switcher';
import { OverlayHost } from '../screen';
import {
  ButtonArea,
  Chip,
  Chips,
  ExampleBox,
  IconButton,
  MainButton,
  MultilineField,
  Screen,
  Sheet,
  SmallAction,
  Text,
  TextButton,
  Title,
  TopRow,
} from '../start';
import type { Flow } from './use-flow';

const { line: LINE, common, hard: HARD } = START_COPY;
const COUNT_FROM = 160;

/** S-start-01. */
export function WriteScreen({ flow }: { flow: Flow }) {
  const { write, member, hasPlan } = flow;
  const router = useRouter();
  const [switcher, setSwitcher] = useState(false);
  const { line, note, asked, redo } = write;
  const clock = localClock();
  const month = Number(clock.date.slice(5, 7));
  const used = line.trim().length;
  const over = note === 'tooLong' && used > PLAN_TEXT_MAX_LENGTH;
  const error = {
    empty: LINE.empty,
    tooShort: LINE.tooShort,
    tooLong: over ? LINE.tooLong : null,
    offline: common.offline,
    planLimit: START_COPY.notPlaced.planLimit,
  };
  const { example, unclear } = LINE;
  return (
    <>
      <OverlayHost
        footerHeight={0}
        overlay={
          <BoardSwitcher
            open={switcher}
            boards={flow.boards}
            currentId={null}
            currentPct={0}
            onChoose={() => undefined}
            onArchived={(id) => {
              setSwitcher(false);
              router.dismissTo({ pathname: '/', params: { board: id, tab: 'plan' } });
            }}
            onNew={() => setSwitcher(false)}
            onClose={() => setSwitcher(false)}
          />
        }
      >
        <Screen
          scrollButtons
          endsWithText={!over}
          top={
            <TopRow
              onBack={redo ? flow.back : undefined}
              backName={LINE.backName}
              right={
                !member ? (
                  <SmallAction onPress={flow.account.toLogin}>{LINE.login}</SmallAction>
                ) : hasPlan && !redo ? (
                  <IconButton icon="close" name={common.close} onPress={() => flow.leave()} />
                ) : hasPlan || redo ? undefined : (
                  // Without a plan this is the home: the way to everything else.
                  <View style={{ flexDirection: 'row' }}>
                    {flow.boards.length > 0 ? (
                      <SmallAction onPress={() => setSwitcher(true)}>
                        {PLAN_WORDS.plans}
                      </SmallAction>
                    ) : null}
                    <IconButton
                      icon="settings"
                      name={START_COPY.plan.settings}
                      onPress={() => router.push('/settings')}
                    />
                  </View>
                )
              }
            />
          }
          buttons={
            <ButtonArea>
              <MainButton onPress={over ? write.moveAsIs : write.submit}>
                {over
                  ? LINE.moveAsIs
                  : asked?.length === 0
                    ? unclear.submitAsIs
                    : member
                      ? LINE.submitMember
                      : LINE.submitGuest}
              </MainButton>
              {over ? null : (
                <TextButton quiet onPress={() => flow.go('manual')}>
                  {LINE.writeMyself}
                </TextButton>
              )}
            </ButtonArea>
          }
        >
          <Title
            help={
              write.kept === 'limit'
                ? LINE.keptAfterLimit
                : write.kept === 'nextDay'
                  ? LINE.keptNextDay
                  : undefined
            }
          >
            {LINE.question({ month, hasPlan })}
          </Title>
          <MultilineField
            top={spacing.md}
            name={LINE.fieldName}
            value={line}
            placeholder={LINE.placeholder(month)}
            count={used >= COUNT_FROM ? LINE.length(used) : null}
            error={note ? error[note] : null}
            onChange={write.setLine}
          />
          {over ? null : (
            <Text small top={spacing.sm}>
              {member ? LINE.memberNote : LINE.guestNote.join('\n')}
            </Text>
          )}
          {over ? null : asked ? (
            <>
              <Text top={spacing.md} accessibilityLiveRegion="polite">
                {unclear.ask}
              </Text>
              <Chips top={12}>
                {unclear.chips.map((chip) => (
                  <Chip
                    key={chip}
                    selected={asked.includes(chip)}
                    onPress={() =>
                      write.setAsked(
                        asked.includes(chip)
                          ? asked.filter((one) => one !== chip)
                          : [...asked, chip],
                      )
                    }
                  >
                    {chip}
                  </Chip>
                ))}
              </Chips>
            </>
          ) : redo ? (
            <>
              <Text top={spacing.md} accessibilityLiveRegion="polite">
                {redo === 'same' ? LINE.redo.same : LINE.redo.hint}
              </Text>
              <Text small top={spacing.sm}>
                {LINE.redo.note}
              </Text>
            </>
          ) : (
            <ExampleBox
              top={spacing.md}
              tag={example.tag}
              title={example.title}
              areas={example.areas}
              centre={example.center(Number(startChoice(clock).end_day.slice(0, 4)))}
              listTitle={example.firstThree}
              items={example.items}
            />
          )}
        </Screen>
      </OverlayHost>
      {/* S-start-20. */}
      <Sheet open={flow.care} onClose={flow.closeCare} title={HARD.title}>
        <Text>{HARD.help}</Text>
        <Text top={12} selectable>
          {HARD.line}
        </Text>
        <MainButton
          top={20}
          onPress={() => void Linking.openURL(`tel:${HARD.phone}`).catch(() => undefined)}
        >
          {HARD.call}
        </MainButton>
        <TextButton quiet onPress={flow.closeCare}>
          {HARD.fix}
        </TextButton>
      </Sheet>
    </>
  );
}
