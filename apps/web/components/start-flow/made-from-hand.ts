import type { BoardsApi } from '@blueprint/client';

const sorted = (titles: readonly string[]) => JSON.stringify([...titles].sort());

/**
 * Whether these lines became a plan already: one that was not there before
 * they were first sent, with exactly these items. Anything less is not
 * certain, and the lines must stay.
 */
export async function madeFromHand(
  boards: Pick<BoardsApi, 'listBoards' | 'getBoard'>,
  titles: readonly string[],
  before: readonly string[],
): Promise<boolean> {
  for (const { board } of await boards.listBoards()) {
    if (before.includes(board.id)) continue;
    const goals = (await boards.getBoard(board.id))?.goals ?? [];
    const items = goals.filter(({ level }) => level === 'action').map(({ title }) => title);
    if (sorted(items) === sorted(titles)) return true;
  }
  return false;
}
