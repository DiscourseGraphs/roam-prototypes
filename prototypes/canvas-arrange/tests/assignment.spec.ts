import { describe, expect, it } from "vitest";
import { solveAssignment } from "../src/assignment";
import { seededRandom } from "./random";

const cheapestByBruteForce = (cost: number[][]): number => {
  const columnCount = cost[0].length;
  const search = (row: number, used: Set<number>): number => {
    if (row === cost.length) return 0;
    let cheapest = Infinity;
    for (let column = 0; column < columnCount; column++) {
      if (used.has(column)) continue;
      used.add(column);
      cheapest = Math.min(cheapest, cost[row][column] + search(row + 1, used));
      used.delete(column);
    }
    return cheapest;
  };
  return search(0, new Set());
};

describe("solveAssignment", () => {
  it("finds the cheapest assignment on random square and wide matrices", () => {
    const random = seededRandom(7);
    for (let trial = 0; trial < 200; trial++) {
      const rowCount = 1 + Math.floor(random() * 6);
      const columnCount = rowCount + Math.floor(random() * 3);
      const cost = Array.from({ length: rowCount }, () =>
        Array.from({ length: columnCount }, () => Math.floor(random() * 50)),
      );
      const columns = solveAssignment({
        cost: Float64Array.from(cost.flat()),
        rowCount,
        columnCount,
      });
      expect(new Set(columns).size).toBe(rowCount);
      const total = columns.reduce((sum, column, row) => sum + cost[row][column], 0);
      expect(total).toBe(cheapestByBruteForce(cost));
    }
  });

  it("rejects more rows than columns", () => {
    expect(() =>
      solveAssignment({ cost: new Float64Array(2), rowCount: 2, columnCount: 1 }),
    ).toThrow("at least as many columns as rows");
  });
});
