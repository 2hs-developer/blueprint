import {
  COPY,
  NEW_PLAN_CHIPS,
  NEW_PLAN_MAX_LENGTH,
  createNewPlanFlow,
  createPlanInFormat,
  defaultPlanYear,
  deviceClock,
  draftPlan,
  newPlanBlocker,
  repeatsOfPlan,
  spacing,
  type NewPlanFlow,
} from '@blueprint/client';
import type { PlanFormat } from '@blueprint/shared-types';
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type ComponentRef,
} from 'react';
import { StyleSheet, View, type ScrollView } from 'react-native';
import type { PlanApis } from './boards';
import { NineSquares } from './board-parts';
import { CloseIcon } from './icons';
import { isOnline } from './lib/network';
import { useBack } from './lib/use-back';
import { FormatPicker } from './plan-formats';
import { AreaSheet, LivePreview, PlanPreview, type ReadOnlyArea } from './plan-preview';
import { BackButton, ConfirmDialog, Screen, useToast } from './screen';
import {
  AppButton,
  Chip,
  ErrorBanner,
  FieldError,
  IconButton,
  Input,
  Lead,
  Message,
  Skeleton,
  layout,
} from './ui';

/**
 * S-02: write a line or two, look at the draft, start. Used by `/new` and by
 * the home while there is no board. The board is created only at the very
 * end, once (see `createNewPlanFlow`).
 */
export function NewPlan({
  apis,
  nav,
  sheet,
  onLeave,
  onCreated,
}: {
  apis: PlanApis;
  /** Top bar of the input, instead of the way back. */
  nav?: ReactNode;
  /** A sheet that `nav` opens. */
  sheet?: ReactNode;
  /** Back from the input; without it the input is where the app begins. */
  onLeave?: () => void;
  onCreated(boardId: string, drafted: boolean): void;
}) {
  const { toast, show } = useToast();
  const [text, setText] = useState('');
  const [asked, setAsked] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [area, setArea] = useState<ReadOnlyArea | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [flow] = useState<NewPlanFlow>(() =>
    createNewPlanFlow({
      draft: (input, year) => draftPlan(apis.client, input, year),
      create: createPlanInFormat(apis.boards, apis.formats),
    }),
  );
  const state = useSyncExternalStore(flow.subscribe, flow.getState, flow.getState);
  // Leaving the screen drops a draft that is still on its way.
  useEffect(() => () => flow.backToInput(), [flow]);

  const blocker = newPlanBlocker(text);

  const created = useRef(onCreated);
  useEffect(() => {
    created.current = onCreated;
  });
  useEffect(() => {
    if (state.step === 'created') created.current(state.boardId, state.drafted);
  }, [state]);

  /** Shown above the button: a toast would lie on the button to press again. */
  const createError = 'createError' in state ? state.createError : null;
  /** The board is made: only saving the text again is offered, never another plan. */
  const textNotSaved = 'textNotSaved' in state && state.textNotSaved === true;
  const held = state.step === 'created' || ('creating' in state && state.creating) || textNotSaved;

  // A way out that would lose the text, or skip a step, asks or goes one step.
  const guarded = onLeave !== undefined && text.trim() !== '';
  useBack(state.step !== 'input' || guarded, () => {
    if (state.step === 'input') setLeaving(true);
    else if (!held) flow.backToInput();
  });

  function start() {
    if (blocker) {
      setAsked(true);
      return;
    }
    if (!isOnline()) {
      show(COPY.newPlan.offline);
      return;
    }
    flow.start(text, defaultPlanYear(new Date()));
  }

  if (state.step === 'waiting' || state.step === 'created') {
    const slow = state.step === 'waiting' && state.slow;
    const creating = state.step === 'created' || state.creating;
    return (
      <Screen
        key="waiting"
        swipeBack={false}
        nav={
          creating ? (
            <View />
          ) : (
            <IconButton label={COPY.newPlan.cancel} onPress={flow.backToInput}>
              <CloseIcon />
            </IconButton>
          )
        }
        footer={
          slow ? (
            <AppButton
              label={COPY.newPlan.skipWaiting}
              variant="secondary"
              busy={creating}
              onPress={flow.startBlank}
            />
          ) : undefined
        }
        overlay={toast}
      >
        <Message
          title={COPY.newPlan.waiting}
          help={slow ? COPY.newPlan.waitingSlow : COPY.newPlan.waitingHelp}
        >
          <View style={styles.miniBoard}>
            <NineSquares square={(index) => <Skeleton height={32} delay={(index % 3) * 200} />} />
          </View>
        </Message>
      </Screen>
    );
  }

  const back = <BackButton disabled={held} onPress={flow.backToInput} />;

  if (state.step === 'failed') {
    const limited = state.reason === 'rate_limited';
    return (
      <Screen
        key="failed"
        swipeBack={false}
        nav={back}
        footer={
          <>
            {createError && !textNotSaved ? <ErrorBanner message={createError} /> : null}
            {limited || textNotSaved ? null : (
              <AppButton label={COPY.newPlan.again} disabled={state.creating} onPress={start} />
            )}
            <AppButton
              variant={limited || textNotSaved ? 'primary' : 'ghost'}
              busy={state.creating}
              onPress={flow.startBlank}
              label={
                textNotSaved
                  ? COPY.common.retry
                  : limited
                    ? COPY.newPlan.fillMyselfOnly
                    : COPY.newPlan.fillMyself
              }
            />
          </>
        }
        overlay={toast}
      >
        {textNotSaved && createError ? (
          <Message title={createError} />
        ) : (
          <Message
            title={limited ? COPY.newPlan.limited : COPY.newPlan.failed}
            help={limited ? COPY.newPlan.limitedHelp : COPY.newPlan.failedHelp}
          />
        )}
      </Screen>
    );
  }

  if (state.step === 'preview') {
    const choose = (format: PlanFormat) => {
      flow.chooseFormat(format);
      scroll.current?.scrollTo({ y: 0, animated: false });
    };
    const repeats = repeatsOfPlan(state.plan, deviceClock().today).length > 0;
    return (
      <Screen
        key="preview"
        swipeBack={false}
        scrollRef={scroll}
        nav={back}
        footer={
          <>
            {createError ? <ErrorBanner message={createError} /> : null}
            <FormatPicker value={state.format} disabled={state.creating} onChoose={choose} />
            <AppButton label={COPY.newPlan.accept} busy={state.creating} onPress={flow.accept} />
          </>
        }
        overlay={
          <>
            <AreaSheet area={area} onClose={() => setArea(null)} />
            {toast}
          </>
        }
      >
        <Lead
          title={state.plan.core_goal}
          help={repeats ? COPY.newPlan.repeatHelp : COPY.newPlan.formatHelp}
        />
        <PlanPreview draft={state.plan} format={state.format} onChoose={choose} onArea={setArea} />
      </Screen>
    );
  }

  const problem = asked ? blocker : null;
  return (
    <Screen
      key="input"
      swipeBack={!guarded}
      nav={nav ?? <BackButton onPress={() => (guarded ? setLeaving(true) : onLeave?.())} />}
      footer={
        // Stays pressable so that a press can say what is missing.
        <AppButton label={COPY.newPlan.submit} dimmed={blocker !== null} onPress={start} />
      }
      overlay={
        <>
          {sheet}
          <ConfirmDialog
            open={leaving}
            title={COPY.newPlan.leaveTitle}
            message={COPY.newPlan.leaveHelp}
            confirmLabel={COPY.newPlan.leave}
            cancelLabel={COPY.newPlan.stay}
            keep
            onConfirm={() => onLeave?.()}
            onClose={() => setLeaving(false)}
          />
          {toast}
        </>
      }
    >
      <Lead title={COPY.newPlan.title} help={COPY.newPlan.help} />
      <View style={[layout.gapSm, { marginTop: spacing.sm }]}>
        <Input
          multiline
          accessibilityLabel={COPY.newPlan.label}
          placeholder={COPY.newPlan.placeholder}
          value={text}
          maxLength={NEW_PLAN_MAX_LENGTH}
          invalid={problem !== null}
          onChangeText={setText}
          style={{ minHeight: 80 }}
        />
        {problem ? <FieldError>{problem}</FieldError> : null}
      </View>
      <View style={[layout.wrap, { marginTop: spacing.md }]}>
        {NEW_PLAN_CHIPS.map((chip) => (
          <Chip key={chip.label} label={chip.label} onPress={() => setText(chip.text)} />
        ))}
      </View>
      <LivePreview text={text} />
    </Screen>
  );
}

const styles = StyleSheet.create({ miniBoard: { width: 112, marginBottom: spacing.md } });
