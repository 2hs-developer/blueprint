import type { ReactNode } from 'react';

function Icon({ children, small }: { children: ReactNode; small?: boolean }) {
  return (
    <svg className={`icon${small ? ' icon-sm' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      {children}
    </svg>
  );
}

interface IconProps {
  small?: boolean;
}

export const GearIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.6A7.6 7.6 0 0 0 6.9 6.6l-2.3-1-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2.6 1.5l.5 2.6h4l.5-2.6a7.6 7.6 0 0 0 2.6-1.5l2.3 1 2-3.4z" />
  </Icon>
);
export const LeftIcon = () => (
  <Icon>
    <path d="M15 5l-7 7 7 7" />
  </Icon>
);
export const RightIcon = ({ small }: IconProps) => (
  <Icon small={small}>
    <path d="M9 5l7 7-7 7" />
  </Icon>
);
export const DownIcon = ({ small }: IconProps) => (
  <Icon small={small}>
    <path d="M6 9l6 6 6-6" />
  </Icon>
);
export const CheckIcon = () => (
  <Icon>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Icon>
);
export const PlusIcon = () => (
  <Icon>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon>
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
export const DotsIcon = () => (
  <Icon>
    <circle cx="5" cy="12" r="1" />
    <circle cx="12" cy="12" r="1" />
    <circle cx="19" cy="12" r="1" />
  </Icon>
);

/** The three formats of a plan: nine squares, lines, branches. */
export const NineIcon = () => (
  <Icon>
    {[3, 10, 17].flatMap((y) =>
      [3, 10, 17].map((x) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="4" height="4" rx="1" className="is-solid" />
      )),
    )}
  </Icon>
);
export const ListIcon = () => (
  <Icon>
    <path d="M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11" />
  </Icon>
);
export const MindmapIcon = () => (
  <Icon>
    <circle cx="5" cy="12" r="2" />
    <path d="M7 12h11M8 12c4 0 3-7 7-7h3M8 12c4 0 3 7 7 7h3" />
  </Icon>
);

/**
 * The paper mascot, redrawn from docs/assets/blueprint-mascot.png without its
 * white background so it also sits well on the dark canvas.
 */
export function Mascot() {
  return (
    <svg className="mascot" width="48" height="56" viewBox="0 0 120 138" aria-hidden="true">
      <rect x="34" y="12" width="64" height="96" rx="11" fill="#DADFE7" />
      <g fill="#F4F5F8" stroke="#C9CED8" strokeWidth="1.5">
        <ellipse cx="22" cy="88" rx="8" ry="13" />
        <ellipse cx="98" cy="88" rx="8" ry="13" />
        <rect x="38" y="106" width="18" height="24" rx="8" />
        <rect x="64" y="106" width="18" height="24" rx="8" />
      </g>
      <path d="M90 6l12 9-9 5 2 9-12-9z" fill="#2B59FF" />
      <path
        d="M34 18h44l16 16v70a10 10 0 0 1-10 10H34a10 10 0 0 1-10-10V28a10 10 0 0 1 10-10z"
        fill="#FFFFFF"
        stroke="#C9CED8"
        strokeWidth="1.5"
      />
      <path
        d="M78 18v10a6 6 0 0 0 6 6h10z"
        fill="#E6E9EF"
        stroke="#C9CED8"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <ellipse cx="50" cy="66" rx="3" ry="4" fill="#14161A" />
      <ellipse cx="68" cy="66" rx="3" ry="4" fill="#14161A" />
    </svg>
  );
}
