export type AssignmentProblem = {
  cost: Float64Array;
  rowCount: number;
  columnCount: number;
};

export const solveAssignment = ({
  cost,
  rowCount,
  columnCount,
}: AssignmentProblem): number[] => {
  if (rowCount > columnCount) {
    throw new Error("solveAssignment needs at least as many columns as rows");
  }
  const rowPotential = new Float64Array(rowCount + 1);
  const columnPotential = new Float64Array(columnCount + 1);
  const rowOfColumn = new Int32Array(columnCount + 1);
  const previousColumn = new Int32Array(columnCount + 1);
  const slack = new Float64Array(columnCount + 1);
  const visited = new Uint8Array(columnCount + 1);

  for (let row = 1; row <= rowCount; row++) {
    rowOfColumn[0] = row;
    slack.fill(Infinity);
    visited.fill(0);
    let column = 0;
    do {
      visited[column] = 1;
      const currentRow = rowOfColumn[column];
      let delta = Infinity;
      let nextColumn = 0;
      for (let candidate = 1; candidate <= columnCount; candidate++) {
        if (visited[candidate]) continue;
        const reduced =
          cost[(currentRow - 1) * columnCount + candidate - 1] -
          rowPotential[currentRow] -
          columnPotential[candidate];
        if (reduced < slack[candidate]) {
          slack[candidate] = reduced;
          previousColumn[candidate] = column;
        }
        if (slack[candidate] < delta) {
          delta = slack[candidate];
          nextColumn = candidate;
        }
      }
      for (let candidate = 0; candidate <= columnCount; candidate++) {
        if (visited[candidate]) {
          rowPotential[rowOfColumn[candidate]] += delta;
          columnPotential[candidate] -= delta;
        } else {
          slack[candidate] -= delta;
        }
      }
      column = nextColumn;
    } while (rowOfColumn[column] !== 0);
    do {
      const previous = previousColumn[column];
      rowOfColumn[column] = rowOfColumn[previous];
      column = previous;
    } while (column !== 0);
  }

  const columnOfRow = new Array<number>(rowCount);
  for (let column = 1; column <= columnCount; column++) {
    if (rowOfColumn[column] > 0) columnOfRow[rowOfColumn[column] - 1] = column - 1;
  }
  return columnOfRow;
};
