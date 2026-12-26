import {
  GoalNodeSchema,
  MakePlanInputSchema,
  MakePlanResultSchema,
  PlanStartEditSchema,
  PlanStartSchema,
  ProfileSchema,
  StartPlanInputSchema,
  StartPlanResultSchema,
  UpdateItemFieldsSchema,
  type GoalNode,
  type MakePlanInput,
  type MakePlanResult,
  type PlanStart,
  type PlanStartEdit,
  type Profile,
  type StartPlanInput,
  type StartPlanResult,
  type UpdateItemFields,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { toFunctionError } from '../account/api.js';
import { AppError, toAppError } from '../account/errors.js';

export const MAKE_PLAN_FUNCTION = 'make-plan';

/**
 * `startPlan` was refused: this account has not agreed to the current terms.
 * Ask with `agreeToTerms(TERMS_VERSION)`, then start again with the same change
 * id. Nothing was made and nothing is lost.
 */
export class NoConsentError extends AppError {
  constructor() {
    super('invalid_input', '약관에 동의하면 시작할 수 있어요.');
    this.name = 'NoConsentError';
  }
}

interface Checks<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

/**
 * Making and starting a plan (flow 1), shared by web and mobile. The order of
 * the calls is in docs/design/flows/1-start-build.md. Every method throws
 * `AppError`.
 */
export function createStartApi(client: SupabaseClient) {
  /** Checks what is sent, so a mistake never leaves the device. */
  function valid<T>(schema: Checks<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new AppError('invalid_input');
    return parsed.data;
  }

  async function rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await client.rpc(fn, args);
    if (error) {
      throw /^no_consent\b/.test(error.message) ? new NoConsentError() : toAppError(error);
    }
    return data;
  }

  return {
    /**
     * Records the agreement; the profile is made with its defaults. Only
     * `TERMS_VERSION` is taken: `invalid_input` means this app has an older text.
     */
    async agreeToTerms(version: string): Promise<Profile> {
      return ProfileSchema.parse(await rpc('agree_to_terms', { p_version: version }));
    },

    /** The plan that has not started, or null. */
    async getPlanStart(): Promise<PlanStart | null> {
      const { data, error } = await client.from('plan_starts').select('*').maybeSingle();
      if (error) throw toAppError(error);
      return data ? PlanStartSchema.parse(data) : null;
    },

    /**
     * Asks for a plan. Only says how it went; read the plan with
     * `getPlanStart`. When this throws `offline` the server may still be
     * making it: read again before asking again.
     */
    async makePlan(input: MakePlanInput): Promise<MakePlanResult['result']> {
      const body = valid(MakePlanInputSchema, input);
      let answer: { data: unknown; error: unknown };
      try {
        answer = await client.functions.invoke(MAKE_PLAN_FUNCTION, { body });
      } catch (cause) {
        throw toAppError(cause);
      }
      if (answer.error) throw toFunctionError(answer.error);
      const parsed = MakePlanResultSchema.safeParse(answer.data);
      if (!parsed.success) throw new AppError('unknown');
      return parsed.data.result;
    },

    /**
     * Saves changes made before starting and returns the row to use next.
     * `plan_changed`: it is not as `read` any more (another device, or a new
     * draft arrived), so nothing was written.
     */
    async savePlanStart(read: PlanStart, edit: PlanStartEdit): Promise<PlanStart> {
      const { data, error } = await client
        .from('plan_starts')
        .update(valid(PlanStartEditSchema, edit))
        .eq('change_id', read.change_id)
        .eq('updated_at', read.updated_at)
        .select('*')
        .maybeSingle();
      if (error) throw toAppError(error);
      if (!data) throw new AppError('plan_changed');
      return PlanStartSchema.parse(data);
    },

    /** Throws the plan away. Fine when it is already gone. */
    async discardPlanStart(read: Pick<PlanStart, 'change_id'>): Promise<void> {
      const { error } = await client.from('plan_starts').delete().eq('change_id', read.change_id);
      if (error) throw toAppError(error);
    },

    /**
     * Makes the board. Build `plan` with `startPlanInput`. `changeId` is the
     * one of the row in `plan_starts`, or the device's own for a plan written
     * by hand. Safe to send again: it never makes two boards. Throws
     * `NoConsentError` without an agreement to the current terms.
     */
    async startPlan(plan: StartPlanInput, changeId: string): Promise<StartPlanResult> {
      return StartPlanResultSchema.parse(
        await rpc('start_plan', {
          p_plan: valid(StartPlanInputSchema, plan),
          p_change_id: changeId,
        }),
      );
    },

    /**
     * Starts or stops an item, or sets its time of day. Starting and stopping
     * a repeating item needs `from`: `HomeModel.day`.
     */
    async updateItem(goalId: string, fields: UpdateItemFields): Promise<GoalNode> {
      return GoalNodeSchema.parse(
        await rpc('update_item', {
          p_goal_id: goalId,
          p_fields: valid(UpdateItemFieldsSchema, fields),
        }),
      );
    },
  };
}

export type StartApi = ReturnType<typeof createStartApi>;
