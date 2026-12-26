/** Above this, the screens change their layout for large text (docs/screens/common.md §7). */
export const LARGE_TEXT_FROM = 1.3;

/** A word longer than this has no room in one of the nine boxes at large text. */
const LONGEST_WORD = 4;

/** Whether nine boxes can hold these names. If not, show the list of items instead. */
export function fitsNineBoxes(names: readonly string[], largeText: boolean): boolean {
  return (
    !largeText ||
    names.every((name) => name.split(' ').every((word) => [...word].length <= LONGEST_WORD))
  );
}
