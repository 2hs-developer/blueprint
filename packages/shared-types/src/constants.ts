/**
 * Mandalart board shape (View #1).
 *
 * A board is a 9x9 grid made of nine 3x3 blocks. The center block holds the
 * core goal surrounded by eight sub goals; each outer block repeats one sub
 * goal at its center, surrounded by that sub goal's eight action goals.
 * Unique goals: 1 core + 8 sub + 64 action = 73.
 */
export const MANDALART_GRID_SIZE = 9;
export const MANDALART_BLOCK_SIZE = 3;
export const MANDALART_BLOCK_COUNT = 9;

/** Position (0..8, row-major) of the center square inside a 3x3 block. */
export const MANDALART_CENTER_POSITION = 4;

/** The eight non-center positions of a 3x3 block, in row-major order. */
export const MANDALART_SLOT_POSITIONS = [0, 1, 2, 3, 5, 6, 7, 8] as const;

export const MANDALART_CORE_COUNT = 1;
export const MANDALART_SUB_COUNT = 8;
export const MANDALART_ACTIONS_PER_SUB = 8;
export const MANDALART_ACTION_COUNT = MANDALART_SUB_COUNT * MANDALART_ACTIONS_PER_SUB;

/** 73 = core 1 + sub 8 + action 64. Basis for board achievement. */
export const MANDALART_TOTAL_CELLS =
  MANDALART_CORE_COUNT + MANDALART_SUB_COUNT + MANDALART_ACTION_COUNT;

/** Children slots under one parent goal; denominator for derived progress (PRD 4.4). */
export const GOAL_CHILD_SLOT_COUNT = 8;

export const PROGRESS_MIN = 0;
export const PROGRESS_MAX = 100;

/** Number of Phase 1 MCP tools; names are fixed by PRD 5.1. */
export const MCP_TOOL_NAMES = [
  'list_boards',
  'get_board',
  'create_board',
  'upsert_cell',
  'update_progress',
  'get_stale_or_focus_goals',
  'create_contextual_reminder',
] as const;
export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

/**
 * `goal_nodes.position_index` of the first area below the board, one without a
 * mandalart cell. `start_plan` writes it from the ninth area on.
 */
export const BELOW_BOARD_POSITION = 100;

/**
 * The version of the text agreed to in the new sign-up (`NEW_LEGAL` in
 * packages/client). Change the two together with `app.current_terms_version()`
 * in a new migration, and deploy `make-plan` with the screens: whoever agreed to
 * another version is asked again.
 */
export const TERMS_VERSION = '2026-12-26';

/**
 * Whether a recorded version is the current text. Exactly that one: people can
 * write the record themselves, and a made-up later version must not count as an
 * agreement to a text that does not exist yet.
 */
export const isCurrentTerms = (version: unknown): boolean => version === TERMS_VERSION;
