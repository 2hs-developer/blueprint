import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AccountProvider, useAccount } from '../src/account';
import { FONT_FILES } from '../src/lib/fonts';
import { RemindersProvider } from '../src/reminders/provider';

/** A link into the app opens over the home, so "back" always has a place to go. */
export const unstable_settings = { anchor: 'index' };

function Screens() {
  const { colors, themeName } = useAccount();
  return (
    <>
      <StatusBar style={themeName === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}
      />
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
