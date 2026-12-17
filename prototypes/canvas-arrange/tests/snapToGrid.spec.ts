import { describe, expect, it } from "vitest";
import { solveAssignment } from "../src/assignment";
import { snapToGrid, type GridPoint } from "../src/snapToGrid";
import { seededRandom } from "./random";

type Case = { points: GridPoint[]; columns: number; rows: number };

const costOf = ({ points, columns }: Case, cells: number[]): number =>
  cells.reduce(
    (total, cell, index) =>
      total +
      (points[index].x - (cell % columns)) ** 2 +
      (points[index].y - Math.floor(cell / columns)) ** 2,
    0,
  );

const optimalCost = (grid: Case): number => {
  const cellCount = grid.columns * grid.rows;
  const cost = new Float64Array(grid.points.length * cellCount);
  grid.points.forEach((point, index) => {
    for (let cell = 0; cell < cellCount; cell++) {
      cost[index * cellCount + cell] =
        (point.x - (cell % grid.columns)) ** 2 +
        (point.y - Math.floor(cell / grid.columns)) ** 2;
    }
  });
  const cells = solveAssignment({
    cost,
    rowCount: grid.points.length,
    columnCount: cellCount,
  });
  return costOf(grid, cells);
};

const clusteredCase = ({
  seed,
  count,
  columns,
  rows,
}: {
  seed: number;
  count: number;
  columns: number;
  rows: number;
}): Case => {
  const random = seededRandom(seed);
  const clusters = Array.from({ length: 5 }, () => ({
    x: random() * (columns - 1),
    y: random() * (rows - 1),
  }));
  const points = Array.from({ length: count }, () => {
    const cluster = clusters[Math.floor(random() * clusters.length)];
    return {
      x: Math.min(columns - 1, Math.max(0, cluster.x + (random() + random() - 1) * 3)),
      y: Math.min(rows - 1, Math.max(0, cluster.y + (random() + random() - 1) * 3)),
    };
  });
  return { points, columns, rows };
};

describe("snapToGrid", () => {
  it("gives every point its own cell", () => {
    const grid = clusteredCase({ seed: 1, count: 180, columns: 20, rows: 10 });
    const cells = snapToGrid(grid);
    expect(new Set(cells).size).toBe(grid.points.length);
    cells.forEach((cell) => {
      expect(cell).toBeGreaterThanOrEqual(0);
      expect(cell).toBeLessThan(grid.columns * grid.rows);
    });
  });

  it.each([
    { name: "a nearly full grid", seed: 2, count: 230, columns: 20, rows: 12 },
    { name: "a mostly empty grid", seed: 3, count: 200, columns: 40, rows: 30 },
    { name: "a wide grid", seed: 4, count: 150, columns: 60, rows: 5 },
  ])("stays within 1% of the optimal movement on $name", (options) => {
    const grid = clusteredCase(options);
    const cost = costOf(grid, snapToGrid(grid));
    expect(cost).toBeLessThanOrEqual(optimalCost(grid) * 1.01);
  });

  it("leaves points that already sit on distinct cells where they are", () => {
    const random = seededRandom(5);
    const columns = 25;
    const rows = 14;
    const taken = new Set<number>();
    while (taken.size < 120) taken.add(Math.floor(random() * columns * rows));
    const cells = [...taken];
    const points = cells.map((cell) => ({
      x: cell % columns,
      y: Math.floor(cell / columns),
    }));
    expect(snapToGrid({ points, columns, rows })).toEqual(cells);
  });

  it("spreads a pile into the cells around it", () => {
    const points = Array.from({ length: 30 }, () => ({ x: 10, y: 10 }));
    const cells = snapToGrid({ points, columns: 21, rows: 21 });
    expect(new Set(cells).size).toBe(30);
    cells.forEach((cell) => {
      expect(Math.abs((cell % 21) - 10)).toBeLessThanOrEqual(3);
      expect(Math.abs(Math.floor(cell / 21) - 10)).toBeLessThanOrEqual(3);
    });
  });

  it("fails when there are more points than free cells", () => {
    const points = Array.from({ length: 5 }, () => ({ x: 0, y: 0 }));
    expect(() => snapToGrid({ points, columns: 2, rows: 2 })).toThrow(
      "at least one free cell per point",
    );
  });
});
