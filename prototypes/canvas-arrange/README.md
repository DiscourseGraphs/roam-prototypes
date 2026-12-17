# Canvas arrange

Tidy selected discourse nodes on a Discourse Graphs canvas into a grid while keeping their relative layout.

## Status

Internal prototype for evaluation by Discourse Graphs.

## Features

Select two or more discourse nodes on a Discourse Graphs canvas, open the command palette, and run one of:

- **Canvas arrange: Tidy selected nodes in place.** Nodes that sit close together (less than 48 px apart) are treated as one cluster. Each cluster becomes a table around its own centre, and clusters that are far apart stay where they are. A node with nothing near it does not move.
- **Canvas arrange: Pack selected nodes into one block.** Every selected node goes into a single table, centred where the selection was.

In both actions:

- A node keeps its place relative to its neighbours: the table cell it gets is the one that needs the least total movement across all nodes.
- Rows are as tall as their tallest card and columns as wide as their widest card, with 24 px between cards. Cards are aligned to the top left of their cell.
- Running the action again on its own result changes nothing.
- The move is animated and is one undo step.

Only discourse nodes move. Relation arrows follow the nodes they connect. Other shapes, locked nodes, and nodes inside a selected group are left alone.

## How it works

Each node is given a cell in a grid by solving an assignment problem: every node gets its own cell and the total squared distance from where the nodes were is as small as possible. The solver follows ShuffleSnap ([arXiv 2612.06808](https://arxiv.org/abs/2612.06808)), which solves the assignment exactly inside small windows of the grid, first on widely spaced cells and then on neighbouring ones. It starts from each node's nearest free cell.

For up to 60 nodes, every grid shape that fits them is tried, and the one whose result looks most like the original layout is kept. Above 60 nodes, the grid shape follows the aspect ratio of the selection.

## Known limits

- A table is rectangular, so columns of unequal length are evened out.
- Relation labels between adjacent cards can be hard to read at the 24 px spacing.
- The prototype finds the canvas editor through React internals of the Discourse Graphs extension, so a change in that extension or in tldraw can break it. If no canvas is found, the commands show a message and do nothing.
- Tested against canvas data only, not yet in a live graph.

## Install from a URL

In Roam, use **Load Developer Extensions from URL** with:

```text
https://discoursegraphs.com/releases/prototypes/canvas-arrange/
```

Roam supplies the extension API, loads `extension.css`, and unloads the extension in this mode.

## Load from roam/js

Paste this loader into a `roam/js` code block. To test a pull-request preview, change only `baseUrl` to the preview release directory posted on the pull request.

```javascript
(async () => {
  const baseUrl =
    "https://discoursegraphs.com/releases/prototypes/canvas-arrange";
  const globalKey = "__roamPrototype:canvas-arrange";
  const loadKey = `${globalKey}:load`;

  const previousLoad = window[loadKey] ?? Promise.resolve();
  const currentLoad = previousLoad.catch(() => {}).then(async () => {
    const version = Date.now();
    const previous = window[globalKey];
    const previousExtension = previous?.extension ?? previous;

    // Import and validate the replacement before unloading a working copy.
    const module = await import(`${baseUrl}/extension.js?v=${version}`);
    const extension = module.default;
    if (!extension?.onload || !extension?.onunload) {
      throw new Error("The loaded module is not a Roam extension.");
    }

    if (previousExtension?.onunload) {
      await previousExtension.onunload();
    }
    previous?.stylesheet?.remove();
    delete window[globalKey];

    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = `${baseUrl}/extension.css?v=${version}`;
    stylesheet.dataset.roamPrototype = "canvas-arrange";

    try {
      document.head.appendChild(stylesheet);
      await extension.onload({
        extensionAPI: undefined,
        extension: { version: "roam/js" },
      });
      window[globalKey] = { extension, stylesheet };
    } catch (error) {
      try {
        await extension.onunload();
      } catch (cleanupError) {
        console.error(
          "Could not clean up the failed Canvas arrange load:",
          cleanupError,
        );
      }
      stylesheet.remove();
      throw error;
    }
  });

  window[loadKey] = currentLoad;
  try {
    await currentLoad;
  } finally {
    if (window[loadKey] === currentLoad) delete window[loadKey];
  }
})().catch((error) => {
  console.error("Could not load Canvas arrange:", error);
});
```

A `roam/js` block can use global `window.roamAlphaAPI` capabilities, but Roam does not provide the extension-scoped `extensionAPI` through this loading path. Features that require extension settings or other `extensionAPI` methods are available only with URL loading unless the prototype provides a fallback.
