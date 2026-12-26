import { COPY, bottomSpace, edge, radius, spacing, type ToastAction } from '@blueprint/client';
import { useNavigation } from 'expo-router';
import {
  type ComponentRef,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewProps,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from './account';
import { CloseIcon, LeftIcon } from './icons';
import { useOnline } from './lib/network';
import { useBack } from './lib/use-back';
import {
  AppButton,
  Brand,
  ErrorBanner,
  IconButton,
  Late,
  Skeleton,
  T,
  layout,
  useReducedMotion,
} from './ui';

interface ScreenState {
  /** A sheet lies over the screen. */
  covered: boolean;
  /** Says that a sheet is open; returns how to take that back. */
  cover(): () => void;
  /** Height of the card or button that ends the screen, 0 without one. */
  footerHeight: number;
}

const ScreenContext = createContext<ScreenState | null>(null);

function useScreen(): ScreenState {
  const value = useContext(ScreenContext);
  if (!value) throw new Error('must be inside a Screen');
  return value;
}

function useScreenState(footerHeight: number): ScreenState {
  const [sheets, setSheets] = useState(0);
  const covered = sheets > 0;
  const cover = useCallback(() => {
    setSheets((count) => count + 1);
    return () => setSheets((count) => count - 1);
  }, []);
  return useMemo(() => ({ covered, cover, footerHeight }), [covered, cover, footerHeight]);
}

/**
 * Lets the sheets and the toast of this file lie over a screen made of the
 * parts in `src/start`. `footerHeight`: what ends that screen, its tabs.
 */
export function OverlayHost({
  footerHeight,
  overlay,
  children,
}: {
  footerHeight: number;
  overlay: ReactNode;
  children: ReactNode;
}) {
  const state = useScreenState(footerHeight);
  return (
    <ScreenContext value={state}>
      <View style={styles.flex}>
        <View
          style={styles.flex}
          accessibilityElementsHidden={state.covered}
          importantForAccessibility={state.covered ? 'no-hide-descendants' : 'auto'}
          aria-hidden={state.covered}
        >
          {children}
        </View>
        <KeyboardAvoidingView
          behavior="padding"
          pointerEvents="box-none"
          style={StyleSheet.absoluteFill}
        >
          <View pointerEvents="box-none" style={styles.flex}>
            {overlay}
          </View>
        </KeyboardAvoidingView>
      </View>
    </ScreenContext>
  );
}

const useBottomSpace = () => bottomSpace(useSafeAreaInsets().bottom, spacing.xxl);

/**
 * One screen: the top bar and the footer stay, what is between them scrolls,
 * and the on-screen keyboard pushes the footer up instead of covering it.
 * Sheets and the toast are given as `overlay`, so they lie over all of it but
 * stay above the keyboard too.
 */
export function Screen({
  nav,
  footer,
  overlay,
  swipeBack = true,
  gap = 0,
  scrollRef,
  onScroll,
  onContentSizeChange,
  children,
}: {
  nav?: ReactNode;
  footer?: ReactNode;
  overlay?: ReactNode;
  /** False while leaving by a swipe (iOS) would skip a step or lose text. */
  swipeBack?: boolean;
  /** Space between the parts; screens that place their own parts use 0. */
  gap?: number;
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  children: ReactNode;
} & Pick<ScrollViewProps, 'onScroll' | 'onContentSizeChange'>) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const spaceBelow = useBottomSpace();
  const navigation = useNavigation();
  const [measured, setMeasured] = useState(0);
  const state = useScreenState(footer ? measured : 0);
  const { covered } = state;

  const canSwipe = swipeBack && !covered;
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: canSwipe });
  }, [navigation, canSwipe]);

  return (
    <ScreenContext value={state}>
      <KeyboardAvoidingView behavior="padding" style={[styles.flex, { backgroundColor: c.canvas }]}>
        <View style={styles.flex}>
          <View
            style={[styles.flex, styles.column, { paddingTop: insets.top + edge.top }]}
            accessibilityElementsHidden={covered}
            importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
            aria-hidden={covered}
          >
            {nav ? <View style={styles.nav}>{nav}</View> : null}
            <ScrollView
              ref={scrollRef}
              style={styles.flex}
              contentContainerStyle={[
                styles.content,
                { gap, paddingBottom: footer ? spacing.lg : spaceBelow },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={16}
              onScroll={onScroll}
              onContentSizeChange={onContentSizeChange}
            >
              {children}
            </ScrollView>
            {footer ? (
              <View
                style={[styles.footer, { paddingBottom: spaceBelow }]}
                onLayout={(event) => setMeasured(event.nativeEvent.layout.height)}
              >
                <Fade />
                {footer}
              </View>
            ) : null}
          </View>
          {overlay}
        </View>
      </KeyboardAvoidingView>
    </ScreenContext>
  );
}

/** What scrolls under the footer fades out instead of being cut off. */
function Fade() {
  const { canvas } = useColors();
  // Screens are stacked, and a browser looks an id up in the whole page.
  const id = `fade${useId().replace(/\W/g, '')}`;
  return (
    <View
      style={styles.fade}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      aria-hidden
    >
      <Svg width="100%" height={spacing.lg}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={canvas} stopOpacity="0" />
            <Stop offset="1" stopColor={canvas} stopOpacity="1" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={spacing.lg} fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function BackButton({ onPress, disabled }: { onPress(): void; disabled?: boolean }) {
  return (
    <IconButton label={COPY.common.back} disabled={disabled} onPress={onPress}>
      <LeftIcon />
    </IconButton>
  );
}

/** Top bar of a screen with a large sentence of its own: back and a quiet name. */
export function QuietNav({
  title,
  onBack,
  right,
}: {
  title?: string;
  onBack?: () => void;
  right?: ReactNode;
}) {
  return (
    <>
      {onBack ? <BackButton onPress={onBack} /> : null}
      <T tone="muted" style={[layout.grow, onBack ? { marginLeft: -spacing.md } : null]}>
        {title}
      </T>
      {right}
    </>
  );
}

// --- Sheets ------------------------------------------------------------------

/** Pulled down this far, a sheet closes. */
const PULL_PX = 64;

/**
 * Bottom sheet (or centred dialog) over the screen. A tap on the dimmed
 * background, a pull at the top and the Android back button close it; inside a
 * step the back button first goes one step back.
 */
export function Sheet({
  open,
  onClose,
  title,
  caption,
  onBack,
  dialog = false,
  children,
}: {
  open: boolean;
  onClose(): void;
  title: string;
  /** Small line in the top row; the title then gets a line of its own. */
  caption?: string | null;
  /** Shows a back arrow in the top row, for a step inside the sheet. */
  onBack?: () => void;
  dialog?: boolean;
  children: ReactNode;
}) {
  return open ? (
    <OpenSheet {...{ onClose, title, caption, onBack, dialog }}>{children}</OpenSheet>
  ) : null;
}

function OpenSheet({
  onClose,
  title,
  caption,
  onBack,
  dialog,
  children,
}: Omit<Parameters<typeof Sheet>[0], 'open'>) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const spaceBelow = useBottomSpace();
  const { cover } = useScreen();
  const still = useReducedMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const heading = useRef<ComponentRef<typeof View>>(null);
  const [shown] = useState(() => new Animated.Value(0));
  const [pull] = useState(() => new Animated.Value(0));
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => cover(), [cover]);
  useBack(true, onBack ?? onClose);

  useEffect(() => {
    Animated.timing(shown, {
      toValue: 1,
      duration: still ? 0 : 200,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [shown, still]);

  // A new step starts at its top, and a screen reader starts at its title.
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
    if (Platform.OS !== 'web' && heading.current) {
      AccessibilityInfo.sendAccessibilityEvent(heading.current, 'focus');
    }
  }, [title]);

  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, { dx, dy }) => dy > 8 && dy > Math.abs(dx),
      onPanResponderMove: (_, { dy }) => pull.setValue(Math.max(0, dy)),
      onPanResponderRelease: (_, { dy }) => {
        pull.setValue(0);
        if (dy > PULL_PX) close.current();
      },
      onPanResponderTerminate: () => pull.setValue(0),
    }),
  );

  const ownLine = dialog || caption !== undefined || onBack !== undefined;
  const headline = (
    <View
      ref={heading}
      accessible
      accessibilityRole="header"
      accessibilityLabel={title}
      style={ownLine ? null : layout.grow}
    >
      <T size="heading">{title}</T>
    </View>
  );
  const slide = shown.interpolate({ inputRange: [0, 1], outputRange: [dialog ? 16 : 320, 0] });

  return (
    <View
      accessibilityViewIsModal
      aria-modal
      role="dialog"
      aria-label={title}
      onAccessibilityEscape={onClose}
      style={[
        StyleSheet.absoluteFill,
        dialog ? styles.center : styles.end,
        { paddingTop: insets.top + spacing.sm },
      ]}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: c.overlay, opacity: shown }]}
      >
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          tabIndex={-1}
          onPress={onClose}
          style={styles.flex}
        />
      </Animated.View>
      <Animated.View
        style={[
          dialog ? styles.dialog : styles.sheet,
          {
            backgroundColor: c.surface,
            transform: [{ translateY: Animated.add(slide, pull) }],
            ...(dialog ? { opacity: shown } : {}),
          },
        ]}
      >
        {dialog ? null : (
          <View {...pan.panHandlers} style={styles.sheetTop}>
            <View style={[styles.grab, { backgroundColor: c.outline }]} />
            <View style={styles.sheetBar}>
              {onBack ? (
                <BackButton onPress={onBack} />
              ) : ownLine ? (
                <T size="caption" tone="muted" style={layout.grow}>
                  {caption}
                </T>
              ) : (
                headline
              )}
              <IconButton label={COPY.common.close} end onPress={onClose}>
                <CloseIcon />
              </IconButton>
            </View>
          </View>
        )}
        <ScrollView
          ref={scroll}
          style={styles.sheetScroll}
          contentContainerStyle={
            dialog ? styles.dialogContent : [styles.sheetContent, { paddingBottom: spaceBelow }]
          }
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {ownLine ? headline : null}
          {children}
        </ScrollView>
      </Animated.View>
    </View>
  );
}

/** The parts of a sheet under its title. `tight`: a list of lines. */
export function SheetContent({ tight, children }: { tight?: boolean; children: ReactNode }) {
  return <View style={tight ? styles.tight : styles.loose}>{children}</View>;
}

/** Two-step confirmation for destructive actions (sign out, delete). */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = COPY.common.cancel,
  danger = false,
  keep = false,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  /** Staying is the safe answer: it gets the main button, confirming the quiet one. */
  keep?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm(): void;
  onClose(): void;
}) {
  const confirm = (
    <AppButton
      label={confirmLabel}
      variant={keep ? 'ghost' : danger ? 'danger' : 'primary'}
      busy={busy}
      onPress={onConfirm}
    />
  );
  const stay = (
    <AppButton
      label={cancelLabel}
      variant={keep ? 'primary' : 'ghost'}
      disabled={busy}
      onPress={onClose}
    />
  );
  return (
    // Nothing closes the question while its answer is being carried out.
    <Sheet open={open} onClose={() => !busy && onClose()} title={title} dialog>
      <T tone="muted">{message}</T>
      {error ? <ErrorBanner message={error} /> : null}
      <View style={layout.gapSm}>
        {keep ? stay : confirm}
        {keep ? confirm : stay}
      </View>
    </Sheet>
  );
}

// --- Toast -------------------------------------------------------------------

/**
 * Above the card or button that ends the screen, so it never covers what
 * should be read or pressed next. Over an open sheet it stands at the top.
 */
function Toast({
  message,
  action,
  onDone,
}: {
  message: string;
  action?: ToastAction;
  onDone(): void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const spaceBelow = useBottomSpace();
  const { covered, footerHeight } = useScreen();
  const place = covered
    ? { top: insets.top + spacing.lg }
    : { bottom: footerHeight > 0 ? footerHeight + spacing.md : spaceBelow };
  return (
    <View style={[styles.toastArea, place]} pointerEvents="box-none">
      <View style={[styles.toast, { backgroundColor: c.text }]}>
        <T tone="canvas" accessibilityLiveRegion="polite" role="status" style={layout.grow}>
          {message}
        </T>
        {action ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              onDone();
              action.run();
            }}
            style={({ pressed }) => [styles.toastAction, pressed ? { opacity: 0.7 } : null]}
          >
            <T tone="canvas" underline>
              {action.label}
            </T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Short feedback: 5 seconds when it can be undone, otherwise 2. A new one
 * replaces the one before. One per screen, last in its `overlay`.
 */
export function useToast() {
  const [current, setCurrent] = useState<{ message: string; action?: ToastAction } | null>(null);
  useEffect(() => {
    if (!current) return;
    // Android reads the live region by itself.
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(current.message);
    const timer = setTimeout(() => setCurrent(null), current.action ? 5000 : 2000);
    return () => clearTimeout(timer);
  }, [current]);
  const show = useCallback(
    (message: string, action?: ToastAction) => setCurrent({ message, action }),
    [],
  );
  const toast = current ? <Toast {...current} onDone={() => setCurrent(null)} /> : null;
  return { toast, show, visible: current !== null };
}

// --- Whole screens -----------------------------------------------------------

const OFFLINE = '인터넷 연결이 필요해요.';

/** For screens with nothing to read again: it goes away with the connection. */
export function OfflineBanner() {
  return useOnline() ? null : <ErrorBanner message={OFFLINE} />;
}

/** The one notice about reading a screen's data: no connection, or a load that failed. */
export function LoadNotice({
  failed = false,
  onRetry,
}: {
  failed?: boolean;
  onRetry(): Promise<void>;
}) {
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  if (online && !failed) return null;
  return (
    <ErrorBanner
      message={online ? COPY.common.loadFailed : OFFLINE}
      busy={busy}
      onRetry={() => {
        setBusy(true);
        void onRetry().finally(() => setBusy(false));
      }}
    />
  );
}

export function LoadingScreen() {
  return (
    <Screen nav={<View />}>
      <Late style={layout.gapLg}>
        <Skeleton width={240} height={32} />
        <Skeleton height={24} />
        <Skeleton width={168} height={24} />
      </Late>
    </Screen>
  );
}

export function SetupNeeded() {
  return (
    <Screen nav={<Brand />}>
      <ErrorBanner message="서버 연결 설정이 없어요. 저장소 루트의 .env에 Supabase 주소와 공개 키를 넣고 다시 실행해 주세요." />
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  nav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.lg,
  },
  content: { flexGrow: 1, paddingHorizontal: spacing.lg },
  footer: { gap: spacing.md, paddingHorizontal: spacing.lg },
  fade: { position: 'absolute', left: 0, right: 0, top: -spacing.lg, height: spacing.lg },
  end: { justifyContent: 'flex-end', alignItems: 'center' },
  center: { justifyContent: 'center', alignItems: 'center', paddingHorizontal: spacing.lg },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '92%',
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    overflow: 'hidden',
  },
  dialog: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '92%',
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  sheetTop: { paddingTop: spacing.md, paddingHorizontal: spacing.lg },
  grab: { width: 40, height: 4, marginBottom: spacing.sm, borderRadius: 2, alignSelf: 'center' },
  sheetBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 48,
  },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetContent: { paddingHorizontal: spacing.lg },
  dialogContent: { padding: spacing.lg, gap: spacing.md },
  loose: { gap: spacing.lg, marginTop: spacing.lg },
  tight: { marginTop: spacing.sm },
  toastArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    width: '100%',
    maxWidth: 432,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    borderRadius: radius.md,
  },
  toastAction: { minHeight: 48, paddingHorizontal: spacing.md, justifyContent: 'center' },
});
