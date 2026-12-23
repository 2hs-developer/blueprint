import { MANDALART_SLOT_POSITIONS, MANDALART_TOTAL_CELLS } from '@blueprint/shared-types';
import { describe, expect, it } from 'vitest';
import {
  actionCoordinate,
  blockCoordinates,
  coreCoordinate,
  describeSquare,
  fromGridIndex,
  subCoordinate,
  subMirrorCoordinate,
  toBlockPosition,
  toGridCoordinate,
  toGridIndex,
} from '../src/index.js';

const allSquares = Array.from({ length: 81 }, (_, index) => fromGridIndex(index));

describe('9x9 <-> 3x3 mapping', () => {
  it('round-trips every square through block position and grid index', () => {
    for (const square of allSquares) {
      expect(toGridCoordinate(toBlockPosition(square))).toEqual(square);
      expect(fromGridIndex(toGridIndex(square))).toEqual(square);
    }
  });

  it('maps corners and the center', () => {
    expect(toBlockPosition({ row: 0, col: 0 })).toEqual({ block: 0, inner: 0 });
    expect(toBlockPosition({ row: 8, col: 8 })).toEqual({ block: 8, inner: 8 });
    expect(toBlockPosition({ row: 4, col: 4 })).toEqual({ block: 4, inner: 4 });
    expect(toBlockPosition({ row: 2, col: 3 })).toEqual({ block: 1, inner: 6 });
    expect(toGridCoordinate({ block: 6, inner: 2 })).toEqual({ row: 6, col: 2 });
  });

  it('rejects out-of-range and non-integer indexes', () => {
    expect(() => toBlockPosition({ row: 9, col: 0 })).toThrow(RangeError);
    expect(() => toBlockPosition({ row: -1, col: 0 })).toThrow(RangeError);
    expect(() => toBlockPosition({ row: 1.5, col: 0 })).toThrow(RangeError);
    expect(() => toGridCoordinate({ block: 9, inner: 0 })).toThrow(RangeError);
    expect(() => fromGridIndex(81)).toThrow(RangeError);
    expect(() => subCoordinate(4)).toThrow(RangeError);
    expect(() => actionCoordinate(4, 0)).toThrow(RangeError);
    expect(() => actionCoordinate(0, 4)).toThrow(RangeError);
  });
});

describe('square roles', () => {
  it('has 1 core, 8 sub, 8 sub mirrors and 64 actions (73 unique goals)', () => {
    const counts = { core: 0, sub: 0, sub_mirror: 0, action: 0 };
    for (const square of allSquares) counts[describeSquare(square).kind] += 1;
    expect(counts).toEqual({ core: 1, sub: 8, sub_mirror: 8, action: 64 });
    expect(counts.core + counts.sub + counts.action).toBe(MANDALART_TOTAL_CELLS);
  });

  it('puts the core goal at the center of the grid', () => {
    expect(coreCoordinate()).toEqual({ row: 4, col: 4 });
    expect(describeSquare({ row: 4, col: 4 })).toEqual({ kind: 'core' });
  });

  it('places each sub goal in the center block and mirrors it in its own block', () => {
    for (const position of MANDALART_SLOT_POSITIONS) {
      expect(describeSquare(subCoordinate(position))).toEqual({
        kind: 'sub',
        subPosition: position,
      });
      expect(describeSquare(subMirrorCoordinate(position))).toEqual({
        kind: 'sub_mirror',
        subPosition: position,
      });
    }
    expect(subCoordinate(0)).toEqual({ row: 3, col: 3 });
    expect(subMirrorCoordinate(0)).toEqual({ row: 1, col: 1 });
    expect(subMirrorCoordinate(8)).toEqual({ row: 7, col: 7 });
  });

  it('places actions around their sub goal', () => {
    expect(actionCoordinate(0, 0)).toEqual({ row: 0, col: 0 });
    expect(actionCoordinate(8, 8)).toEqual({ row: 8, col: 8 });
    expect(describeSquare(actionCoordinate(2, 7))).toEqual({
      kind: 'action',
      subPosition: 2,
      actionPosition: 7,
    });
  });

  it('lists the nine squares of a block for the focus view', () => {
    const squares = blockCoordinates(8);
    expect(squares).toHaveLength(9);
    expect(squares[0]).toEqual({ row: 6, col: 6 });
    expect(squares[4]).toEqual(subMirrorCoordinate(8));
  });
});
