import {
  MANDALART_BLOCK_SIZE,
  MANDALART_CENTER_POSITION,
  MANDALART_GRID_SIZE,
  MANDALART_SLOT_POSITIONS,
} from '@blueprint/shared-types';

/** A square of the 9x9 grid. `row` and `col` are 0..8 from the top-left. */
export interface GridCoordinate {
  row: number;
  col: number;
}

/**
 * The same square addressed as a 3x3 block (0..8, row-major) and a position
 * inside that block (0..8, row-major).
 */
export interface BlockPosition {
  block: number;
  inner: number;
}

/** What a square of the 9x9 grid shows. */
export type SquareRole =
  | { kind: 'core' }
  /** Sub goal in the center block, at `subPosition`. */
  | { kind: 'sub'; subPosition: number }
  /** The same sub goal repeated at the center of its own outer block. */
  | { kind: 'sub_mirror'; subPosition: number }
  | { kind: 'action'; subPosition: number; actionPosition: number };

function assertIndex(value: number, name: string): void {
  if (!Number.isInteger(value) || value < 0 || value >= MANDALART_GRID_SIZE) {
    throw new RangeError(`${name} must be an integer in 0..${MANDALART_GRID_SIZE - 1}: ${value}`);
  }
}

/** True for the eight positions around the center of a 3x3 block. */
export function isSlotPosition(position: number): boolean {
  return (MANDALART_SLOT_POSITIONS as readonly number[]).includes(position);
}

function assertSlot(position: number, name: string): void {
  if (!isSlotPosition(position)) {
    throw new RangeError(
      `${name} must be one of ${MANDALART_SLOT_POSITIONS.join(', ')}: ${position}`,
    );
  }
}

export function toBlockPosition({ row, col }: GridCoordinate): BlockPosition {
  assertIndex(row, 'row');
  assertIndex(col, 'col');
  return {
    block:
      Math.floor(row / MANDALART_BLOCK_SIZE) * MANDALART_BLOCK_SIZE +
      Math.floor(col / MANDALART_BLOCK_SIZE),
    inner: (row % MANDALART_BLOCK_SIZE) * MANDALART_BLOCK_SIZE + (col % MANDALART_BLOCK_SIZE),
  };
}

export function toGridCoordinate({ block, inner }: BlockPosition): GridCoordinate {
  assertIndex(block, 'block');
  assertIndex(inner, 'inner');
  return {
    row:
      Math.floor(block / MANDALART_BLOCK_SIZE) * MANDALART_BLOCK_SIZE +
      Math.floor(inner / MANDALART_BLOCK_SIZE),
    col: (block % MANDALART_BLOCK_SIZE) * MANDALART_BLOCK_SIZE + (inner % MANDALART_BLOCK_SIZE),
  };
}

/** Row-major index 0..80 of a square. */
export function toGridIndex({ row, col }: GridCoordinate): number {
  assertIndex(row, 'row');
  assertIndex(col, 'col');
  return row * MANDALART_GRID_SIZE + col;
}

export function fromGridIndex(index: number): GridCoordinate {
  const max = MANDALART_GRID_SIZE * MANDALART_GRID_SIZE;
  if (!Number.isInteger(index) || index < 0 || index >= max) {
    throw new RangeError(`grid index must be an integer in 0..${max - 1}: ${index}`);
  }
  return { row: Math.floor(index / MANDALART_GRID_SIZE), col: index % MANDALART_GRID_SIZE };
}

/** Tells which goal a square of the 9x9 grid shows. */
export function describeSquare(coordinate: GridCoordinate): SquareRole {
  const { block, inner } = toBlockPosition(coordinate);
  if (block === MANDALART_CENTER_POSITION) {
    return inner === MANDALART_CENTER_POSITION
      ? { kind: 'core' }
      : { kind: 'sub', subPosition: inner };
  }
  return inner === MANDALART_CENTER_POSITION
    ? { kind: 'sub_mirror', subPosition: block }
    : { kind: 'action', subPosition: block, actionPosition: inner };
}

export function coreCoordinate(): GridCoordinate {
  return toGridCoordinate({ block: MANDALART_CENTER_POSITION, inner: MANDALART_CENTER_POSITION });
}

/** Square of a sub goal inside the center block. */
export function subCoordinate(subPosition: number): GridCoordinate {
  assertSlot(subPosition, 'subPosition');
  return toGridCoordinate({ block: MANDALART_CENTER_POSITION, inner: subPosition });
}

/** Square where a sub goal is repeated at the center of its own block. */
export function subMirrorCoordinate(subPosition: number): GridCoordinate {
  assertSlot(subPosition, 'subPosition');
  return toGridCoordinate({ block: subPosition, inner: MANDALART_CENTER_POSITION });
}

export function actionCoordinate(subPosition: number, actionPosition: number): GridCoordinate {
  assertSlot(subPosition, 'subPosition');
  assertSlot(actionPosition, 'actionPosition');
  return toGridCoordinate({ block: subPosition, inner: actionPosition });
}

/** The nine squares of one 3x3 block, in row-major order (focus view). */
export function blockCoordinates(block: number): GridCoordinate[] {
  assertIndex(block, 'block');
  return Array.from({ length: MANDALART_BLOCK_SIZE * MANDALART_BLOCK_SIZE }, (_, inner) =>
    toGridCoordinate({ block, inner }),
  );
}
