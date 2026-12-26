import {
  BoardViewSchema,
  PlanFormatSchema,
  type BoardView,
  type PlanFormat,
} from '@blueprint/shared-types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError, toAppError } from '../account/errors.js';
import { changeIdArg, type ChangeOptions } from '../change-id.js';
import type { NewBoardInput } from './api.js';

const UNSUPPORTED = '아직 쓸 수 없는 계획표예요. 다른 계획표를 골라 주세요.';
const TOO_MANY_VIEWS = '이 보드에는 계획표를 더 추가할 수 없어요. 쓰던 계획표로 계속 볼 수 있어요.';

function toFormatError(error: { message?: string }): AppError {
  const message = error.message ?? '';
  if (message.includes('unsupported_view')) return new AppError('invalid_input', UNSUPPORTED);
  if (message.includes('too_many_views')) return new AppError('limit_reached', TOO_MANY_VIEWS);
  return toAppError(error);
}

/**
 * Which format a board opens in (D-48), shared by web and mobile. Only
 * `board_views` changes; goals, cells and history stay as they are.
 */
export function createPlanFormatsApi(client: SupabaseClient) {
  async function rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
    const { data, error } = await client.rpc(fn, args);
    if (error) throw toFormatError(error);
    return data;
  }

  function supported(format: PlanFormat): PlanFormat {
    if (!PlanFormatSchema.safeParse(format).success) {
      throw new AppError('invalid_input', UNSUPPORTED);
    }
    return format;
  }

  return {
    /** Creates a board that opens in `format`. Returns the new board id. */
    async createBoard(
      input: NewBoardInput,
      format: PlanFormat = 'mandalart',
      options: ChangeOptions = {},
    ): Promise<string> {
      return (await rpc('create_board', {
        p_title: input.title,
        p_year: input.year,
        p_core_goal: input.core_goal,
        p_sub_goals: input.sub_goals ?? [],
        // The server's own default is left out, so this works before it knows formats.
        ...(supported(format) === 'mandalart' ? {} : { p_view_type: format }),
        ...changeIdArg(options),
      })) as string;
    },

    /** Saves `format` as the board's default. Returns the view that is now the default. */
    async switchFormat(boardId: string, format: PlanFormat): Promise<BoardView> {
      return BoardViewSchema.parse(
        await rpc('set_default_view', { p_board_id: boardId, p_view_type: supported(format) }),
      );
    },
  };
}

export type PlanFormatsApi = ReturnType<typeof createPlanFormatsApi>;
