import {
  START_ICONS,
  type StartIcon,
  type StartIconName,
  type ThemeColors,
} from '@blueprint/client';

const variable = (color: keyof ThemeColors) =>
  `var(--bp-${color.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)})`;

/** A drawing beside words or inside a named button: it is never read out. */
export function Icon({ name, color }: { name: StartIconName; color?: keyof ThemeColors }) {
  const { size, line, path, circle, rects, color: own }: StartIcon = START_ICONS[name];
  const paint = color ?? own;
  const ink = paint ? variable(paint) : 'currentColor';
  return (
    <svg
      className={`st-icon st-icon-${size} st-icon-${name}`}
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      fill={line ? 'none' : ink}
      stroke={line ? ink : 'none'}
      strokeWidth={line || undefined}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {circle ? <circle cx={circle[0]} cy={circle[1]} r={circle[2]} /> : null}
      {rects?.map(([x, y, width, height, r]) => (
        <rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx={r} />
      ))}
      {path ? <path d={path} /> : null}
    </svg>
  );
}
