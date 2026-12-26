import {
  START_ICONS,
  type StartIcon,
  type StartIconName,
  type ThemeColors,
} from '@blueprint/client';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useColors } from '../account';
import { useGrown } from './text';

/** A drawing beside words or inside a named button: it is never read out. */
export function Icon({
  name,
  color,
  style,
}: {
  name: StartIconName;
  /** For drawings that take the colour of the text beside them. */
  color?: keyof ThemeColors;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const { size, line, path, circle, rects, color: own }: StartIcon = START_ICONS[name];
  const ink = c[color ?? own ?? 'textSmall'];
  const side = useGrown()(size);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[{ width: side, height: side, flexShrink: 0 }, style]}
    >
      <Svg
        width={side}
        height={side}
        viewBox={`0 0 ${size} ${size}`}
        fill={line ? 'none' : ink}
        stroke={line ? ink : 'none'}
        strokeWidth={line}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {circle ? <Circle cx={circle[0]} cy={circle[1]} r={circle[2]} /> : null}
        {rects?.map(([x, y, width, height, r]) => (
          <Rect key={`${x} ${y}`} x={x} y={y} width={width} height={height} rx={r} />
        ))}
        {path ? <Path d={path} /> : null}
      </Svg>
    </View>
  );
}
