/* Mount machinery: find a page's #.properties block, hide the native
 * subtree, and render the panel above it — idempotently, because Roam
 * re-renders can blow the host away at any time (hence the poll).
 *
 * The main window gets one panel plus the title-level actions row. Each
 * right-sidebar page window gets its own panel and no actions row: other
 * extensions attach to sidebar titles themselves (Linear-Roam sync does). */

import React from "react";
import ReactDOM from "react-dom";
import { CONFIG } from "~/config";
import {
  currentPageContext,
  findPropertiesBlock,
  loadRegistry,
  pageContext,
  pullTreeByUid,
  sidebarPageWindows,
} from "~/graph";
import {
  blockDomContainer,
  refs,
  removeHost,
  removeStrayHosts,
  sidebarBlockContainer,
  sidebarWindowEl,
  taggedBlockIn,
} from "~/dom";
import { actionRegistry, PanelRoot, TitleActions, type ActionSpec } from "~/ui";

const h = React.createElement;
const render = (ReactDOM as any).render as (el: unknown, host: Element) => void;

let currentMount: { pageUid: string | null } = { pageUid: null };

const unmountMain = (): void => {
  removeStrayHosts(); // includes the tracked hosts, and any orphaned ones
  refs.panelHost = null;
  refs.actionsHost = null;
  if (refs.hiddenBlockEl) {
    refs.hiddenBlockEl.style.display = "";
    refs.hiddenBlockEl = null;
  }
  currentMount = { pageUid: null };
  refs.actionsCtx = null;
};

type SidebarMount = { host: HTMLElement; container: HTMLElement };
const sidebarMounts = new Map<string, SidebarMount>(); // by window id

// Tagged blocks the graph already ruled out (not a node page, or the tag is
// not on a top-level block), so repeated passes don't ask again.
let ruledOut = new WeakSet<Element>();

const unmountSidebarWindow = (windowId: string): void => {
  const mount = sidebarMounts.get(windowId);
  if (!mount) return;
  sidebarMounts.delete(windowId);
  removeHost(mount.host);
  mount.container.style.display = "";
};

export const unmountAll = (): void => {
  unmountMain();
  for (const windowId of [...sidebarMounts.keys()]) unmountSidebarWindow(windowId);
  ruledOut = new WeakSet();
};

export const rerenderActions = (): void => {
  if (refs.actionsHost && document.contains(refs.actionsHost))
    render(h(TitleActions, { ctx: refs.actionsCtx }), refs.actionsHost);
};

export const registerAction = (spec: ActionSpec): (() => void) => {
  if (!spec || typeof spec.key !== "string" || typeof spec.mount !== "function")
    throw new Error(
      "dg-properties-panel registerAction needs { key: string, mount: function }",
    );
  actionRegistry.set(spec.key, spec);
  rerenderActions();
  return () => {
    actionRegistry.delete(spec.key);
    rerenderActions();
  };
};

let mounting = false;

/**
 * Idempotent mount pass. With `force`, an already-mounted panel is torn down
 * and remounted with fresh data — this is what `dgPropsPanel.refresh()` does
 * for programmatic callers (routine external edits don't need it: the pull
 * watch in PanelRoot reloads the snapshot in place).
 */
export const mountForCurrentPage = async (force = false): Promise<void> => {
  if (!CONFIG.defaultOn) return;
  if (mounting) return; // poll can fire while a previous pass still awaits
  mounting = true;
  try {
    const ctx = await currentPageContext();
    if (!ctx) return unmountMain();
    const { pageUid, pageTitle, type } = ctx;

    const pageTree = await pullTreeByUid(pageUid);
    const { block } = findPropertiesBlock(pageTree || { children: [] });
    if (!block) return unmountMain();

    const container = blockDomContainer(block.uid);
    if (!container) return; // DOM not ready; poll will retry

    // "Mounted" must mean mounted AGAINST THE CURRENT CONTAINER — after a
    // Roam re-render recreates the block DOM, a surviving host next to a
    // stale container reads as mounted by weaker checks, and the fresh
    // container gets a second panel.
    const alreadyMounted =
      currentMount.pageUid === pageUid &&
      refs.panelHost &&
      document.contains(refs.panelHost) &&
      refs.panelHost.nextElementSibling === container;
    if (alreadyMounted && !force) return;
    unmountMain();

    const registry = await loadRegistry();

    refs.hiddenBlockEl = container;
    refs.panelHost = document.createElement("div");
    refs.panelHost.id = "dg-props-panel-host";
    container.parentElement!.insertBefore(refs.panelHost, container);
    render(
      h(PanelRoot, {
        pageUid,
        type,
        registry,
        findNativeBlock: blockDomContainer,
        ownsTitleRow: true,
      }),
      refs.panelHost,
    );

    if (CONFIG.actionsAtTitle) {
      const titleEl = document.querySelector(".roam-article .rm-title-display");
      if (titleEl) {
        refs.actionsHost = document.createElement("div");
        refs.actionsHost.id = "dg-props-actions";
        titleEl.parentElement!.insertBefore(refs.actionsHost, titleEl.nextSibling);
        refs.actionsCtx = {
          pageUid,
          pageTitle,
          nodeType: type.name,
          propertiesBlockUid: block.uid,
        };
        render(h(TitleActions, { ctx: refs.actionsCtx }), refs.actionsHost);
      }
    }
    currentMount = { pageUid };
  } finally {
    mounting = false;
  }
};

const mountSidebarWindow = async (
  { windowId, pageUid }: { windowId: string; pageUid: string },
  force: boolean,
): Promise<void> => {
  const mounted = sidebarMounts.get(windowId);
  const current =
    mounted &&
    mounted.host.isConnected &&
    mounted.host.nextElementSibling === mounted.container;
  if (current && !force) return;
  unmountSidebarWindow(windowId);

  const windowEl = sidebarWindowEl(windowId);
  const tagged = windowEl && taggedBlockIn(windowEl, CONFIG.propertiesTag);
  if (!tagged || (ruledOut.has(tagged) && !force)) return;

  const ctx = await pageContext(pageUid);
  const tree = ctx && (await pullTreeByUid(pageUid));
  const block = tree && findPropertiesBlock(tree).block;
  if (!ctx || !block) {
    ruledOut.add(tagged);
    return;
  }
  const registry = await loadRegistry();

  // Looked up after the reads: the window may have re-rendered or closed.
  const container = sidebarBlockContainer(windowEl, block.uid);
  if (!container || !container.isConnected) return; // a later pass will retry

  const host = document.createElement("div");
  host.className = "dgpp-sidebar-host";
  container.parentElement!.insertBefore(host, container);
  sidebarMounts.set(windowId, { host, container });
  render(
    h(PanelRoot, {
      pageUid,
      type: ctx.type,
      registry,
      findNativeBlock: (uid: string) => sidebarBlockContainer(windowEl, uid),
      ownsTitleRow: false,
    }),
    host,
  );
};

let mountingSidebar = false;

/** Idempotent pass over the right sidebar: drop panels whose window closed,
 *  mount one in every page window that needs it. */
export const mountSidebarWindows = async (force = false): Promise<void> => {
  if (!CONFIG.defaultOn || mountingSidebar) return;
  mountingSidebar = true;
  try {
    const windows = sidebarPageWindows();
    const open = new Set(windows.map((win) => win.windowId));
    for (const windowId of [...sidebarMounts.keys()])
      if (!open.has(windowId)) unmountSidebarWindow(windowId);
    for (const win of windows) await mountSidebarWindow(win, force);
  } finally {
    mountingSidebar = false;
  }
};
