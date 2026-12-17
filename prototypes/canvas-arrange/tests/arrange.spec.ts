import { describe, expect, it } from "vitest";
import { arrangeBoxes, type ArrangeMode, type Box } from "../src/arrange";
import { seededRandom } from "./random";

const arrange = (boxes: Box[], mode: ArrangeMode): Box[] => {
  const corners = arrangeBoxes({ boxes, mode });
  return boxes.map((box, index) => ({ ...box, ...corners[index] }));
};

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w - 1e-6 &&
  b.x < a.x + a.w - 1e-6 &&
  a.y < b.y + b.h - 1e-6 &&
  b.y < a.y + a.h - 1e-6;

const countOverlaps = (boxes: Box[]): number =>
  boxes.reduce(
    (total, box, index) =>
      total + boxes.slice(index + 1).filter((other) => overlaps(box, other)).length,
    0,
  );

const largestMove = (before: Box[], after: Box[]): number =>
  Math.max(
    ...before.map((box, index) =>
      Math.hypot(box.x - after[index].x, box.y - after[index].y),
    ),
  );

const centreOf = (boxes: Box[]): { x: number; y: number } => {
  const left = Math.min(...boxes.map((box) => box.x));
  const right = Math.max(...boxes.map((box) => box.x + box.w));
  const top = Math.min(...boxes.map((box) => box.y));
  const bottom = Math.max(...boxes.map((box) => box.y + box.h));
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
};

const card = (x: number, y: number, size: Partial<Box> = {}): Box => ({
  x,
  y,
  w: 200,
  h: 80,
  ...size,
});

const messyCanvas = (seed: number, count: number): Box[] => {
  const random = seededRandom(seed);
  const clusters = Array.from({ length: 4 }, () => ({
    x: random() * 6000,
    y: random() * 4000,
  }));
  return Array.from({ length: count }, (_, index) => {
    const cluster = clusters[Math.floor(random() * clusters.length)];
    const isImageCard = index % 17 === 0;
    return {
      x: cluster.x + (random() - 0.5) * 900,
      y: cluster.y + (random() - 0.5) * 500,
      w: isImageCard ? 400 : 160 + Math.floor(random() * 240),
      h: isImageCard ? 380 : 64 + Math.floor(random() * 90),
    };
  });
};

describe.each<ArrangeMode>(["tidy", "pack"])("arrangeBoxes in %s mode", (mode) => {
  it("leaves no overlapping nodes, including image cards", () => {
    const boxes = messyCanvas(11, 140);
    expect(countOverlaps(boxes)).toBeGreaterThan(0);
    expect(countOverlaps(arrange(boxes, mode))).toBe(0);
  });

  it("changes nothing when run again on its own result", () => {
    const once = arrange(messyCanvas(12, 90), mode);
    expect(largestMove(once, arrange(once, mode))).toBeLessThan(1e-6);
  });

  it("returns fewer than two boxes unchanged", () => {
    const box = card(37, 91);
    expect(arrange([box], mode)).toEqual([box]);
    expect(arrangeBoxes({ boxes: [], mode })).toEqual([]);
  });

  it("aligns the tops of a row whose cards have different heights", () => {
    const row = [
      card(0, 10, { h: 60 }),
      card(215, 0, { h: 300 }),
      card(430, 25, { h: 120 }),
    ];
    const arranged = arrange(row, mode);
    expect(new Set(arranged.map((box) => box.y)).size).toBe(1);
    expect(arranged.map((box) => box.x - arranged[0].x)).toEqual([0, 224, 448]);
  });
});

describe.each<ArrangeMode>(["tidy", "pack"])("%s mode on random canvases", (mode) => {
  it("never leaves overlaps and never moves anything on a second run", () => {
    for (let seed = 100; seed < 160; seed++) {
      const random = seededRandom(seed);
      const once = arrange(messyCanvas(seed, 2 + Math.floor(random() * 70)), mode);
      expect(countOverlaps(once)).toBe(0);
      expect(largestMove(once, arrange(once, mode))).toBeLessThan(1e-6);
    }
  });
});

describe("tidy mode", () => {
  it("leaves nodes that are far from every other node where they are", () => {
    const boxes = [card(0, 0), card(700, 40), card(350, 420), card(1400, 900)];
    expect(arrange(boxes, "tidy")).toEqual(boxes);
  });

  it("tidies each cluster around its own centre", () => {
    const cluster = (left: number): Box[] =>
      Array.from({ length: 12 }, (_, index) =>
        card(left + (index % 4) * 150, Math.floor(index / 4) * 60),
      );
    const first = cluster(0);
    const second = cluster(5000);
    const arranged = arrange([...first, ...second], "tidy");
    expect(countOverlaps(arranged)).toBe(0);
    expect(centreOf(arranged.slice(0, 12)).x).toBeCloseTo(centreOf(first).x, 6);
    expect(centreOf(arranged.slice(12)).x).toBeCloseTo(centreOf(second).x, 6);
  });

  it("keeps a tight column as one column in the same order", () => {
    const column = Array.from({ length: 10 }, (_, index) => card(300, index * 90));
    const arranged = arrange(column, "tidy");
    expect(new Set(arranged.map((box) => box.x)).size).toBe(1);
    arranged.slice(1).forEach((box, index) => {
      expect(box.y - arranged[index].y).toBe(104);
    });
  });

  it("merges clusters that would collide once tidied", () => {
    const pile = (left: number): Box[] =>
      Array.from({ length: 12 }, (_, index) => card(left + index, index));
    const arranged = arrange([...pile(0), ...pile(420)], "tidy");
    expect(countOverlaps(arranged)).toBe(0);
    expect(largestMove(arranged, arrange(arranged, "tidy"))).toBeLessThan(1e-6);
  });
});

describe("pack mode", () => {
  it("keeps the corners of a rough square in their corners", () => {
    const boxes = [card(0, 0), card(2100, 40), card(30, 1900), card(2000, 2050)];
    const [topLeft, topRight, bottomLeft, bottomRight] = arrange(boxes, "pack");
    expect(topLeft.x).toBe(bottomLeft.x);
    expect(topRight.x).toBe(bottomRight.x);
    expect(topLeft.y).toBe(topRight.y);
    expect(bottomLeft.y).toBe(bottomRight.y);
    expect(topRight.x - topLeft.x).toBe(224);
    expect(bottomLeft.y - topLeft.y).toBe(104);
  });

  it("turns a rough row into one row in the same left-to-right order", () => {
    const random = seededRandom(13);
    const row = Array.from({ length: 8 }, (_, index) =>
      card(index * 500 + random() * 100, random() * 30),
    );
    const arranged = arrange(row, "pack");
    expect(new Set(arranged.map((box) => box.y)).size).toBe(1);
    arranged.slice(1).forEach((box, index) => {
      expect(box.x - arranged[index].x).toBe(224);
    });
  });

  it("keeps the block centred where the nodes were", () => {
    const boxes = messyCanvas(14, 60);
    const arranged = arrange(boxes, "pack");
    expect(centreOf(arranged).x).toBeCloseTo(centreOf(boxes).x, 6);
    expect(centreOf(arranged).y).toBeCloseTo(centreOf(boxes).y, 6);
  });

  it("re-flows an existing table when a card grows, without reshuffling it", () => {
    const table = arrange(
      [card(0, 0), card(260, 5), card(10, 130), card(250, 120)],
      "pack",
    );
    const grown = table.map((box, index) => (index === 0 ? { ...box, h: 300 } : box));
    const arranged = arrange(grown, "pack");
    expect(arranged[0].x).toBe(arranged[2].x);
    expect(arranged[1].x).toBe(arranged[3].x);
    expect(arranged[0].y).toBe(arranged[1].y);
    expect(arranged[2].y - arranged[0].y).toBe(324);
    expect(arranged[3].y).toBe(arranged[2].y);
  });
});
