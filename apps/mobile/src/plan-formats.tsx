import {
  AppError,
  COPY,
  PLAN_FORMATS,
  PLAN_FORMAT_LABELS,
  planFormatOf,
  radius,
  spacing,
  type BoardDetail,
  type PlanFormatsApi,
} from '@blueprint/client';
import { addBoardView, setDefaultView } from '@blueprint/core';
import type { BoardView, PlanFormat } from '@blueprint/shared-types';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useColors } from './account';
import { CheckIcon, DownIcon, ListIcon, MindmapIcon, NineIcon, type IconProps } from './icons';
import { Sheet } from './screen';
import { T, layout } from './ui';

const ICONS: Record<PlanFormat, ComponentType<IconProps>> = {
  mandalart: NineIcon,
  task_list: ListIcon,
  mindmap: MindmapIcon,
};

/** Three small pictures under a draft: which format it is shown in. */
export function FormatPicker({
  value,
  disabled,
  onChoose,
}: {
  value: PlanFormat;
  disabled: boolean;
  onChoose(format: PlanFormat): void;
}) {
  const c = useColors();
  return (
    <View
      style={styles.picker}
      accessibilityRole="radiogroup"
      accessibilityLabel={COPY.newPlan.formats}
    >
      {PLAN_FORMATS.map(({ format, name }) => {
        const Icon = ICONS[format];
        const selected = format === value;
        return (
          <Pressable
            key={format}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: selected, disabled }}
            disabled={disabled}
            onPress={() => onChoose(format)}
            style={({ pressed }) => [
              styles.pick,
              selected
                ? { backgroundColor: c.accentSoft, borderColor: c.accent }
                : { backgroundColor: c.surface, borderColor: 'transparent' },
              pressed ? { opacity: 0.6 } : null,
            ]}
          >
            <Icon color={selected ? c.accent : c.textMuted} />
            <T size="caption" tone={selected ? 'accent' : 'muted'} center>
              {name}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The format's name in the top bar of a board. */
export function FormatButton({ value, onPress }: { value: PlanFormat; onPress(): void }) {
  const { name } = PLAN_FORMAT_LABELS[value];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={COPY.format.open(name)}
      onPress={onPress}
      style={({ pressed }) => [styles.switch, pressed ? { opacity: 0.6 } : null]}
    >
      <T>{name}</T>
      <DownIcon small />
    </Pressable>
  );
}

/** What the format's name opens. */
export function FormatSheet({
  open,
  value,
  onChoose,
  onClose,
}: {
  open: boolean;
  value: PlanFormat;
  onChoose(format: PlanFormat): void;
  onClose(): void;
}) {
  const c = useColors();
  return (
    <Sheet open={open} onClose={onClose} title={COPY.format.title}>
      <T tone="muted">{COPY.format.help}</T>
      <View style={styles.options} accessibilityRole="radiogroup">
        {PLAN_FORMATS.map((item) => {
          const Icon = ICONS[item.format];
          const selected = item.format === value;
          return (
            <Pressable
              key={item.format}
              accessibilityRole="radio"
              accessibilityLabel={`${item.name}, ${item.description}`}
              accessibilityState={{ checked: selected }}
              onPress={() => {
                onClose();
                if (!selected) onChoose(item.format);
              }}
              style={({ pressed }) => [
                styles.option,
                selected
                  ? { backgroundColor: c.accentSoft, borderColor: c.accent }
                  : { backgroundColor: c.canvas, borderColor: 'transparent' },
                pressed ? { opacity: 0.6 } : null,
              ]}
            >
              <Icon color={selected ? c.accent : c.text} />
              <View style={layout.grow}>
                <T tone={selected ? 'accent' : 'text'}>{item.name}</T>
                <T size="caption" tone={selected ? 'accent' : 'muted'}>
                  {item.description}
                </T>
              </View>
              {selected ? <CheckIcon color={c.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Sheet>
  );
}

/** The board's views after `view` became the default one. */
export function withDefaultView(views: readonly BoardView[], view: BoardView): BoardView[] {
  return views.some((item) => item.id === view.id)
    ? setDefaultView(views, view.id)
    : addBoardView(views, view);
}

/**
 * The format a board is shown in. A choice is on screen at once and saved
 * behind it, one at a time and in order. When the newest choice cannot be
 * saved, the last saved format comes back with a message. Answers for a board
 * that is no longer on screen change nothing here.
 */
export function useBoardFormat(
  detail: BoardDetail | null,
  api: PlanFormatsApi | null,
  /** The board's views changed on the server. */
  onSaved: (boardId: string, view: BoardView) => void,
  show: (message: string) => void,
) {
  const boardId = detail?.board.id ?? null;
  const [chosen, setChosen] = useState<{ boardId: string; format: PlanFormat } | null>(null);
  const newest = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  // Another board, or none: what was chosen before has nothing to say here.
  useEffect(
    () => () => {
      newest.current += 1;
      setChosen(null);
    },
    [boardId],
  );

  function choose(format: PlanFormat) {
    if (!api || !boardId) return;
    newest.current += 1;
    const mine = newest.current;
    setChosen({ boardId, format });
    const save = queue.current.then(() => api.switchFormat(boardId, format));
    queue.current = save.catch(() => undefined);
    save.then(
      (view) => {
        onSaved(boardId, view);
        if (mine === newest.current) setChosen(null);
      },
      (cause: unknown) => {
        if (mine !== newest.current) return;
        setChosen(null);
        // A full board has its own answer; anything else can be tried again.
        const limited = cause instanceof AppError && cause.code === 'limit_reached';
        show(limited ? cause.message : COPY.format.failed);
      },
    );
  }

  const saved: PlanFormat = detail ? planFormatOf(detail) : 'mandalart';
  return { format: chosen?.boardId === boardId ? chosen!.format : saved, choose };
}

const styles = StyleSheet.create({
  picker: { flexDirection: 'row', gap: spacing.sm },
  pick: {
    flex: 1,
    minWidth: 0,
    minHeight: 72,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: 6,
    borderWidth: 2,
    borderRadius: radius.md,
  },
  switch: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 },
  options: { gap: spacing.sm, marginTop: spacing.lg },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 80,
    padding: 14,
    borderWidth: 2,
    borderRadius: radius.md,
  },
});
