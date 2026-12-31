/* Buttons declared in the properties block reach the title actions row
 * through a small store that PanelRoot feeds and TitleActions subscribes to.
 * The two are separate React roots, so nothing orders the store's first
 * write after the row's subscription. */
import React from "react";
import ReactDOM from "react-dom";
import { act } from "react-dom/test-utils";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setContentButtons, TitleActions } from "~/ui";

const button = (uid: string, label: string, icon: string | null = null) => ({
  type: "button" as const,
  uid,
  label,
  workflow: "someWorkflow",
  icon,
});

let host: HTMLElement;
const renderRow = () =>
  (ReactDOM as any).render(React.createElement(TitleActions, { ctx: { pageUid: "p" } }), host);

beforeEach(() => {
  (window as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(() => {
  act(() => {
    (ReactDOM as any).unmountComponentAtNode(host);
    setContentButtons([]);
  });
  host.remove();
});

describe("content-declared buttons in the title row", () => {
  it("shows a button with its declared icon", () => {
    act(() => renderRow());
    act(() => setContentButtons([button("b1", "Convert this Issue…", "exchange")]));
    expect(host.textContent).toContain("Convert this Issue…");
    expect(host.querySelector(".bp3-icon-exchange")).not.toBeNull();
  });

  it("shows buttons that arrive after the row renders but before it subscribes", () => {
    act(() => {
      renderRow(); // passive effects (the subscription) run when act() exits
      setContentButtons([button("b1", "Convert this Issue…")]);
    });
    expect(host.textContent).toContain("Convert this Issue…");
  });

  it("drops a button once its block is gone", () => {
    act(() => renderRow());
    act(() => setContentButtons([button("b1", "Convert this Issue…")]));
    act(() => setContentButtons([]));
    expect(host.textContent).not.toContain("Convert this Issue…");
  });
});
