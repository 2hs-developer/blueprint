import { describe, expect, it } from 'vitest';
import { repeatOffer } from '../lib/repeat-offer';

const goal = { level: 'action', title: '매일 걷기', repeats: false, progress_pct: 0 } as const;

describe('asking to repeat a goal after its title was saved', () => {
  it('asks when the title says how often', () => {
    expect(repeatOffer(goal)).toEqual({
      rule: { kind: 'daily' },
      message: '매일 반복으로 해 둘까요?',
    });
    expect(repeatOffer({ ...goal, before: '걷기' })).not.toBeNull();
  });

  it('does not ask for other titles, repeating goals, areas or an unchanged title', () => {
    expect(repeatOffer({ ...goal, title: '이력서 쓰기' })).toBeNull();
    expect(repeatOffer({ ...goal, repeats: true })).toBeNull();
    expect(repeatOffer({ ...goal, level: 'sub' })).toBeNull();
    expect(repeatOffer({ ...goal, before: '매일 걷기' })).toBeNull();
  });

  it('says which progress the checks would replace', () => {
    expect(repeatOffer({ ...goal, progress_pct: 45 })?.message).toContain('45%는 지워져요');
  });
});
