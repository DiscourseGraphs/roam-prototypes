import { describe, expect, it, vi } from "vitest";
import { arrangeSelectedNodes, findEditor, type CanvasEditor } from "../src/canvas";

type FakeShape = {
  id: string;
  type: string;
  x: number;
  y: number;
  locked?: boolean;
  props: Record<string, unknown>;
};

const node = (id: string, x: number, y: number, extra: Partial<FakeShape> = {}): FakeShape => ({
  id,
  type: "claim-type",
  x,
  y,
  props: { uid: `uid-${id}`, title: `Node ${id}`, w: 200, h: 80 },
  ...extra,
});

const fakeEditor = (shapes: FakeShape[], parentOffset = { x: 0, y: 0 }) => {
  const mark = vi.fn();
  const animateShapes = vi.fn();
  const editor: CanvasEditor = {
    getSelectedShapes: () => shapes,
    getShapePageBounds: (shape) => {
      const { x, y, props } = shape as FakeShape;
      return {
        x: x + parentOffset.x,
        y: y + parentOffset.y,
        w: (props.w as number | undefined) ?? 100,
        h: (props.h as number | undefined) ?? 100,
      };
    },
    getShapePageTransform: (shape) => ({
      point: () => ({
        x: (shape as FakeShape).x + parentOffset.x,
        y: (shape as FakeShape).y + parentOffset.y,
      }),
    }),
    getPointInParentSpace: (_, point) => ({
      x: point.x - parentOffset.x,
      y: point.y - parentOffset.y,
    }),
    isShapeOrAncestorLocked: (shape) => Boolean((shape as FakeShape).locked),
    mark,
    animateShapes,
  };
  return { editor, mark, animateShapes };
};

describe("findEditor", () => {
  const mountCanvas = (fiber: unknown): Element => {
    const container = document.createElement("div");
    container.className = "tl-container";
    const canvas = document.createElement("div");
    canvas.className = "tl-canvas";
    container.appendChild(canvas);
    Object.assign(canvas, { __reactFiber$abc123: fiber });
    return container;
  };

  it("finds the editor provided above the canvas element", () => {
    const { editor } = fakeEditor([]);
    const container = mountCanvas({
      memoizedProps: { className: "tl-canvas" },
      return: {
        memoizedProps: { value: { theme: "light" } },
        return: { memoizedProps: { value: editor }, return: null },
      },
    });
    expect(findEditor(container)).toBe(editor);
  });

  it("returns nothing when no editor is provided", () => {
    const container = mountCanvas({ memoizedProps: null, return: null });
    expect(findEditor(container)).toBeUndefined();
    expect(findEditor(document.createElement("div"))).toBeUndefined();
  });
});

describe("arrangeSelectedNodes", () => {
  it("moves only unlocked discourse nodes, in one undo step", () => {
    const shapes = [
      node("a", 0, 0),
      node("b", 60, 20),
      node("c", 90, 50),
      node("locked", 30, 30, { locked: true }),
      { id: "arrow", type: "arrow", x: 10, y: 10, props: { text: "Supports" } },
      { id: "text", type: "text", x: 40, y: 40, props: { text: "note", w: 80 } },
    ];
    const { editor, mark, animateShapes } = fakeEditor(shapes);

    expect(arrangeSelectedNodes({ editor, mode: "tidy" })).toBe(3);
    expect(mark).toHaveBeenCalledTimes(1);
    expect(mark.mock.invocationCallOrder[0]).toBeLessThan(
      animateShapes.mock.invocationCallOrder[0],
    );
    const [positions, options] = animateShapes.mock.calls[0];
    expect(positions.map((position: { id: string }) => position.id)).toEqual(["a", "b", "c"]);
    expect(positions.every((position: { type: string }) => position.type === "claim-type")).toBe(true);
    expect(options.animation.duration).toBeGreaterThan(0);
  });

  it("writes positions in the parent's space for nodes inside a frame", () => {
    const shapes = [node("a", 0, 0), node("b", 20, 10), node("c", 500, 300)];
    const onPage = fakeEditor(shapes);
    const inFrame = fakeEditor(shapes, { x: 448, y: 208 });
    arrangeSelectedNodes({ editor: onPage.editor, mode: "pack" });
    arrangeSelectedNodes({ editor: inFrame.editor, mode: "pack" });
    const pagePositions = onPage.animateShapes.mock.calls[0][0];
    const framePositions = inFrame.animateShapes.mock.calls[0][0];
    framePositions.forEach((position: { x: number; y: number }, index: number) => {
      expect(position.x).toBeCloseTo(pagePositions[index].x, 6);
      expect(position.y).toBeCloseTo(pagePositions[index].y, 6);
    });
  });

  it("does nothing with fewer than two nodes selected", () => {
    const { editor, mark, animateShapes } = fakeEditor([node("a", 0, 0)]);
    expect(arrangeSelectedNodes({ editor, mode: "tidy" })).toBe(0);
    expect(mark).not.toHaveBeenCalled();
    expect(animateShapes).not.toHaveBeenCalled();
  });
});
