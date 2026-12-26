import { START_COPY, bottomSpace, radius, spacing, spacingFine } from '@blueprint/client';
import { useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '../account';
import { IconButton, SmallAction } from './controls';
import { ColorDot, Heading } from './text';

interface SheetProps {
  open: boolean;
  onClose(): void;
  /** Only "완료"; left out: the same as closing in any other way. */
  onDone?: () => void;
  title: string;
  /** The colour of what the sheet is about. */
  color?: string | null;
  /** A sheet to change something: "완료" instead of the cross. */
  done?: boolean;
  /** What was pressed to open it: a screen reader goes back there. */
  returnTo?: RefObject<ComponentRef<typeof View> | null>;
  children: ReactNode;
}

const readFrom = (target: ComponentRef<typeof View> | null | undefined) => {
  if (target && Platform.OS !== 'web') AccessibilityInfo.sendAccessibilityEvent(target, 'focus');
};

/**
 * A sheet from below, in the middle on a tablet. It is a window of its own, so
 * nothing behind it can be pressed or read. The close button, "완료", the dimmed
 * background and Android's back all call `onClose`; the owner may keep it open
 * to show an error.
 *
 * For a sheet opened from a sheet, keep one <Sheet> and change what is in it.
 */
export function Sheet({ open, onClose, ...rest }: SheetProps) {
  const { returnTo } = rest;
  const outside = useSafeAreaInsets().bottom;
  const was = useRef(false);
  useEffect(() => {
    if (was.current && !open) readFrom(returnTo?.current);
    was.current = open;
  }, [open, returnTo]);
  return (
    <Modal
      visible={open}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      {/* A window has its own edges. */}
      <SafeAreaProvider>
        <Inside {...rest} onClose={onClose} outside={outside} />
      </SafeAreaProvider>
    </Modal>
  );
}

function Inside({
  onClose,
  onDone,
  title,
  color,
  done,
  children,
  outside,
}: Omit<SheetProps, 'open'> & { outside: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  // Some phones tell a window of its own nothing about their navigation bar.
  const below = Math.max(insets.bottom, outside);
  const { width } = useWindowDimensions();
  const wide = width >= 640;
  const heading = useRef<ComponentRef<typeof View>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    readFrom(heading.current);
  }, [title]);

  return (
    <KeyboardAvoidingView behavior="padding" style={styles.fill}>
      <View
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        style={[
          styles.fill,
          wide ? styles.middle : styles.end,
          { paddingTop: Math.max(68, insets.top + spacing.lg), paddingBottom: wide ? 68 : 0 },
        ]}
      >
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          tabIndex={-1}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay }]}
        />
        <View style={[styles.sheet, wide ? styles.round : null, { backgroundColor: c.surface }]}>
          <View style={styles.top}>
            <View ref={heading} accessible accessibilityRole="header" style={styles.title}>
              <ColorDot color={color} />
              <View style={styles.titleText}>
                <Heading>{title}</Heading>
              </View>
            </View>
            <View style={styles.close}>
              {done ? (
                <SmallAction tone="accent" onPress={onDone ?? onClose}>
                  {START_COPY.common.done}
                </SmallAction>
              ) : (
                <IconButton icon="close" name={START_COPY.common.close} onPress={onClose} />
              )}
            </View>
          </View>
          <ScrollView
            ref={scroll}
            style={styles.scroll}
            contentContainerStyle={{
              paddingHorizontal: spacing.lg,
              paddingBottom: bottomSpace(wide ? 0 : below, spacing.xl),
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  end: { justifyContent: 'flex-end', alignItems: 'center' },
  middle: { justifyContent: 'center', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '100%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  round: { borderRadius: radius.lg },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacingFine.snug,
    minHeight: 68,
    marginBottom: spacing.sm,
    paddingTop: spacingFine.roomy,
    paddingHorizontal: spacing.lg,
  },
  title: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titleText: { flexShrink: 1, minWidth: 0 },
  close: { marginRight: -spacingFine.snug },
  scroll: { flexGrow: 0, flexShrink: 1 },
});
