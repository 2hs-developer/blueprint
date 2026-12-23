import {
  NEW_PLAN_EXAMPLES,
  NEW_PLAN_MAX_LENGTH,
  VIEW_LABELS,
  defaultPlanYear,
  newPlanBlocker,
  startPlan,
  radius,
  toAppError,
} from '@blueprint/client';
import { Stack, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, StyleSheet, TextInput, View } from 'react-native';
import { useAccount } from '../src/account';
import { Collapsible, FormatSheet, MiniMandalart, Pill } from '../src/board-ui';
import { registry, useBoardsApi } from '../src/boards';
import { getSupabase } from '../src/lib/supabase';
import { useRequireUser } from '../src/guard';
import { nextExampleIndex, yearChoices } from '../src/lib/board-logic';
import {
  AppButton,
  Card,
  ConfirmSheet,
  ErrorBanner,
  Header,
  LinkText,
  LoadingScreen,
  Screen,
  T,
  layout,
} from '../src/ui';

/** S-02: one question, then one recommended format, then the board. */
export default function NewPlanScreen() {
  const ready = useRequireUser();
  const router = useRouter();
  const api = useBoardsApi();
  const { colors } = useAccount();

  const years = useMemo(() => yearChoices(new Date()), []);
  const [step, setStep] = useState<1 | 2>(1);
  const [text, setText] = useState('');
  const [year, setYear] = useState(() => defaultPlanYear(new Date()));
  const [example, setExample] = useState<number | null>(null);
  const [formats, setFormats] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const blocker = newPlanBlocker(text);
  const dirty = text.trim().length > 0;

  function leave() {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  function back() {
    if (step === 2) {
      setError(null);
      setStep(1);
    } else if (dirty) {
      setLeaving(true);
    } else {
      leave();
    }
  }

  // The Android back button follows the same rules as the header's.
  useEffect(() => {
    if (step === 1 && !dirty) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (step === 2) {
        setError(null);
        setStep(1);
      } else {
        setLeaving(true);
      }
      return true;
    });
    return () => subscription.remove();
  }, [step, dirty]);

  if (!ready) return <LoadingScreen />;

  function showExample() {
    const index = nextExampleIndex(example, NEW_PLAN_EXAMPLES.length);
    setExample(index);
    setText(NEW_PLAN_EXAMPLES[index] ?? '');
  }

  async function create() {
    if (!api || blocker) return;
    setBusy(true);
    setError(null);
    try {
      const client = getSupabase();
      if (!client) return;
      // The AI drafts the sub goals; if it cannot, the board starts empty.
      const plan = await startPlan(client, api, text, year);
      router.replace(`/b/${plan.boardId}${plan.drafted ? '' : `?notice=${plan.reason}`}`);
    } catch (cause) {
      setError(toAppError(cause).message);
      setBusy(false);
    }
  }

  return (
    <>
      {/* With text entered, leaving goes through the confirmation. */}
      <Stack.Screen options={{ gestureEnabled: step === 1 && !dirty }} />
      <Screen>
        <Header title="" onBack={back} />

        {step === 1 ? (
          <>
            <View style={layout.gapSm}>
              <T size="title" accessibilityRole="header">
                어떤 계획을 만들고 싶으세요?
              </T>
              <T tone="muted">형식 신경 쓰지 말고 한두 줄만</T>
            </View>

            <View style={layout.gapSm}>
              <TextInput
                accessibilityLabel="만들고 싶은 계획"
                multiline
                autoFocus
                maxLength={NEW_PLAN_MAX_LENGTH}
                placeholder={`예: ${NEW_PLAN_EXAMPLES[0]}`}
                placeholderTextColor={colors.textMuted}
                value={text}
                onChangeText={setText}
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surface,
                    color: colors.text,
                    borderColor: colors.border,
                  },
                ]}
              />
              <View style={layout.spread}>
                <T size="caption" style={layout.grow} accessibilityLiveRegion="polite">
                  {blocker ?? ' '}
                </T>
                <T size="caption">
                  {text.length}/{NEW_PLAN_MAX_LENGTH}자
                </T>
              </View>
            </View>

            <AppButton
              label="다음"
              disabled={blocker !== null}
              accessibilityLabel={blocker ? `다음, ${blocker}` : '다음'}
              onPress={() => setStep(2)}
            />
            <View style={styles.start}>
              <LinkText
                label={example === null ? '예시 문장 보기' : '다른 예시 보기'}
                onPress={showExample}
              />
            </View>

            <Collapsible title={`세부 설정(선택) · ${year}년`}>
              <View style={layout.gapSm}>
                <T size="small" bold>
                  연도
                </T>
                <View accessibilityRole="radiogroup" accessibilityLabel="연도" style={layout.wrap}>
                  {years.map((item) => (
                    <Pill
                      key={item}
                      label={String(item)}
                      selected={year === item}
                      onPress={() => setYear(item)}
                    />
                  ))}
                </View>
              </View>
            </Collapsible>
          </>
        ) : (
          <>
            <View style={layout.gapSm}>
              <T size="title" accessibilityRole="header">
                이 포맷이 가장 잘 맞아요
              </T>
              <T tone="muted">나중에 언제든 다른 보기로 바꿀 수 있어요</T>
            </View>

            <Card>
              <View style={layout.row}>
                <MiniMandalart />
                <View style={layout.grow}>
                  <T bold>{VIEW_LABELS.mandalart.name} (9×9)</T>
                  <T size="small" tone="muted">
                    {VIEW_LABELS.mandalart.description}
                  </T>
                </View>
              </View>
            </Card>

            {error ? (
              <View style={layout.gapSm}>
                <ErrorBanner message="보드를 만들지 못했어요" onRetry={() => void create()} />
                <T size="small" tone="muted">
                  {error}
                </T>
              </View>
            ) : null}

            <View style={layout.bottom}>
              <AppButton label="이걸로 시작하기" busy={busy} onPress={() => void create()} />
              {busy ? (
                <T size="caption" center>
                  AI가 초안을 만드는 중이에요. 잠시만 기다려 주세요…
                </T>
              ) : null}
              <View style={layout.centerItems}>
                <LinkText label="다른 포맷 보기" onPress={() => setFormats(true)} />
              </View>
            </View>
          </>
        )}
      </Screen>

      <FormatSheet
        open={formats}
        onClose={() => setFormats(false)}
        title="다른 포맷 보기"
        note="지금은 만다라트로 시작해요. 다른 포맷은 준비되는 대로 열려요."
        catalog={registry.catalog()}
        current="mandalart"
        onSelect={() => setFormats(false)}
      />
      <ConfirmSheet
        open={leaving}
        title="나갈까요?"
        message="작성 중인 내용이 사라져요. 나갈까요?"
        confirmLabel="나가기"
        onConfirm={() => {
          setLeaving(false);
          leave();
        }}
        onClose={() => setLeaving(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 112,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: radius.md,
    fontSize: 16,
    lineHeight: 23,
    textAlignVertical: 'top',
  },
  start: { alignItems: 'flex-start' },
});
