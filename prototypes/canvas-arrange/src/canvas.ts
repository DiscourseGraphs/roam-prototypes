import { arrangeBoxes, type ArrangeMode, type Box, type Point } from "./arrange";

type CanvasShape = {
  id: string;
  type: string;
  props?: Record<string, unknown>;
};

type ShapePosition = { id: string; type: string; x: number; y: number };

export type CanvasEditor = {
  getSelectedShapes: () => CanvasShape[];
  getShapePageBounds: (shape: CanvasShape) => Box | undefined;
  getShapePageTransform: (shape: CanvasShape) => { point: () => Point };
  getPointInParentSpace: (shape: CanvasShape, point: Point) => Point;
  isShapeOrAncestorLocked: (shape: CanvasShape) => boolean;
  mark: (id: string) => unknown;
  animateShapes: (
    positions: ShapePosition[],
    options: { animation: { duration: number } },
  ) => unknown;
};

type Fiber = {
  memoizedProps?: { value?: unknown } | null;
  return?: Fiber | null;
};

const EDITOR_METHODS: (keyof CanvasEditor)[] = [
  "getSelectedShapes",
  "getShapePageBounds",
  "getShapePageTransform",
  "getPointInParentSpace",
  "isShapeOrAncestorLocked",
  "mark",
  "animateShapes",
];
const FIBER_KEY_PREFIXES = ["__reactFiber$", "__reactInternalInstance$"];
const UNDO_MARK = "canvas-arrange";
const ANIMATION_MS = 300;

const isCanvasEditor = (value: unknown): value is CanvasEditor =>
  typeof value === "object" &&
  value !== null &&
  EDITOR_METHODS.every(
    (method) => typeof (value as Record<string, unknown>)[method] === "function",
  );

const fiberOf = (element: Element): Fiber | undefined => {
  const key = Object.keys(element).find((name) =>
    FIBER_KEY_PREFIXES.some((prefix) => name.startsWith(prefix)),
  );
  return key ? (element as unknown as Record<string, Fiber>)[key] : undefined;
};

export const findEditor = (container: Element): CanvasEditor | undefined => {
  const canvas = container.querySelector(".tl-canvas");
  let fiber = canvas ? fiberOf(canvas) : undefined;
  while (fiber) {
    const provided = fiber.memoizedProps?.value;
    if (isCanvasEditor(provided)) return provided;
    fiber = fiber.return ?? undefined;
  }
  return undefined;
};

const isDiscourseNode = (shape: CanvasShape): boolean =>
  typeof shape.props?.uid === "string" &&
  typeof shape.props?.title === "string" &&
  typeof shape.props?.w === "number" &&
  typeof shape.props?.h === "number";

const selectedNodes = (editor: CanvasEditor): CanvasShape[] =>
  editor
    .getSelectedShapes()
    .filter(
      (shape) => isDiscourseNode(shape) && !editor.isShapeOrAncestorLocked(shape),
    );

export const findEditorWithSelectedNodes = (): CanvasEditor | undefined => {
  const editors = Array.from(document.querySelectorAll(".tl-container"))
    .map(findEditor)
    .filter((editor): editor is CanvasEditor => editor !== undefined);
  return (
    editors.find((editor) => selectedNodes(editor).length >= 2) ?? editors[0]
  );
};

export const arrangeSelectedNodes = ({
  editor,
  mode,
}: {
  editor: CanvasEditor;
  mode: ArrangeMode;
}): number => {
  const nodes = selectedNodes(editor).flatMap((shape) => {
    const bounds = editor.getShapePageBounds(shape);
    return bounds ? [{ shape, bounds }] : [];
  });
  if (nodes.length < 2) return 0;

  const corners = arrangeBoxes({
    boxes: nodes.map(({ bounds }) => ({
      x: bounds.x,
      y: bounds.y,
      w: bounds.w,
      h: bounds.h,
    })),
    mode,
  });
  const positions = nodes.map(({ shape, bounds }, index) => {
    const origin = editor.getShapePageTransform(shape).point();
    const position = editor.getPointInParentSpace(shape, {
      x: origin.x + corners[index].x - bounds.x,
      y: origin.y + corners[index].y - bounds.y,
    });
    return { id: shape.id, type: shape.type, x: position.x, y: position.y };
  });

  editor.mark(UNDO_MARK);
  editor.animateShapes(positions, { animation: { duration: ANIMATION_MS } });
  return positions.length;
};
