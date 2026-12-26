import type { BoardsApi } from '@blueprint/client';

/** Clocks of a device and a server differ a little. */
const CLOCKS_MS = 10 * 60 * 1000;

/**
 * Whether these lines became a plan already: one made after they were last
 * changed, with every one of them in it.
 */
export async function madeFromHand(
  boards: Pick<BoardsApi, 'listBoards' | 'getBoard'>,
  titles: readonly string[],
  savedAt: string,
): Promise<boolean> {
  const since = Date.parse(savedAt) - CLOCKS_MS;
  for (const { board } of await boards.listBoards()) {
    if (Date.parse(board.created_at) < since) continue;
    const goals = (await boards.getBoard(board.id))?.goals ?? [];
    if (titles.every((title) => goals.some((goal) => goal.title === title))) return true;
  }
  return false;
}
