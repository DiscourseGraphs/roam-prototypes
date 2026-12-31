/* The panel in right-sidebar page windows.
 *
 * The main article and a sidebar window can show the SAME page at once, so
 * the same block uid renders twice and each panel has to hide, reveal and
 * clean up its own copy. The DOM below mirrors what Roam renders (checked
 * live 2026-12-30): block inputs carry the uid as an id suffix, sidebar
 * windows are `#sidebar-window-<window-id>`. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act } from "react-dom/test-utils";
import { clearCaches } from "~/graph";
import { mountForCurrentPage, mountSidebarWindows, unmountAll } from "~/mount";

const w = window as any;

const PAGE = "expPage01";
const PROPS = "propsBlk1";
const OTHER_PAGE = "plainPg01";
const ISSUE = "issuePg01";
const ISSUE_PROPS = "propsBlk3";

const block = (uid: string, string: string, children: unknown[] = [], order = 0) => ({
  ":block/uid": uid,
  ":block/string": string,
  ":block/order": order,
  ":block/children": children,
});

const pages: Record<string, { title: string; children: unknown[] }> = {
  [PAGE]: {
    title: "@exp-modular science video",
    children: [
      block(PROPS, "🏷️ #.properties", [
        block("leadBlk01", "Lead:: [[Matt Akamatsu]]", [], 0),
        block("statBlk01", "Issue Status:: ", [], 1),
      ]),
    ],
  },
  [ISSUE]: {
    title: "@exp-with a button",
    children: [
      block(ISSUE_PROPS, "#.properties", [
        block("btnBlk001", "{{Convert this Issue…:SmartBlock:convertIssueButton:Icon=exchange}}"),
      ]),
    ],
  },
  [OTHER_PAGE]: {
    title: "Some plain page",
    children: [block("propsBlk2", "#.properties", [block("x1", "Lead:: ")])],
  },
  typePage1: {
    title: "discourse-graph/nodes/Experiment",
    children: [block("fmt", "Format", [block("fmtv", "@exp-{content}")])],
  },
};

let mainPage: string | null;
let sidebarWindows: Record<string, unknown>[];
let graphReads: number;

const outlineWindow = (pageUid: string, extra: Record<string, unknown> = {}) => ({
  type: "outline",
  "window-id": `sidebar-outline-${pageUid}`,
  "page-uid": pageUid,
  "collapsed?": false,
  ...extra,
});

const blockHtml = (idPrefix: string, propsUid: string) => `
  <div class="roam-block-container rm-block" data-page-links='[".properties"]'>
    <div class="rm-block-main"><div id="block-input-${idPrefix}-${propsUid}"></div></div>
  </div>`;

const renderMain = (pageUid: string, propsUid: string) => {
  document.querySelector(".roam-article")!.innerHTML = `
    <h1 class="rm-title-display">title</h1>
    <div class="rm-block-children">${blockHtml(`user-body-outline-${pageUid}`, propsUid)}</div>`;
};

const openSidebarWindow = (pageUid: string, propsUid: string | null) => {
  const win = outlineWindow(pageUid);
  sidebarWindows.push(win);
  const el = document.createElement("div");
  el.id = `sidebar-window-${win["window-id"]}`;
  el.className = "rm-sidebar-window";
  el.innerHTML = `<div class="rm-sidebar-outline"><div class="rm-block-children">${
    propsUid ? blockHtml(`sidebar-outline-${pageUid}`, propsUid) : ""
  }</div></div>`;
  document.querySelector(".sidebar-content")!.appendChild(el);
  return el;
};

const settle = async (run: () => Promise<void>) => {
  await act(async () => {
    await run();
    // PanelRoot loads its snapshot in an effect.
    await new Promise((res) => setTimeout(res, 20));
  });
};

const nativeIn = (root: Element) => root.querySelector<HTMLElement>(".rm-block")!;
const panelsIn = (root: Element) => root.querySelectorAll(".dgpp");
const article = () => document.querySelector(".roam-article")!;

beforeEach(() => {
  w.IS_REACT_ACT_ENVIRONMENT = true;
  mainPage = null;
  sidebarWindows = [];
  graphReads = 0;
  document.body.innerHTML = `
    <div class="roam-article"></div>
    <div id="right-sidebar"><div class="sidebar-content"></div></div>`;
  w.roamAlphaAPI = {
    data: {
      async: {
        q: async (query: string, param: string) => {
          graphReads++;
          if (query.includes("starts-with?"))
            return Object.entries(pages)
              .filter(([, p]) => p.title.startsWith(param))
              .map(([uid, p]) => [p.title, uid]);
          if (query.includes("[:node/title]"))
            return pages[param] ? [[{ ":node/title": pages[param].title }]] : [];
          return [];
        },
        pull: async (_pattern: string, [attr, value]: [string, string]) => {
          graphReads++;
          const page = attr === ":block/uid" ? pages[value] : undefined;
          return page
            ? { ":block/uid": value, ":node/title": page.title, ":block/children": page.children }
            : null;
        },
      },
    },
    ui: {
      mainWindow: { getOpenPageOrBlockUid: async () => mainPage },
      rightSidebar: { getWindows: () => sidebarWindows },
    },
  };
});

afterEach(() => {
  act(() => unmountAll());
  clearCaches();
  delete w.roamAlphaAPI;
  document.body.innerHTML = "";
});

describe("panel in right-sidebar windows", () => {
  it("renders the panel in place of the native block for a node page", async () => {
    const win = openSidebarWindow(PAGE, PROPS);
    await settle(() => mountSidebarWindows());
    expect(panelsIn(win)).toHaveLength(1);
    expect(win.textContent).toContain("Matt Akamatsu");
    expect(win.textContent).toContain("+ add issue status");
    expect(nativeIn(win).style.display).toBe("none");
  });

  it("does not mount a second panel on later passes", async () => {
    const win = openSidebarWindow(PAGE, PROPS);
    await settle(() => mountSidebarWindows());
    await settle(() => mountSidebarWindows());
    expect(panelsIn(win)).toHaveLength(1);
  });

  it("remounts when Roam re-creates the block's DOM", async () => {
    const win = openSidebarWindow(PAGE, PROPS);
    await settle(() => mountSidebarWindows());
    win.querySelector(".rm-block-children")!.innerHTML = blockHtml(
      `sidebar-outline-${PAGE}`,
      PROPS,
    );
    await settle(() => mountSidebarWindows());
    expect(panelsIn(win)).toHaveLength(1);
    expect(nativeIn(win).style.display).toBe("none");
  });

  it("keeps the main and sidebar panels for one page independent", async () => {
    mainPage = PAGE;
    renderMain(PAGE, PROPS);
    const win = openSidebarWindow(PAGE, PROPS);
    await settle(() => mountForCurrentPage());
    await settle(() => mountSidebarWindows());
    expect(panelsIn(article())).toHaveLength(1);
    expect(panelsIn(win)).toHaveLength(1);

    const toggle = Array.from(win.querySelectorAll<HTMLElement>(".dgpp-meta.link")).find((el) =>
      el.textContent!.includes("view as blocks"),
    )!;
    await act(async () => toggle.click());
    expect(nativeIn(win).style.display).toBe("");
    expect(nativeIn(article()).style.display).toBe("none");
  });

  it("survives the main window navigating to a page without a panel", async () => {
    mainPage = PAGE;
    renderMain(PAGE, PROPS);
    const win = openSidebarWindow(PAGE, PROPS);
    await settle(() => mountForCurrentPage());
    await settle(() => mountSidebarWindows());
    mainPage = null;
    await settle(() => mountForCurrentPage());
    expect(panelsIn(article())).toHaveLength(0);
    expect(panelsIn(win)).toHaveLength(1);
    expect(nativeIn(win).style.display).toBe("none");
  });

  it("stops watching the block once its window closes", async () => {
    let watches = 0;
    w.roamAlphaAPI.data.addPullWatch = () => watches++;
    w.roamAlphaAPI.data.removePullWatch = () => watches--;
    const win = openSidebarWindow(PAGE, PROPS);
    await settle(() => mountSidebarWindows());
    expect(watches).toBe(1);
    win.remove();
    sidebarWindows = [];
    await settle(() => mountSidebarWindows());
    expect(watches).toBe(0);
  });

  it("shows its own declared buttons, not the main window's title row", async () => {
    mainPage = PAGE;
    renderMain(PAGE, PROPS);
    const win = openSidebarWindow(ISSUE, ISSUE_PROPS);
    await settle(() => mountForCurrentPage());
    await settle(() => mountSidebarWindows());
    expect(win.querySelector(".dgpp .bp3-icon-exchange")).not.toBeNull();
    expect(win.textContent).toContain("Convert this Issue…");
    expect(article().textContent).not.toContain("Convert this Issue…");
  });

  it("does not clear the main window's buttons when a sidebar window opens", async () => {
    mainPage = ISSUE;
    renderMain(ISSUE, ISSUE_PROPS);
    openSidebarWindow(PAGE, PROPS);
    await settle(() => mountForCurrentPage());
    await settle(() => mountSidebarWindows());
    expect(article().textContent).toContain("Convert this Issue…");
  });

  it("clicks the native button in its own window", async () => {
    mainPage = ISSUE;
    renderMain(ISSUE, ISSUE_PROPS);
    const win = openSidebarWindow(ISSUE, ISSUE_PROPS);
    const clicked: string[] = [];
    for (const [name, root] of [["main", article()], ["sidebar", win]] as const) {
      const native = document.createElement("button");
      native.textContent = "Convert this Issue…";
      native.onclick = () => clicked.push(name);
      nativeIn(root).appendChild(native);
    }
    await settle(() => mountForCurrentPage());
    await settle(() => mountSidebarWindows());
    await act(async () => win.querySelector<HTMLElement>(".dgpp .dgpp-abtn")!.click());
    expect(clicked).toEqual(["sidebar"]);
  });

  it("leaves pages that are not discourse nodes alone", async () => {
    const win = openSidebarWindow(OTHER_PAGE, "propsBlk2");
    await settle(() => mountSidebarWindows());
    expect(panelsIn(win)).toHaveLength(0);
    expect(nativeIn(win).style.display).toBe("");
  });

  it("reads nothing from the graph when no window needs a panel", async () => {
    openSidebarWindow(OTHER_PAGE, null);
    openSidebarWindow(PAGE, PROPS);
    await settle(() => mountSidebarWindows());
    const afterMount = graphReads;
    await settle(() => mountSidebarWindows());
    expect(graphReads).toBe(afterMount);
  });

  it("stops asking the graph about a page it already ruled out", async () => {
    openSidebarWindow(OTHER_PAGE, "propsBlk2");
    await settle(() => mountSidebarWindows());
    const afterFirst = graphReads;
    await settle(() => mountSidebarWindows());
    expect(graphReads).toBe(afterFirst);
  });

  it("restores the native blocks everywhere on unload", async () => {
    mainPage = PAGE;
    renderMain(PAGE, PROPS);
    const win = openSidebarWindow(PAGE, PROPS);
    await settle(() => mountForCurrentPage());
    await settle(() => mountSidebarWindows());
    act(() => unmountAll());
    expect(document.querySelectorAll(".dgpp")).toHaveLength(0);
    expect(nativeIn(win).style.display).toBe("");
    expect(nativeIn(article()).style.display).toBe("");
  });

  it("does nothing on a Roam build without the sidebar API", async () => {
    openSidebarWindow(PAGE, PROPS);
    delete w.roamAlphaAPI.ui.rightSidebar;
    await expect(mountSidebarWindows()).resolves.toBeUndefined();
  });
});
