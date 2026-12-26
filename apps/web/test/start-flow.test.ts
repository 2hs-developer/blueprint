import { describe, expect, it } from 'vitest';
import { START_FLOW } from '../lib/start-flow';

describe('the new first flow', () => {
  it('is off unless it was turned on at build time', () => {
    expect(START_FLOW).toBe(false);
  });
});
