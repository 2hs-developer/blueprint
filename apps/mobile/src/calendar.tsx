import { WEEKDAYS, formatDay, spacing } from '@blueprint/client';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from './account';
import { LeftIcon, RightIcon } from './icons';
import { monthWeeks, shiftMonth, yearMonthOf } from './lib/calendar';
import { IconButton, T } from './ui';

/** From Sunday, as calendars in Korea are printed. */
const SUNDAY_FIRST = [WEEKDAYS[6], ...WEEKDAYS.slice(0, 6)];

/** One month to pick a day from; the year is one more tap away than a month. */
export function Calendar({
  value,
  today,
  onChange,
}: {
  value: string | null;
  today: string;
  onChange(date: string): void;
}) {
  const c = useColors();
  const [shown, setShown] = useState(() => yearMonthOf(value ?? today));
  /** The twelve months of a year instead of the days of a month. */
  const [months, setMonths] = useState(false);
  const { year, month } = shown;
  const thisYear = Number(today.slice(0, 4));
  const by = months ? 12 : 1;
  const before = shiftMonth(shown, -by);
  const after = shiftMonth(shown, by);

  const cell = (
    key: string,
    text: string | number,
    label: string,
    selected: boolean,
    mark: boolean,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.cell, pressed ? { opacity: 0.6 } : null]}
    >
      <View
        style={[
          months ? styles.month : styles.day,
          selected ? { backgroundColor: c.accent } : null,
        ]}
      >
        <T tone={selected ? 'onAccent' : mark ? 'accent' : 'text'}>{text}</T>
      </View>
    </Pressable>
  );

  return (
    <View>
      <View style={styles.head}>
        <IconButton
          label={months ? '이전 해' : '이전 달'}
          disabled={!before}
          onPress={() => before && setShown(before)}
        >
          <LeftIcon color={before ? c.text : c.bullet} />
        </IconButton>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            months ? `${year}년, 날짜 고르기로 돌아가기` : `${year}년 ${month}월, 달 고르기`
          }
          onPress={() => setMonths(!months)}
          style={({ pressed }) => [styles.name, pressed ? { opacity: 0.6 } : null]}
        >
          <T accessibilityLiveRegion="polite">{months ? `${year}년` : `${year}년 ${month}월`}</T>
        </Pressable>
        <IconButton
          label={months ? '다음 해' : '다음 달'}
          end
          disabled={!after}
          onPress={() => after && setShown(after)}
        >
          <RightIcon color={after ? c.text : c.bullet} />
        </IconButton>
      </View>
      {months ? (
        [0, 3, 6, 9].map((start) => (
          <View key={start} style={styles.week}>
            {[1, 2, 3].map((offset) => {
              const item = start + offset;
              return cell(
                String(item),
                `${item}월`,
                `${year}년 ${item}월`,
                item === month,
                false,
                () => {
                  setShown({ year, month: item });
                  setMonths(false);
                },
              );
            })}
          </View>
        ))
      ) : (
        <>
          <View
            style={styles.week}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            aria-hidden
          >
            {SUNDAY_FIRST.map(([day, short]) => (
              <T key={day} size="caption" tone="muted" center style={styles.weekday}>
                {short}
              </T>
            ))}
          </View>
          {monthWeeks(year, month).map((week, index) => (
            <View key={index} style={styles.week}>
              {week.map((date, day) =>
                date ? (
                  cell(
                    date,
                    Number(date.slice(8)),
                    `${formatDay(date, thisYear)} ${SUNDAY_FIRST[day]![2]}${date === today ? ', 오늘' : ''}`,
                    date === value,
                    date === today,
                    () => onChange(date),
                  )
                ) : (
                  <View key={`empty-${day}`} style={styles.cell} />
                ),
              )}
            </View>
          ))}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { minHeight: 48, paddingHorizontal: spacing.md, justifyContent: 'center' },
  week: { flexDirection: 'row' },
  cell: { flex: 1, minWidth: 0, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  weekday: { flex: 1, minWidth: 0, paddingVertical: spacing.sm },
  day: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  month: {
    minWidth: 72,
    minHeight: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
