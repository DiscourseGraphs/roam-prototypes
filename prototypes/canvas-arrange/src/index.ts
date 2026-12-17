import { render as renderToast } from "roamjs-components/components/Toast";
import { runExtension } from "roamjs-components/util";
import type { ArrangeMode } from "./arrange";
import { arrangeSelectedNodes, findEditorWithSelectedNodes } from "./canvas";

type CommandPalette = {
  addCommand: (command: { label: string; callback: () => void }) => unknown;
  removeCommand: (command: { label: string }) => unknown;
};

const COMMANDS: { label: string; mode: ArrangeMode }[] = [
  { label: "Canvas arrange: Tidy selected nodes in place", mode: "tidy" },
  { label: "Canvas arrange: Pack selected nodes into one block", mode: "pack" },
];

const notify = (content: string, intent: "warning" | "danger"): void => {
  renderToast({ id: "canvas-arrange", content, intent, timeout: 4000 });
};

const arrange = (mode: ArrangeMode): void => {
  try {
    const editor = findEditorWithSelectedNodes();
    if (!editor) {
      notify("Open a Discourse Graphs canvas first.", "warning");
      return;
    }
    const arranged = arrangeSelectedNodes({ editor, mode });
    if (arranged === 0) {
      notify("Select two or more discourse nodes on the canvas first.", "warning");
    }
  } catch (error) {
    console.error("Canvas arrange failed.", error);
    notify(
      error instanceof Error ? error.message : "Canvas arrange failed.",
      "danger",
    );
  }
};

const reportRoamJsLoadFailure = (error: unknown): void => {
  console.error("Failed to load the Canvas arrange prototype from roam/js.", error);
  try {
    notify(
      "Failed to load Canvas arrange. See the developer console for details.",
      "danger",
    );
  } catch (toastError) {
    console.error("Could not display the Canvas arrange failure toast.", toastError);
  }
};

export default runExtension(async (args) => {
  try {
    const extensionPalette = args.extensionAPI?.ui.commandPalette as
      | CommandPalette
      | undefined;
    const palette =
      extensionPalette ??
      (window.roamAlphaAPI.ui.commandPalette as unknown as CommandPalette);
    COMMANDS.forEach(({ label, mode }) => {
      void palette.addCommand({ label, callback: () => arrange(mode) });
    });

    return {
      unload: () => {
        if (extensionPalette) return;
        COMMANDS.forEach(({ label }) => {
          void palette.removeCommand({ label });
        });
      },
    };
  } catch (error) {
    if (args.extensionAPI) throw error;
    reportRoamJsLoadFailure(error);
    return {};
  }
});
