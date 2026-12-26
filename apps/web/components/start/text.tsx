import type { HTMLAttributes, ReactNode } from 'react';
import { classes } from './hooks';

/** Space above, in px. Parts have no outer space of their own. */
export interface Spaced {
  top?: number;
}

export const space = (top?: number) => (top === undefined ? undefined : { marginTop: top });

interface TextProps extends HTMLAttributes<HTMLElement>, Spaced {
  as?: 'p' | 'span' | 'div';
  small?: boolean;
  tone?: 'text' | 'muted' | 'small' | 'accent' | 'danger';
  center?: boolean;
}

export function Text({
  as: Tag = 'p',
  small,
  tone = small ? 'small' : 'text',
  center,
  top,
  children,
  ...rest
}: TextProps) {
  return (
    <Tag
      {...rest}
      style={space(top)}
      className={classes('st-text', small && 'is-small', `is-${tone}`, center && 'is-center')}
    >
      {children}
    </Tag>
  );
}

/** An error where it happened. It is read out at once. */
export function ErrorText({
  children,
  id,
  top = 8,
}: { children: ReactNode; id?: string } & Spaced) {
  return (
    <Text small tone="danger" top={top} role="alert" id={id} tabIndex={-1}>
      {children}
    </Text>
  );
}

/** Lines that read as one sentence. */
export function Lines({ lines }: { lines: readonly string[] }) {
  return lines.map((line, index) => (
    <span key={line} className="st-line">
      {index > 0 ? ' ' : null}
      {line}
    </span>
  ));
}

/** The one sentence of a screen. Focus goes here when the screen changes. */
export function Title({
  children,
  help,
}: {
  children: string | readonly string[];
  help?: ReactNode;
}) {
  return (
    <>
      <h1 className="st-title" tabIndex={-1}>
        {typeof children === 'string' ? children : <Lines lines={children} />}
      </h1>
      {help ? (
        <Text tone="muted" top={4}>
          {help}
        </Text>
      ) : null}
    </>
  );
}

/** The title of screens without a top row, with what stands at its right. */
export function TitleRow({
  children,
  action,
  tall = false,
}: {
  children: string | readonly string[];
  action?: ReactNode;
  /** Two lines of title: the action stays beside the first. */
  tall?: boolean;
}) {
  return (
    <div
      className={classes('st-title-row', tall && 'is-tall', Array.isArray(children) && 'is-two')}
    >
      <Title>{children}</Title>
      {action}
    </div>
  );
}

export function Heading({ children, top }: { children: ReactNode } & Spaced) {
  return (
    <h2 className="st-heading" style={space(top)}>
      {children}
    </h2>
  );
}

/** The small name over a group of rows. */
export function GroupTitle({ children }: { children: ReactNode }) {
  return <h2 className="st-group-title">{children}</h2>;
}
