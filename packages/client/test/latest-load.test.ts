import { describe, expect, it, vi } from 'vitest';
import { createLatestLoad } from '../src/latest-load.js';

const flush = () => new Promise<void>((done) => setTimeout(done));

function setup() {
  const seen: string[] = [];
  const failed = vi.fn();
  const loader = createLatestLoad<string>({ loaded: (value) => seen.push(value), failed });
  const waiting: { name: string; ok(): Promise<void>; fail(): Promise<void> }[] = [];
  const board = (name: string) => () =>
    new Promise<string>((resolve, reject) => {
      waiting.push({
        name,
        ok: () => (resolve(name), flush()),
        fail: () => (reject(new Error('offline')), flush()),
      });
    });
  return { loader, seen, failed, waiting, board };
}

describe('loads of a screen', () => {
  it('reads the board on screen when a save made on another one ends', async () => {
    const { loader, seen, waiting, board } = setup();
    void loader.open(board('A'));
    await waiting[0]!.ok();
    const afterSave = loader.reload;
    void loader.open(board('B'));
    void afterSave();
    expect(waiting.map((item) => item.name)).toEqual(['A', 'B', 'B']);
    await waiting[2]!.ok();
    await waiting[1]!.ok();
    expect(seen).toEqual(['A', 'B']);
  });

  it('ignores a late load, and a late failure, of the board before', async () => {
    const { loader, seen, failed, waiting, board } = setup();
    void loader.open(board('A'));
    void loader.reload();
    void loader.open(board('B'));
    await waiting[2]!.ok();
    await waiting[0]!.ok();
    await waiting[1]!.fail();
    expect(seen).toEqual(['B']);
    expect(failed).not.toHaveBeenCalled();
  });

  it('ends an overtaken reload only when the newer one is on screen', async () => {
    const { loader, waiting, board } = setup();
    let done = false;
    void loader.open(board('A')).then(() => (done = true));
    void loader.reload();
    await waiting[0]!.ok();
    expect(done).toBe(false);
    await waiting[1]!.ok();
    expect(done).toBe(true);
  });

  it('ignores everything once the screen is gone', async () => {
    const { loader, seen, waiting, board } = setup();
    const first = loader.open(board('A'));
    loader.close();
    await waiting[0]!.ok();
    await first;
    await loader.reload();
    expect(seen).toEqual([]);
    expect(waiting).toHaveLength(1);
  });
});
