/**
 * "One screen, one question" progressive disclosure (screen-spec section 4):
 * only the current step is open, answered steps fold into summary chips, and
 * tapping a chip reopens that step and folds the later ones again.
 */
export interface StepFlow<K extends string> {
  readonly order: readonly K[];
  /** Index of the open step. Equals `order.length` when every step is answered. */
  readonly index: number;
  readonly answers: Readonly<Partial<Record<K, string>>>;
}

export function startFlow<K extends string>(order: readonly K[]): StepFlow<K> {
  return { order, index: 0, answers: {} as Partial<Record<K, string>> };
}

export function currentStep<K extends string>(flow: StepFlow<K>): K | null {
  return flow.order[flow.index] ?? null;
}

export function isComplete<K extends string>(flow: StepFlow<K>): boolean {
  return flow.index >= flow.order.length;
}

/** Answers the given step and opens the one after it. */
export function answerStep<K extends string>(
  flow: StepFlow<K>,
  step: K,
  value: string,
): StepFlow<K> {
  const at = flow.order.indexOf(step);
  if (at < 0) return flow;
  return { ...flow, answers: { ...flow.answers, [step]: value }, index: at + 1 };
}

/** Reopens an answered step. Answers are kept so the user sees the previous choice. */
export function reopenStep<K extends string>(flow: StepFlow<K>, step: K): StepFlow<K> {
  const at = flow.order.indexOf(step);
  if (at < 0 || at > flow.index) return flow;
  return { ...flow, index: at };
}

/** Steps shown as summary chips: answered and before the open step. */
export function foldedSteps<K extends string>(flow: StepFlow<K>): K[] {
  return flow.order.slice(0, flow.index).filter((step) => flow.answers[step] !== undefined);
}

/** "2/3" style progress: the open step counted from 1, capped at the total. */
export function progressOf<K extends string>(flow: StepFlow<K>) {
  const total = flow.order.length;
  const step = Math.min(flow.index + 1, total);
  return { step, total, label: `${step}/${total}`, ratio: step / total };
}
