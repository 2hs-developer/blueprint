import { START_COPY } from '@blueprint/client';
import { useFonts } from 'expo-font';
import { Stack, usePathname } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AccountProvider, useAccount } from '../src/account';
import { FONT_FILES } from '../src/lib/fonts';
import { RemindersProvider } from '../src/reminders/provider';
import { MainButton, Screen, TitleRow } from '../src/start';

/** A link into the app opens over the home, so "back" always has a place to go. */
export const unstable_settings = { anchor: 'index' };

function Screens() {
  const { colors, themeName, unreachable, retry } = useAccount();
  // The legal texts are in the app and need no login.
  const legal = usePathname().startsWith('/legal/');
  const blocked = unreachable && !legal;
  return (
    <>
      <StatusBar style={themeName === 'dark' ? 'light' : 'dark'} />
      <View
        style={styles.fill}
        accessibilityElementsHidden={blocked}
        importantForAccessibility={blocked ? 'no-hide-descendants' : 'auto'}
        aria-hidden={blocked}
      >
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}
        />
      </View>
      {/* Over the screens, so that the one a link asked for is still there after. */}
      {blocked ? (
        <View style={StyleSheet.absoluteFill}>
          <Screen buttons={<MainButton onPress={retry}>{START_COPY.common.retry}</MainButton>}>
            <TitleRow>{START_COPY.common.loadFailed}</TitleRow>
          </Screen>
        </View>
      ) : null}
    </>
  );
}

export default function RootLayout() {
  const [loaded, failed] = useFonts(FONT_FILES);
  // Without the font the phone's own is used: better than no app.
  if (!loaded && !failed) return null;
  return (
    <SafeAreaProvider>
      <AccountProvider>
        <RemindersProvider>
          <Screens />
        </RemindersProvider>
      </AccountProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
