'use client';

import {
  AppError,
  COPY,
  PLAN_FORMATS,
  PLAN_FORMAT_LABELS,
  planFormatOf,
  type BoardDetail,
  type PlanFormatsApi,
} from '@blueprint/client';
import { addBoardView, setDefaultView } from '@blueprint/core';
import type { BoardView, PlanFormat } from '@blueprint/shared-types';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { isOnline, useOfflineStatus } from '../lib/offline';
import { CheckIcon, DownIcon, ListIcon, MindmapIcon, NineIcon } from './icons';
import { Sheet } from './ui';

const ICONS: Record<PlanFormat, ComponentType> = {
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
  return (
    <div className="format-picker" role="group" aria-label={COPY.newPlan.formats}>
      {PLAN_FORMATS.map(({ format, name }) => {
        const Icon = ICONS[format];
        return (
          <button
            key={format}
            type="button"
            aria-pressed={format === value}
            disabled={disabled}
            onClick={() => onChoose(format)}
          >
            <Icon />
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** The format's name in the top bar of a board, and the sheet it opens. */
export function FormatSwitch({
  value,
  onChoose,
}: {
  value: PlanFormat;
  onChoose(format: PlanFormat): void;
}) {
  const [open, setOpen] = useState(false);
  const { name } = PLAN_FORMAT_LABELS[value];
  return (
    <>
      <button
        type="button"
        className="format-switch"
        aria-label={COPY.format.open(name)}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span>{name}</span>
        <DownIcon small />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={COPY.format.title}>
        <p className="muted">{COPY.format.help}</p>
        <ul className="format-options">
          {PLAN_FORMATS.map((item) => {
            const Icon = ICONS[item.format];
            return (
              <li key={item.format}>
                <button
                  type="button"
                  aria-pressed={item.format === value}
                  onClick={() => {
                    setOpen(false);
                    if (item.format !== value) onChoose(item.format);
                  }}
                >
                  <Icon />
                  <span className="grow">
                    {item.name}
                    <span className="caption">{item.description}</span>
                  </span>
                  {item.format === value ? <CheckIcon /> : null}
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </>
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
 * saved, the last saved format comes back with a message. Without a connection
 * the choice only changes what is on screen, and is saved when it returns.
 * Answers for a board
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

  /** Chosen without a connection. */
  const unsaved = useRef<PlanFormat | null>(null);

  // Another board, or none: what was chosen before has nothing to say here.
  useEffect(
    () => () => {
      newest.current += 1;
      unsaved.current = null;
      setChosen(null);
    },
    [boardId],
  );

  function choose(format: PlanFormat) {
    if (!api || !boardId) return;
    newest.current += 1;
    const mine = newest.current;
    setChosen({ boardId, format });
    unsaved.current = isOnline() ? null : format;
    if (unsaved.current) return;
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

  const online = useOfflineStatus()?.online ?? true;
  useEffect(() => {
    if (online && unsaved.current) choose(unsaved.current);
    // Only when the connection returns.
  }, [online]);

  const saved: PlanFormat = detail ? planFormatOf(detail) : 'mandalart';
  return { format: chosen?.boardId === boardId ? chosen!.format : saved, choose };
}
