interface Draft {
  text: string;
  /** Saving this text was tried, so leaving again needs no other try. */
  tried: boolean;
}

/**
 * Memos that were typed and not saved yet, by goal. A text stays here until
 * it is saved, also when its sheet is gone, so no way of closing loses it.
 */
export function createMemoDrafts() {
  const drafts = new Map<string, Draft>();
  return {
    /** What the field shows when it opens. */
    open(goalId: string, saved: string | null): string {
      const draft = drafts.get(goalId);
      if (draft) draft.tried = false;
      return draft?.text ?? saved ?? '';
    },
    type(goalId: string, text: string, saved: string | null): void {
      if (text === (saved ?? '')) drafts.delete(goalId);
      else drafts.set(goalId, { text, tried: false });
    },
    /**
     * The text to save before leaving. Null when there is none, and when it
     * was tried already: nobody is kept in a sheet that cannot save.
     */
    leave(goalId: string): string | null {
      const draft = drafts.get(goalId);
      if (!draft || draft.tried) return null;
      draft.tried = true;
      return draft.text;
    },
    /** `text` is on the server; anything typed since stays a draft. */
    saved(goalId: string, text: string): void {
      if (drafts.get(goalId)?.text === text) drafts.delete(goalId);
    },
  };
}

export const memoDrafts = createMemoDrafts();
