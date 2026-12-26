import { START_COPY, bottomSpace, edge, spacing, spacingFine } from '@blueprint/client';
import { useRef, useState, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../account';
import { IconButton } from './controls';
import { Icon } from './icon';
import { Text, useLargeText } from './text';

/**
 * One screen. What is between the top row and the buttons scrolls, and the
 * keyboard pushes the buttons up. A line stands over the buttons only while
 * something is still hidden below. Sheets may stand anywhere in `children`.
 */
export function Screen({
  top,
  children,
  second,
  buttons,
  endsWithText = false,
  tabs,
  white = false,
  scrollButtons = false,
}: {
  top?: ReactNode;
  children: ReactNode;
  /** Beside `children` on a wide web page; here below them. */
  second?: ReactNode;
  buttons?: ReactNode;
  /** The last button is a text button: less space below. */
  endsWithText?: boolean;
  tabs?: ReactNode;
  /** The surface colour instead of the canvas. */
  white?: boolean;
  /** With large text the buttons scroll away with the rest. */
  scrollButtons?: boolean;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const large = useLargeText();
  const [covers, setCovers] = useState(false);
  const sizes = useRef({ seen: 0, all: 0, from: 0 });
  const look = (change: Partial<typeof sizes.current>) => {
    Object.assign(sizes.current, change);
    const { seen, all, from } = sizes.current;
    setCovers(seen > 0 && from + seen < all - 1);
  };
  const back = white ? c.surface : c.canvas;
  const scrolls = large && scrollButtons;
  const area = buttons ? (
    <View
      style={[
        styles.buttons,
        {
          marginHorizontal: scrolls ? -spacing.lg : 0,
          paddingBottom: bottomSpace(insets.bottom, endsWithText ? spacingFine.snug : spacing.lg),
          backgroundColor: back,
        },
      ]}
    >
      {covers && !scrolls ? (
        <View style={[styles.line, { backgroundColor: c.border }]} pointerEvents="none" />
      ) : null}
      {buttons}
    </View>
  ) : null;
  return (
    <KeyboardAvoidingView behavior="padding" style={[styles.fill, { backgroundColor: back }]}>
      <View
        style={[
          styles.fill,
          styles.column,
          { paddingTop: insets.top + (top ? edge.top : edge.title) },
        ]}
      >
        {top}
        <ScrollView
          style={styles.fill}
          contentContainerStyle={[styles.content, scrolls ? { paddingBottom: 0 } : null]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={16}
          onLayout={(event: LayoutChangeEvent) => look({ seen: event.nativeEvent.layout.height })}
          onContentSizeChange={(_, all) => look({ all })}
          onScroll={(event) => look({ from: event.nativeEvent.contentOffset.y })}
        >
          {children}
          {second}
          {scrolls ? <View style={{ marginTop: spacing.lg }}>{area}</View> : null}
        </ScrollView>
        {scrolls ? null : area}
      </View>
      {tabs}
    </KeyboardAvoidingView>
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
    <View style={styles.top}>
      {onBack ? <IconButton icon="back" name={backName} onPress={onBack} /> : <View />}
      {right}
    </View>
  );
}

/** What stands in `Screen`'s `buttons`, with a sentence or an error 12 above. */
export function ButtonArea({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <>
      {note ? <View style={{ marginBottom: spacingFine.snug }}>{note}</View> : null}
      {children}
    </>
  );
}

/** Under the names of the tabs. The bar is part of the edge, so less than elsewhere. */
export const tabsBelow = (inset: number) => Math.max(spacingFine.roomy, inset + spacing.sm);

export type StartTab = 'today' | 'plan';

export function BottomTabs({
  active,
  onSelect,
}: {
  active: StartTab;
  onSelect(tab: StartTab): void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.tabs,
        {
          paddingBottom: tabsBelow(insets.bottom),
          borderColor: c.border,
          backgroundColor: c.surface,
        },
      ]}
    >
      {(['today', 'plan'] as const).map((tab) => (
        <Pressable
          key={tab}
          accessibilityRole="tab"
          accessibilityLabel={START_COPY[tab].tab}
          accessibilityState={{ selected: tab === active }}
          onPress={() => onSelect(tab)}
          style={styles.tab}
        >
          <Icon name={tab} color={tab === active ? 'accent' : 'textSmall'} />
          <Text small tone={tab === active ? 'accent' : 'small'}>
            {START_COPY[tab].tab}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
    paddingLeft: spacingFine.xs,
    paddingRight: spacingFine.snug,
  },
  buttons: { paddingTop: spacingFine.snug, paddingHorizontal: spacing.lg },
  line: { position: 'absolute', top: 0, left: 0, right: 0, height: 1 },
  tabs: { flexDirection: 'row', justifyContent: 'center', borderTopWidth: 1 },
  tab: {
    flex: 1,
    maxWidth: 240,
    minHeight: 63,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
});
