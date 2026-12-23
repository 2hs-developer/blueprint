import { createDefaultViewRegistry, projectMandalart } from '@blueprint/core';
import { MANDALART_TOTAL_CELLS } from '@blueprint/shared-types';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, Text, useColorScheme, View } from 'react-native';

// Neutral canvas + Blueprint Cobalt (PRD 2.1). Follows the system theme.
const palette = {
  light: {
    canvas: '#F6F7F9',
    surface: '#FFFFFF',
    text: '#14161A',
    muted: '#5B6270',
    cobalt: '#2B59FF',
    border: '#E3E6EB',
  },
  dark: {
    canvas: '#0F1115',
    surface: '#171A21',
    text: '#F2F4F8',
    muted: '#9AA3B2',
    cobalt: '#6E8FFF',
    border: '#262B36',
  },
} as const;

// Placeholder home. Issue #7 adds sign-in and settings; issue #4 adds the board UI.
export default function App() {
  const colors = palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const projection = projectMandalart([]);
  const views = createDefaultViewRegistry().implemented();

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <Text style={[styles.title, { color: colors.text }]}>Blueprint</Text>
      <Text style={{ color: colors.muted }}>생각을 구조로, 목표를 실행으로</Text>
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Text style={{ color: colors.text }}>
          만다라트 보드는 {MANDALART_TOTAL_CELLS}칸으로 구성되고, 지금은 {projection.filled_cells}
          칸이 채워져 있어요.
        </Text>
        <View
          style={[styles.bar, { backgroundColor: colors.border }]}
          accessibilityRole="progressbar"
          accessibilityLabel="전체 달성률"
          accessibilityValue={{ min: 0, max: 100, now: projection.achievement_pct }}
        >
          <View
            style={{
              width: `${projection.achievement_pct}%`,
              height: '100%',
              backgroundColor: colors.cobalt,
            }}
          />
        </View>
        <Text style={{ color: colors.muted }}>
          전체 달성률 {projection.achievement_pct}% · 사용할 수 있는 보기: {views.join(', ')}
        </Text>
      </View>
      <StatusBar style="auto" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', padding: 20, gap: 8 },
  title: { fontSize: 28, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 14, padding: 20, gap: 12, marginTop: 12 },
  bar: { height: 8, borderRadius: 999, overflow: 'hidden' },
});
