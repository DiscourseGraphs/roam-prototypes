import { snapToGrid } from "./snapToGrid";

export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
export type ArrangeMode = "tidy" | "pack";

type Size = { w: number; h: number };
type GridShape = { columns: number; rows: number };
type Table = GridShape & { cells: number[] };
type Extent = { min: number; max: number };

const GAP = 24;
const CLUSTER_GAP = 2 * GAP;
const TYPICAL_SIZE_QUANTILE = 0.9;
const MAX_COUNT_FOR_SHAPE_SEARCH = 60;
const SAME_TRACK_TOLERANCE = 0.5;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const cornerOf = (box: Box): Point => ({ x: box.x, y: box.y });

const quantile = (values: number[], fraction: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(fraction * sorted.length) - 1)];
};

const typicalSizeOf = (boxes: Box[]): Size => ({
  w: quantile(boxes.map((box) => box.w), TYPICAL_SIZE_QUANTILE),
  h: quantile(boxes.map((box) => box.h), TYPICAL_SIZE_QUANTILE),
});

const extentOf = (values: number[]): Extent =>
  values.reduce(
    (extent, value) => ({
      min: Math.min(extent.min, value),
      max: Math.max(extent.max, value),
    }),
    { min: Infinity, max: -Infinity },
  );

const boundsOf = (boxes: Box[]): Box => {
  const x = extentOf(boxes.flatMap((box) => [box.x, box.x + box.w]));
  const y = extentOf(boxes.flatMap((box) => [box.y, box.y + box.h]));
  return { x: x.min, y: y.min, w: x.max - x.min, h: y.max - y.min };
};

const gridShapeOf = ({
  count,
  columns,
}: {
  count: number;
  columns: number;
}): GridShape => {
  const rows = Math.ceil(count / columns);
  return { columns: Math.ceil(count / rows), rows };
};

const columnsMatchingAspect = ({
  count,
  spanX,
  spanY,
}: {
  count: number;
  spanX: number;
  spanY: number;
}): number => {
  if (spanX === 0 && spanY === 0) return Math.ceil(Math.sqrt(count));
  if (spanY === 0) return count;
  return clamp(Math.round(Math.sqrt((count * spanX) / spanY)), 1, count);
};

const candidateColumnCounts = ({
  count,
  aspectColumns,
}: {
  count: number;
  aspectColumns: number;
}): number[] => {
  const preferred = gridShapeOf({ count, columns: aspectColumns }).columns;
  if (count > MAX_COUNT_FOR_SHAPE_SEARCH) return [preferred];
  const everyShape = Array.from(
    { length: count },
    (_, index) => gridShapeOf({ count, columns: index + 1 }).columns,
  );
  return [...new Set([preferred, ...everyShape])];
};

const spreadOver = ({
  value,
  extent,
  steps,
}: {
  value: number;
  extent: Extent;
  steps: number;
}): number =>
  extent.max === extent.min
    ? steps / 2
    : ((value - extent.min) / (extent.max - extent.min)) * steps;

const trackStarts = (sizes: number[]): number[] => {
  let offset = 0;
  return sizes.map((size) => {
    const start = offset;
    if (size > 0) offset += size + GAP;
    return start;
  });
};

const layOutAsTable = (boxes: Box[], { cells, columns, rows }: Table): Point[] => {
  const columnWidths = new Array<number>(columns).fill(0);
  const rowHeights = new Array<number>(rows).fill(0);
  cells.forEach((cell, index) => {
    const column = cell % columns;
    const row = Math.floor(cell / columns);
    columnWidths[column] = Math.max(columnWidths[column], boxes[index].w);
    rowHeights[row] = Math.max(rowHeights[row], boxes[index].h);
  });
  const columnStarts = trackStarts(columnWidths);
  const rowStarts = trackStarts(rowHeights);
  return cells.map((cell) => ({
    x: columnStarts[cell % columns],
    y: rowStarts[Math.floor(cell / columns)],
  }));
};

const centroidOf = (points: Point[]): Point => ({
  x: points.reduce((total, point) => total + point.x, 0) / points.length,
  y: points.reduce((total, point) => total + point.y, 0) / points.length,
});

const shapeSimilarity = (original: Point[], arranged: Point[]): number => {
  const originalCentroid = centroidOf(original);
  const arrangedCentroid = centroidOf(arranged);
  let dot = 0;
  let originalNorm = 0;
  let arrangedNorm = 0;
  original.forEach((point, index) => {
    const px = point.x - originalCentroid.x;
    const py = point.y - originalCentroid.y;
    const qx = arranged[index].x - arrangedCentroid.x;
    const qy = arranged[index].y - arrangedCentroid.y;
    dot += px * qx + py * qy;
    originalNorm += px * px + py * py;
    arrangedNorm += qx * qx + qy * qy;
  });
  if (originalNorm === 0 || arrangedNorm === 0) return 0;
  return (dot * Math.abs(dot)) / (originalNorm * arrangedNorm);
};

const ranksOf = (values: number[]): { rankOf: number[]; distinct: number } => {
  const order = values.map((_, index) => index).sort((a, b) => values[a] - values[b]);
  const rankOf = new Array<number>(values.length);
  let rank = -1;
  let trackStart = -Infinity;
  order.forEach((index) => {
    if (values[index] - trackStart > SAME_TRACK_TOLERANCE) {
      rank += 1;
      trackStart = values[index];
    }
    rankOf[index] = rank;
  });
  return { rankOf, distinct: rank + 1 };
};

const existingTableOf = (boxes: Box[]): Table | undefined => {
  const byX = ranksOf(boxes.map((box) => box.x));
  const byY = ranksOf(boxes.map((box) => box.y));
  const columns = byX.distinct;
  const rows = byY.distinct;
  if (rows !== Math.ceil(boxes.length / columns)) return undefined;
  const cells = boxes.map((_, index) => byY.rankOf[index] * columns + byX.rankOf[index]);
  return new Set(cells).size === boxes.length ? { cells, columns, rows } : undefined;
};

const packIntoColumns = (boxes: Box[], columns: number): Point[] => {
  const shape = gridShapeOf({ count: boxes.length, columns });
  const extentX = extentOf(boxes.map((box) => box.x));
  const extentY = extentOf(boxes.map((box) => box.y));
  const cells = snapToGrid({
    points: boxes.map((box) => ({
      x: spreadOver({ value: box.x, extent: extentX, steps: shape.columns - 1 }),
      y: spreadOver({ value: box.y, extent: extentY, steps: shape.rows - 1 }),
    })),
    ...shape,
  });
  return layOutAsTable(boxes, { cells, ...shape });
};

const closestToOriginalShape = (boxes: Box[]): Point[] => {
  const typical = typicalSizeOf(boxes);
  const extentX = extentOf(boxes.map((box) => box.x));
  const extentY = extentOf(boxes.map((box) => box.y));
  const aspectColumns = columnsMatchingAspect({
    count: boxes.length,
    spanX: (extentX.max - extentX.min) / (typical.w + GAP),
    spanY: (extentY.max - extentY.min) / (typical.h + GAP),
  });
  const original = boxes.map(cornerOf);
  return candidateColumnCounts({ count: boxes.length, aspectColumns })
    .map((columns) => {
      const corners = packIntoColumns(boxes, columns);
      return { corners, similarity: shapeSimilarity(original, corners) };
    })
    .reduce((best, candidate) =>
      candidate.similarity > best.similarity ? candidate : best,
    ).corners;
};

const placeAt = (boxes: Box[], corners: Point[]): Box[] =>
  boxes.map((box, index) => ({ ...box, ...corners[index] }));

const keepCentre = (boxes: Box[], corners: Point[]): Point[] => {
  const before = boundsOf(boxes);
  const after = boundsOf(placeAt(boxes, corners));
  const shiftX = before.x + before.w / 2 - after.x - after.w / 2;
  const shiftY = before.y + before.h / 2 - after.y - after.h / 2;
  return corners.map((corner) => ({ x: corner.x + shiftX, y: corner.y + shiftY }));
};

const packBoxes = (boxes: Box[]): Point[] => {
  if (boxes.length < 2) return boxes.map(cornerOf);
  const existingTable = existingTableOf(boxes);
  const corners = existingTable
    ? layOutAsTable(boxes, existingTable)
    : closestToOriginalShape(boxes);
  return keepCentre(boxes, corners);
};

const gapBetween = (a: Box, b: Box): number =>
  Math.max(
    a.x - (b.x + b.w),
    b.x - (a.x + a.w),
    a.y - (b.y + b.h),
    b.y - (a.y + a.h),
    0,
  );

const groupsOfNearbyBoxes = (boxes: Box[]): number[][] => {
  const groupOf = boxes.map((_, index) => index);
  const rootOf = (index: number): number => {
    let root = index;
    while (groupOf[root] !== root) root = groupOf[root];
    groupOf[index] = root;
    return root;
  };
  boxes.forEach((box, index) => {
    for (let other = index + 1; other < boxes.length; other++) {
      if (gapBetween(box, boxes[other]) < CLUSTER_GAP) {
        groupOf[rootOf(other)] = rootOf(index);
      }
    }
  });
  const groups = new Map<number, number[]>();
  boxes.forEach((_, index) => {
    const root = rootOf(index);
    groups.set(root, [...(groups.get(root) ?? []), index]);
  });
  return [...groups.values()];
};

const largestAmongAligned = (starts: number[], sizes: number[]): number[] => {
  const { rankOf, distinct } = ranksOf(starts);
  const largest = new Array<number>(distinct).fill(0);
  sizes.forEach((size, index) => {
    largest[rankOf[index]] = Math.max(largest[rankOf[index]], size);
  });
  return sizes.map((_, index) => largest[rankOf[index]]);
};

const footprintsOf = (boxes: Box[]): Box[] => {
  const widths = largestAmongAligned(
    boxes.map((box) => box.x),
    boxes.map((box) => box.w),
  );
  const heights = largestAmongAligned(
    boxes.map((box) => box.y),
    boxes.map((box) => box.h),
  );
  return boxes.map((box, index) => ({
    x: box.x,
    y: box.y,
    w: widths[index],
    h: heights[index],
  }));
};

const tidyBoxes = (boxes: Box[]): Point[] => {
  const corners = boxes.map(cornerOf);
  let clusters = groupsOfNearbyBoxes(footprintsOf(boxes));
  for (;;) {
    clusters.forEach((members) => {
      const packed = packBoxes(members.map((index) => boxes[index]));
      members.forEach((index, position) => {
        corners[index] = packed[position];
      });
    });
    const footprints = footprintsOf(placeAt(boxes, corners));
    const merged = groupsOfNearbyBoxes(
      clusters.map((members) => boundsOf(members.map((index) => footprints[index]))),
    );
    if (merged.length === clusters.length) return corners;
    const previous = clusters;
    clusters = merged.map((group) =>
      group.flatMap((cluster) => previous[cluster]).sort((a, b) => a - b),
    );
  }
};

export const arrangeBoxes = ({
  boxes,
  mode,
}: {
  boxes: Box[];
  mode: ArrangeMode;
}): Point[] => (mode === "pack" ? packBoxes(boxes) : tidyBoxes(boxes));
