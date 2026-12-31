/* DOM-only helpers shared by the panel UI and the mount machinery. */

import type * as ReactDOMType from "react-dom";
import ReactDOM from "react-dom";

/** Module-scoped mutable handles shared across ui/actions/mount. */
export const refs: {
  hiddenBlockEl: HTMLElement | null;
  panelHost: HTMLElement | null;
  actionsHost: HTMLElement | null;
  actionsCtx: {
    pageUid: string;
    pageTitle: string;
    nodeType: string;
    propertiesBlockUid: string;
  } | null;
} = {
  hiddenBlockEl: null,
  panelHost: null,
  actionsHost: null,
  actionsCtx: null,
};

// Places a page's own block can render a second time.
const COPIES =
  ".rm-reference-main, .rm-inline-references, .rm-embed-container, .rm-query, .rm-block-ref";

export const blockDomContainer = (uid: string): HTMLElement | null => {
  // The properties block can also render inside query results, linked
  // references, or embeds — prefer the main-article copy (after a reload
  // the reference copies sometimes render first).
  const candidates = Array.from(
    document.querySelectorAll(`.roam-article div[id$="${uid}"]`),
  );
  const input = candidates.find((el) => !el.closest(COPIES)) || candidates[0] || null;
  return input ? (input.closest(".rm-block") as HTMLElement | null) : null;
};

/** The DOM of one right-sidebar window, by the id getWindows() reports. */
export const sidebarWindowEl = (windowId: string): HTMLElement | null =>
  document.getElementById(`sidebar-window-${windowId}`);

/** A block's own copy inside one sidebar window. No fallback to embedded or
 *  referenced copies: those belong to another page's outline. */
export const sidebarBlockContainer = (
  windowEl: HTMLElement,
  uid: string,
): HTMLElement | null => {
  const input = Array.from(
    windowEl.querySelectorAll(`.rm-sidebar-outline div[id$="${uid}"]`),
  ).find((el) => !el.closest(COPIES));
  return input ? (input.closest(".rm-block") as HTMLElement | null) : null;
};

/**
 * Whether a sidebar window shows a block tagged with the properties page —
 * Roam stamps every block's page links on its container. This is only a
 * cheap gate so that windows without one never cost a graph read; the graph
 * still decides which block it is.
 */
export const taggedBlockIn = (windowEl: HTMLElement, tag: string): Element | null =>
  Array.from(
    windowEl.querySelectorAll(`.rm-sidebar-outline .rm-block[data-page-links*='"${tag}"']`),
  ).find((el) => !el.closest(COPIES)) || null;

/** Unmount a React host and take it out of the document. */
export const removeHost = (el: Element): void => {
  try {
    (ReactDOM as typeof ReactDOMType & {
      unmountComponentAtNode: (el: Element) => void;
    }).unmountComponentAtNode(el);
  } catch (e) {
    /* not a react root; fine */
  }
  el.remove();
};

/**
 * Remove EVERY main-window panel/actions host in the document, tracked or not. A Roam
 * re-render can detach and recreate block DOM around a mounted host,
 * orphaning it from our tracking — sweeping by id makes mounting
 * idempotent no matter what survived the re-render.
 */
export const removeStrayHosts = (): void => {
  for (const el of Array.from(
    document.querySelectorAll("#dg-props-panel-host, #dg-props-actions"),
  ))
    removeHost(el);
};
