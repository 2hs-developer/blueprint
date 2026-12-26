import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { useColors } from './account';

export interface IconProps {
  small?: boolean;
  /** Default: the text colour. */
  color?: string;
}

function Icon({
  children,
  small,
  color,
  thick,
}: IconProps & { children: ReactNode; thick?: boolean }) {
  const c = useColors();
  const size = small ? 16 : 24;
  return (
    <View accessible={false} importantForAccessibility="no-hide-descendants" aria-hidden>
      <Svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        color={color ?? c.text}
        stroke="currentColor"
        strokeWidth={thick ? 3 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </Svg>
    </View>
  );
}

const shape = (d: string) =>
  function ShapeIcon(props: IconProps & { thick?: boolean }) {
    return (
      <Icon {...props}>
        <Path d={d} />
      </Icon>
    );
  };

export const LeftIcon = shape('M15 5l-7 7 7 7');
export const RightIcon = shape('M9 5l7 7-7 7');
export const DownIcon = shape('M6 9l6 6 6-6');
export const CheckIcon = shape('M5 12.5l4.5 4.5L19 7.5');
export const PlusIcon = shape('M12 5v14M5 12h14');
export const CloseIcon = shape('M6 6l12 12M18 6L6 18');
export const ListIcon = shape('M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11');

export const GearIcon = (props: IconProps) => (
  <Icon {...props}>
    <Circle cx="12" cy="12" r="3" />
    <Path d="M19.4 13.5a7.6 7.6 0 0 0 0-3l2-1.5-2-3.4-2.3 1a7.6 7.6 0 0 0-2.6-1.5L14 2.5h-4l-.5 2.6A7.6 7.6 0 0 0 6.9 6.6l-2.3-1-2 3.4 2 1.5a7.6 7.6 0 0 0 0 3l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 0 0 2.6 1.5l.5 2.6h4l.5-2.6a7.6 7.6 0 0 0 2.6-1.5l2.3 1 2-3.4z" />
  </Icon>
);

export const DotsIcon = (props: IconProps) => (
  <Icon {...props}>
    <Circle cx="5" cy="12" r="1" />
    <Circle cx="12" cy="12" r="1" />
    <Circle cx="19" cy="12" r="1" />
  </Icon>
);

/** The three formats of a plan: nine squares, lines, branches. */
export const NineIcon = (props: IconProps) => (
  <Icon {...props}>
    {[3, 10, 17].flatMap((y) =>
      [3, 10, 17].map((x) => (
        <Rect
          key={`${x}-${y}`}
          x={x}
          y={y}
          width="4"
          height="4"
          rx="1"
          fill="currentColor"
          stroke="none"
        />
      )),
    )}
  </Icon>
);

export const MindmapIcon = (props: IconProps) => (
  <Icon {...props}>
    <Circle cx="5" cy="12" r="2" />
    <Path d="M7 12h11M8 12c4 0 3-7 7-7h3M8 12c4 0 3 7 7 7h3" />
  </Icon>
);

/** The paper mascot, the same drawing as on the web. Its colours are its own. */
export function Mascot() {
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={{ marginBottom: 8 }}
    >
      <Svg width={48} height={56} viewBox="0 0 120 138">
        <Rect x="34" y="12" width="64" height="96" rx="11" fill="#DADFE7" />
        <G fill="#F4F5F8" stroke="#C9CED8" strokeWidth="1.5">
          <Ellipse cx="22" cy="88" rx="8" ry="13" />
          <Ellipse cx="98" cy="88" rx="8" ry="13" />
          <Rect x="38" y="106" width="18" height="24" rx="8" />
          <Rect x="64" y="106" width="18" height="24" rx="8" />
        </G>
        <Path d="M90 6l12 9-9 5 2 9-12-9z" fill="#2B59FF" />
        <Path
          d="M34 18h44l16 16v70a10 10 0 0 1-10 10H34a10 10 0 0 1-10-10V28a10 10 0 0 1 10-10z"
          fill="#FFFFFF"
          stroke="#C9CED8"
          strokeWidth="1.5"
        />
        <Path
          d="M78 18v10a6 6 0 0 0 6 6h10z"
          fill="#E6E9EF"
          stroke="#C9CED8"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <Ellipse cx="50" cy="66" rx="3" ry="4" fill="#14161A" />
        <Ellipse cx="68" cy="66" rx="3" ry="4" fill="#14161A" />
      </Svg>
    </View>
  );
}
