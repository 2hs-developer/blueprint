import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { COPY } from '@blueprint/client';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useAccount } from '../account';
import { Sheet, SheetContent } from '../screen';
import { AppButton } from '../ui';

/** Minutes after midnight, as the clock of the phone shows them today. */
const toDate = (minutes: number) => {
  const date = new Date();
  date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return date;
};
const toMinutes = (date: Date) => date.getHours() * 60 + date.getMinutes();

interface Props {
  open: boolean;
  title: string;
  /** Minutes after midnight. */
  value: number;
  onChoose(minutes: number): void;
  onClose(): void;
}

/**
 * Hour and minute, chosen the way the phone does it everywhere: Android's own
 * clock window, the wheel of iOS in a sheet. Never a list of buttons.
 */
export function TimePicker(props: Props) {
  return Platform.OS === 'android' ? <AndroidClock {...props} /> : <Wheel {...props} />;
}

function AndroidClock({ open, title, value, onChoose, onClose }: Props) {
  const { colors } = useAccount();
  const now = useRef({ title, value, onChoose, onClose, colors });
  useEffect(() => {
    now.current = { title, value, onChoose, onClose, colors };
  });
  useEffect(() => {
    if (!open) return;
    const { colors: c, ...start } = now.current;
    DateTimePickerAndroid.open({
      value: toDate(start.value),
      mode: 'time',
      is24Hour: false,
      title: start.title,
      positiveButton: { label: COPY.common.confirm, textColor: c.accent },
      negativeButton: { label: COPY.common.dismiss, textColor: c.textMuted },
      onValueChange: (_, date) => now.current.onChoose(toMinutes(date)),
      onDismiss: () => now.current.onClose(),
    });
    return () => void DateTimePickerAndroid.dismiss('time');
  }, [open]);
  return null;
}

function Wheel({ open, title, value, onChoose, onClose }: Props) {
  const [chosen, setChosen] = useState<number | null>(null);
  const close = () => {
    setChosen(null);
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title={title}>
      <SheetContent>
        <DateTimePicker
          value={toDate(chosen ?? value)}
          mode="time"
          display="spinner"
          locale="ko-KR"
          onValueChange={(_, date) => setChosen(toMinutes(date))}
        />
        <AppButton
          label={COPY.common.confirm}
          onPress={() => {
            onChoose(chosen ?? value);
            setChosen(null);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
