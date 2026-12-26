'use client';

import { START_COPY } from '@blueprint/client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconButton } from './controls';
import { classes, useKeyboardSpace, useLargeText } from './hooks';
import { Icon } from './icon';
import './start.css';

/**
 * One screen. The page scrolls; the top row, the buttons and the tabs stay.
 * `second` is what stands at the right from 960px on, and below `children`
 * before that. `buttons` belong to the last column unless `buttonsFirst`.
 */
export function Screen({
  top,
  children,
  second,
  buttons,
  buttonsFirst = false,
  tabs,
  white = false,
  scrollButtons = false,
}: {
  top?: ReactNode;
  children: ReactNode;
  second?: ReactNode;
  buttons?: ReactNode;
  buttonsFirst?: boolean;
  tabs?: ReactNode;
  /** The surface colour instead of the canvas. */
  white?: boolean;
  /** With large text the buttons scroll away with the rest. */
  scrollButtons?: boolean;
}) {
  const large = useLargeText();
  const two = second !== undefined;
  return (
    <main
      className={classes(
        'st st-screen',
        two && 'is-two',
        white && 'is-white',
        large && 'is-large',
        large && scrollButtons && 'scrolls-buttons',
        !!buttons && 'has-buttons',
      )}
    >
      {top}
      <div className="st-columns">
        <div className="st-column">
          <div className={classes('st-part', !two && 'is-last')}>{children}</div>
          {!two || buttonsFirst ? buttons : null}
        </div>
        {two ? (
          <div className="st-column">
            <div className="st-part is-last">{second}</div>
            {buttonsFirst ? null : buttons}
          </div>
        ) : null}
      </div>
      {tabs}
    </main>
  );
}

export function TopRow({
  onBack,
  backName = START_COPY.common.back,
  right,
}: {
  onBack?: () => void;
  backName?: string;
  right?: ReactNode;
}) {
  return (
    <div className="st-top">
      {onBack ? <IconButton icon="back" name={backName} onClick={onBack} /> : <span />}
      {right}
    </div>
  );
}

/**
 * The buttons at the lower end. A line appears over them only while something
 * is still hidden below; it is looked at again whenever anything moves or grows.
 */
export function ButtonArea({
  note,
  endsWithText = false,
  children,
}: {
  /** An error or a sentence, 12 above the button. */
  note?: ReactNode;
  /** The last one is a text button: less space below. */
  endsWithText?: boolean;
  children: ReactNode;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [covers, setCovers] = useState(false);
  useKeyboardSpace(area);

  useEffect(() => {
    const element = area.current;
    const parts = [...(element?.closest('main')?.querySelectorAll('.st-part') ?? [])];
    if (!element) return;
    const look = () => {
      const own = element.getBoundingClientRect();
      setCovers(
        parts.some((part) => {
          const box = part.getBoundingClientRect();
          return box.left < own.right && box.right > own.left && box.bottom > own.top + 1;
        }),
      );
    };
    const sizes = new ResizeObserver(look);
    for (const part of [element, ...parts]) sizes.observe(part);
    window.addEventListener('scroll', look, { passive: true });
    window.addEventListener('resize', look);
    return () => {
      sizes.disconnect();
      window.removeEventListener('scroll', look);
      window.removeEventListener('resize', look);
    };
  }, []);

  return (
    <div
      ref={area}
      className={classes('st-buttons', endsWithText && 'ends-with-text', covers && 'covers')}
    >
      {note ? <div className="st-buttons-note">{note}</div> : null}
      {children}
    </div>
  );
}

export type StartTab = 'today' | 'plan';

export function BottomTabs({
  active,
  onSelect,
}: {
  active: StartTab;
  onSelect(tab: StartTab): void;
}) {
  return (
    <nav className="st-tabs">
      {(['today', 'plan'] as const).map((tab) => (
        <button
          key={tab}
          type="button"
          aria-current={tab === active ? 'page' : undefined}
          onClick={() => onSelect(tab)}
        >
          <Icon name={tab} />
          {START_COPY[tab].tab}
        </button>
      ))}
    </nav>
  );
}
