import { COPY, spacing, toAppError } from '@blueprint/client';
import { useState, type ReactNode } from 'react';
import { Linking, Platform, View } from 'react-native';
import { SheetRow } from '../goal-sheet';
import { ConfirmDialog, Sheet, SheetContent } from '../screen';
import {
  AppButton,
  Card,
  Chip,
  ErrorBanner,
  InfoBanner,
  List,
  SectionTitle,
  Segmented,
  Skeleton,
  T,
  layout,
} from '../ui';
import { clockTime, isQuietTime, minutesOf, timeLabel } from './model';
import { useReminderEngine, useReminders } from './provider';
import { TimePicker } from './time-picker';

const words = COPY.reminders;

type SheetName = 'ask' | 'time' | 'quiet' | 'quietFrom' | 'quietTo' | 'names';

const SWITCH = [
  ['off', words.off],
  ['on', words.on],
] as const;
const NAMES = [
  ['shown', words.namesShown],
  ['hidden', words.namesHidden],
] as const;

/** The sheets of the section; they belong over the whole screen. */
export function useReminderSheets(show: (message: string) => void) {
  const engine = useReminderEngine();
  const now = useReminders();
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The phone said no just now. */
  const [refused, setRefused] = useState(false);

  /** One change at a time; `false` when it could not be saved. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (cause) {
      setError(toAppError(cause).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function turnOn() {
    if (!engine) return;
    let allowed = false;
    const saved = await run(async () => {
      allowed = (await engine.turnOn()) === 'granted';
    });
    if (!saved) return;
    setSheet(null);
    setRefused(!allowed);
    if (allowed) show(words.turnedOn);
  }

  async function turnOff() {
    if (!engine) return;
    if (await run(engine.turnOff)) show(words.turnedOff);
  }

  const open = (name: SheetName) => {
    setError(null);
    setSheet(name);
  };
  const close = () => !busy && setSheet(null);

  const settings = now?.settings ?? null;
  const from = settings?.reminder_quiet_start_min ?? 0;
  const to = settings?.reminder_quiet_end_min ?? 0;
  const choosing = sheet === 'quietFrom' || sheet === 'quietTo';

  const sheets: ReactNode = (
    <>
      <ConfirmDialog
        open={sheet === 'ask'}
        title={words.askTitle}
        message={words.ask}
        confirmLabel={words.turnOn}
        busy={busy}
        error={error}
        onConfirm={() => void turnOn()}
        onClose={close}
      />
      <TimePicker
        open={sheet === 'time'}
        title={words.time}
        value={now ? minutesOf(now.time) : 0}
        onChoose={(minutes) => {
          setSheet(null);
          void run(async () => engine?.setOnPhone({ time: clockTime(minutes) }));
        }}
        onClose={close}
      />
      <Sheet
        // The clock of Android is a window over this sheet.
        open={sheet === 'quiet' || (choosing && Platform.OS === 'android')}
        onClose={close}
        title={words.quiet}
      >
        <SheetContent tight>
          <T tone="muted">{words.quietHelp}</T>
          {error ? <ErrorBanner message={error} /> : null}
          <SheetRow
            label={words.quietFrom}
            value={timeLabel(from)}
            onPress={() => open('quietFrom')}
          />
          <SheetRow label={words.quietTo} value={timeLabel(to)} onPress={() => open('quietTo')} />
        </SheetContent>
      </Sheet>
      <TimePicker
        open={choosing}
        title={`${words.quiet} ${sheet === 'quietTo' ? words.quietTo : words.quietFrom}`}
        value={sheet === 'quietTo' ? to : from}
        onChoose={(minutes) => {
          const start = sheet === 'quietTo' ? from : minutes;
          const end = sheet === 'quietTo' ? minutes : to;
          setSheet('quiet');
          void run(async () => engine?.setQuietHours(start, end));
        }}
        onClose={() => setSheet('quiet')}
      />
      <Sheet open={sheet === 'names'} onClose={close} title={words.names}>
        <SheetContent>
          <T tone="muted">{words.namesHelp}</T>
          <View style={layout.wrap} accessibilityRole="radiogroup" accessibilityLabel={words.names}>
            {NAMES.map(([value, label]) => (
              <Chip
                key={value}
                label={label}
                selected={(value === 'hidden') === now?.hide_names}
                onPress={() => {
                  setSheet(null);
                  void run(async () => engine?.setOnPhone({ hide_names: value === 'hidden' }));
                }}
              />
            ))}
          </View>
        </SheetContent>
      </Sheet>
    </>
  );

  return { sheets, open, turnOff, busy, error: sheet ? null : error, refused, setRefused };
}

/** S-06: reminders. Off until the person turns them on (REQ-16). */
export function ReminderSettingsSection({
  sheets: { open, turnOff, busy, error, refused, setRefused },
}: {
  sheets: ReturnType<typeof useReminderSheets>;
}) {
  const engine = useReminderEngine();
  const now = useReminders();
  const settings = now?.settings ?? null;
  const on = settings?.reminders_enabled ?? false;
  const blocked = on ? now?.permission !== 'granted' : refused && now?.permission !== 'granted';
  const from = settings?.reminder_quiet_start_min ?? 0;
  const to = settings?.reminder_quiet_end_min ?? 0;

  let content: ReactNode;
  if (!engine || !now) {
    content = (
      <Card>
        <T tone="muted">{words.phoneOnly}</T>
      </Card>
    );
  } else if (!settings) {
    content = now.failed ? (
      <ErrorBanner message={COPY.common.loadFailed} onRetry={() => void engine.sync()} />
    ) : (
      <Skeleton height={64} />
    );
  } else {
    content = (
      <>
        <Segmented
          label={words.title}
          options={SWITCH}
          value={on ? 'on' : 'off'}
          onChange={(value) => {
            if (busy || (value === 'on') === on) return;
            setRefused(false);
            if (value === 'on') open('ask');
            else void turnOff();
          }}
        />
        {error ? <ErrorBanner message={error} /> : null}
        {blocked ? (
          <View style={layout.gapSm}>
            <InfoBanner
              message={now.permission === 'undetermined' ? words.notAllowedHere : words.refused}
            />
            {now.permission === 'undetermined' ? (
              <AppButton label={words.allow} variant="secondary" onPress={() => open('ask')} />
            ) : (
              <AppButton
                label={words.openSettings}
                variant="secondary"
                onPress={() => void Linking.openSettings()}
              />
            )}
          </View>
        ) : null}
        {on ? (
          <List>
            <SheetRow label={words.time} value={timeLabel(now.time)} onPress={() => open('time')} />
            <SheetRow
              label={words.quiet}
              value={from === to ? words.quietNone : `${timeLabel(from)} ~ ${timeLabel(to)}`}
              onPress={() => open('quiet')}
            />
            <SheetRow
              label={words.names}
              value={now.hide_names ? words.namesHidden : words.namesShown}
              onPress={() => open('names')}
            />
          </List>
        ) : null}
        {on && isQuietTime(now.time, settings) ? (
          <T size="caption" tone="muted">
            {words.timeIsQuiet}
          </T>
        ) : null}
      </>
    );
  }

  return (
    <View style={{ gap: spacing.md }}>
      <SectionTitle>{words.title}</SectionTitle>
      <T size="caption" tone="muted">
        {words.help}
      </T>
      {content}
    </View>
  );
}
