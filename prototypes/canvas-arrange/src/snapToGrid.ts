import { solveAssignment } from "./assignment";

export type GridPoint = { x: number; y: number };

type Occupancy = Int32Array;

type Grid = {
  points: GridPoint[];
  columns: number;
  rows: number;
  occupancy: Occupancy;
};

const FREE = -1;
const WINDOW = 8;
const WINDOW_SHIFTS: [number, number][] = [
  [0, 0],
  [0, WINDOW / 2],
  [WINDOW / 2, 0],
  [WINDOW / 2, WINDOW / 2],
];
const MAX_FINE_ROUNDS = 100;
const MIN_IMPROVEMENT = 1e-9;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const squaredDistanceToCell = (
  point: GridPoint,
  column: number,
  row: number,
): number => (point.x - column) ** 2 + (point.y - row) ** 2;

const nearestFreeCellOnRing = ({
  grid,
  point,
  column,
  row,
  radius,
}: {
  grid: Grid;
  point: GridPoint;
  column: number;
  row: number;
  radius: number;
}): number => {
  let nearest = -1;
  let nearestDistance = Infinity;
  for (let y = row - radius; y <= row + radius; y++) {
    if (y < 0 || y >= grid.rows) continue;
    const isRingEdge = y === row - radius || y === row + radius;
    const step = isRingEdge || radius === 0 ? 1 : 2 * radius;
    for (let x = column - radius; x <= column + radius; x += step) {
      if (x < 0 || x >= grid.columns) continue;
      const cell = y * grid.columns + x;
      if (grid.occupancy[cell] !== FREE) continue;
      const distance = squaredDistanceToCell(point, x, y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = cell;
      }
    }
  }
  return nearest;
};

const placeOnNearestFreeCells = (grid: Grid): void => {
  const maxRadius = Math.max(grid.columns, grid.rows);
  grid.points.forEach((point, index) => {
    const column = clamp(Math.round(point.x), 0, grid.columns - 1);
    const row = clamp(Math.round(point.y), 0, grid.rows - 1);
    for (let radius = 0; radius <= maxRadius; radius++) {
      const cell = nearestFreeCellOnRing({ grid, point, column, row, radius });
      if (cell < 0) continue;
      grid.occupancy[cell] = index;
      return;
    }
    throw new Error("snapToGrid needs at least one free cell per point");
  });
};

const reassignWindow = ({
  grid,
  windowColumns,
  windowRows,
}: {
  grid: Grid;
  windowColumns: number[];
  windowRows: number[];
}): number => {
  const cells: number[] = [];
  const members: number[] = [];
  const memberSlots: number[] = [];
  for (const row of windowRows) {
    for (const column of windowColumns) {
      const cell = row * grid.columns + column;
      const occupant = grid.occupancy[cell];
      if (occupant !== FREE) {
        members.push(occupant);
        memberSlots.push(cells.length);
      }
      cells.push(cell);
    }
  }
  if (members.length === 0 || cells.length < 2) return 0;

  const cost = new Float64Array(members.length * cells.length);
  let currentCost = 0;
  members.forEach((member, memberIndex) => {
    const point = grid.points[member];
    cells.forEach((cell, slot) => {
      cost[memberIndex * cells.length + slot] = squaredDistanceToCell(
        point,
        cell % grid.columns,
        Math.floor(cell / grid.columns),
      );
    });
    currentCost += cost[memberIndex * cells.length + memberSlots[memberIndex]];
  });

  const slots = solveAssignment({
    cost,
    rowCount: members.length,
    columnCount: cells.length,
  });
  const nextCost = slots.reduce(
    (total, slot, memberIndex) => total + cost[memberIndex * cells.length + slot],
    0,
  );
  if (currentCost - nextCost <= MIN_IMPROVEMENT * Math.max(1, currentCost)) {
    return 0;
  }

  memberSlots.forEach((slot) => {
    grid.occupancy[cells[slot]] = FREE;
  });
  slots.forEach((slot, memberIndex) => {
    grid.occupancy[cells[slot]] = members[memberIndex];
  });
  return slots.filter((slot, memberIndex) => slot !== memberSlots[memberIndex])
    .length;
};

const everyNth = ({
  start,
  step,
  length,
}: {
  start: number;
  step: number;
  length: number;
}): number[] => {
  const indices: number[] = [];
  for (let index = start; index < length; index += step) indices.push(index);
  return indices;
};

const refineAtStride = ({
  grid,
  strideX,
  strideY,
}: {
  grid: Grid;
  strideX: number;
  strideY: number;
}): number => {
  let moved = 0;
  for (let startY = 0; startY < strideY; startY++) {
    const subgridRows = everyNth({ start: startY, step: strideY, length: grid.rows });
    for (let startX = 0; startX < strideX; startX++) {
      const subgridColumns = everyNth({
        start: startX,
        step: strideX,
        length: grid.columns,
      });
      for (const [shiftY, shiftX] of WINDOW_SHIFTS) {
        for (let top = -shiftY; top < subgridRows.length; top += WINDOW) {
          const windowRows = subgridRows.slice(Math.max(top, 0), top + WINDOW);
          for (let left = -shiftX; left < subgridColumns.length; left += WINDOW) {
            const windowColumns = subgridColumns.slice(
              Math.max(left, 0),
              left + WINDOW,
            );
            moved += reassignWindow({ grid, windowColumns, windowRows });
          }
        }
      }
    }
  }
  return moved;
};

const initialStride = (length: number): number => {
  let stride = 1;
  while (WINDOW * stride < length) stride *= 2;
  return stride;
};

export const snapToGrid = ({
  points,
  columns,
  rows,
}: {
  points: GridPoint[];
  columns: number;
  rows: number;
}): number[] => {
  const occupancy: Occupancy = new Int32Array(columns * rows).fill(FREE);
  const grid: Grid = { points, columns, rows, occupancy };
  placeOnNearestFreeCells(grid);

  let strideX = initialStride(columns);
  let strideY = initialStride(rows);
  let fineRounds = 0;
  while (fineRounds < MAX_FINE_ROUNDS) {
    const roundedX = Math.max(1, Math.round(strideX));
    const roundedY = Math.max(1, Math.round(strideY));
    const moved = refineAtStride({ grid, strideX: roundedX, strideY: roundedY });
    if (roundedX === 1 && roundedY === 1) {
      fineRounds += 1;
      if (moved === 0) break;
      continue;
    }
    strideX = Math.max(1, strideX / Math.SQRT2);
    strideY = Math.max(1, strideY / Math.SQRT2);
  }

  const cellOfPoint = new Array<number>(points.length);
  occupancy.forEach((occupant, cell) => {
    if (occupant >= 0) cellOfPoint[occupant] = cell;
  });
  return cellOfPoint;
};
