import { userEvent } from "vite-plus/test/browser";
import { expect, it, vi } from "vite-plus/test";
import {
  dismissContextMenu,
  isContextMenuOpen,
  showContextMenuFallback,
} from "./contextMenuFallback";
import { contextMenuSourceOf } from "./contextMenuSource";

const items = [
  { id: "heading", label: "Thread actions", header: true },
  { id: "disabled", label: "Unavailable", disabled: true },
  { id: "rename", label: "Rename" },
  { id: "pin", label: "Pinned", checked: true, separatorBefore: true },
  {
    id: "copy",
    label: "Copy",
    children: [
      { id: "copy-unavailable", label: "Unavailable copy", disabled: true },
      { id: "path", label: "Path" },
      { id: "branch", label: "Branch" },
    ],
  },
];

function setup() {
  const origin = document.createElement("button");
  origin.textContent = "Selected thread";
  document.body.append(origin);
  origin.focus();
  return {
    origin,
    [Symbol.dispose]() {
      dismissContextMenu();
      origin.remove();
    },
  };
}

function press(key: string, shiftKey = false) {
  const event = new KeyboardEvent("keydown", { key, shiftKey, bubbles: true, cancelable: true });
  document.activeElement!.dispatchEvent(event);
  return event;
}

const label = () => document.activeElement?.textContent;

it("opens and cancels one submenu level at a time, then returns to the thread", async () => {
  using fixture = setup();
  const result = showContextMenuFallback(items);
  press("End");
  const parent = document.activeElement;
  press("ArrowRight");
  expect(label()).toBe("Path");
  press("ArrowLeft");
  expect(document.activeElement).toBe(parent);
  press("Enter");
  expect(label()).toBe("Path");
  press("Escape");
  expect(document.activeElement).toBe(parent);
  expect(isContextMenuOpen()).toBe(true);
  press("Escape");
  expect(document.activeElement).toBe(fixture.origin);
  await expect(result).resolves.toBeNull();
});

it("activates the focused action with Space or Enter", async () => {
  using _fixture = setup();
  const first = showContextMenuFallback(items);
  press(" ");
  await expect(first).resolves.toBe("rename");
  const second = showContextMenuFallback(items);
  press("Enter");
  await expect(second).resolves.toBe("rename");
});

it("marks its opener and swallows the click that dismisses it", async () => {
  using fixture = setup();
  const page = document.createElement("button");
  page.textContent = "Elsewhere";
  let pageClicks = 0;
  page.addEventListener("click", () => pageClicks++);
  document.body.append(page);
  let result: Promise<string | null> | undefined;
  fixture.origin.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    result = showContextMenuFallback(items, { x: 0, y: 0 }, contextMenuSourceOf(event));
  });

  await userEvent.click(fixture.origin, { button: "right" });
  expect(fixture.origin.hasAttribute("data-context-menu-hover")).toBe(true);

  // The opening gesture cannot dismiss its own menu, so retry until a press outside lands.
  await vi.waitFor(async () => {
    await userEvent.click(page, { force: true });
    expect(isContextMenuOpen()).toBe(false);
  });
  await expect(result).resolves.toBeNull();
  expect(fixture.origin.hasAttribute("data-context-menu-hover")).toBe(false);
  expect(pageClicks).toBe(0);
  await userEvent.click(page);
  expect(pageClicks).toBe(1);
  page.remove();
});

it("holds the hover and focus of the page beneath it, inside shadow roots too", async () => {
  using _fixture = setup();
  const host = document.createElement("div");
  const row = document.createElement("button");
  host.attachShadow({ mode: "open" }).append(row);
  document.body.append(host);
  row.focus();
  let result: Promise<string | null> | undefined;
  // Like the file tree, the handler sits outside the shadow root that holds the row.
  host.addEventListener("contextmenu", (event) => {
    event.preventDefault();
    result = showContextMenuFallback(items, { x: 0, y: 0 }, contextMenuSourceOf(event));
  });

  row.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true }),
  );
  expect(document.activeElement?.closest('[data-context-menu="true"]')).not.toBeNull();
  for (const element of [row, host, document.body]) {
    expect(element.hasAttribute("data-context-menu-hover")).toBe(true);
    expect(element.hasAttribute("data-context-menu-focus-within")).toBe(true);
  }
  expect(row.hasAttribute("data-context-menu-focus")).toBe(true);

  press("Escape");
  await expect(result).resolves.toBeNull();
  expect(host.shadowRoot?.activeElement).toBe(row);
  for (const element of [row, host, document.body]) {
    expect(element.hasAttribute("data-context-menu-hover")).toBe(false);
    expect(element.hasAttribute("data-context-menu-focus-within")).toBe(false);
  }
  expect(row.hasAttribute("data-context-menu-focus")).toBe(false);
  host.remove();
});
