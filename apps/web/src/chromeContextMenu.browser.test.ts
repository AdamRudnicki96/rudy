import { expect, it } from "vite-plus/test";

import { installChromeContextMenuGuard } from "./chromeContextMenu";

function dispatchContextMenu(target: Element, clientX = 4, clientY = 4) {
  const event = new MouseEvent("contextmenu", {
    bubbles: true,
    cancelable: true,
    composed: true,
    clientX,
    clientY,
    view: window,
  });
  target.dispatchEvent(event);
  return event;
}

function mount(node: Node) {
  const uninstall = installChromeContextMenuGuard(document);
  document.body.append(node);
  return {
    [Symbol.dispose]() {
      uninstall();
      node.parentNode?.removeChild(node);
      document.getSelection()?.removeAllRanges();
    },
  };
}

it("cancels the context menu on empty chrome", () => {
  const empty = document.createElement("div");
  using _mounted = mount(empty);
  expect(dispatchContextMenu(empty).defaultPrevented).toBe(true);
});

it("leaves the context menu on a text field", () => {
  const field = document.createElement("textarea");
  using _mounted = mount(field);
  expect(dispatchContextMenu(field).defaultPrevented).toBe(false);
});

it("leaves the context menu on a read-only field and cancels a disabled one", () => {
  const readOnly = document.createElement("input");
  readOnly.readOnly = true;
  const disabled = document.createElement("input");
  disabled.disabled = true;
  const host = document.createElement("div");
  host.append(readOnly, disabled);
  using _mounted = mount(host);
  expect(dispatchContextMenu(readOnly).defaultPrevented).toBe(false);
  expect(dispatchContextMenu(disabled).defaultPrevented).toBe(true);
});

it("leaves the context menu inside an editor, including a field in a shadow root", () => {
  const editor = document.createElement("div");
  editor.contentEditable = "true";
  const text = document.createElement("span");
  text.textContent = "draft";
  editor.append(text);
  const host = document.createElement("div");
  const input = document.createElement("input");
  host.attachShadow({ mode: "open" }).append(input);
  const page = document.createElement("div");
  page.append(editor, host);
  using _mounted = mount(page);
  expect(dispatchContextMenu(text).defaultPrevented).toBe(false);
  expect(dispatchContextMenu(input).defaultPrevented).toBe(false);
});

it("leaves the context menu on a link or image", () => {
  const link = document.createElement("a");
  link.href = "https://example.com";
  link.textContent = "Example";
  const image = document.createElement("img");
  const page = document.createElement("div");
  page.append(link, image);
  using _mounted = mount(page);
  expect(dispatchContextMenu(link).defaultPrevented).toBe(false);
  expect(dispatchContextMenu(image).defaultPrevented).toBe(false);
});

it("lets a control handle the menu before cancelling empty chrome", () => {
  const row = document.createElement("button");
  row.textContent = "Thread";
  let sawCancelled = true;
  row.addEventListener("contextmenu", (event) => {
    sawCancelled = event.defaultPrevented;
    event.preventDefault();
  });
  using _mounted = mount(row);
  expect(dispatchContextMenu(row).defaultPrevented).toBe(true);
  expect(sawCancelled).toBe(false);
});

it("leaves the context menu on the selected text and cancels the chrome beside it", () => {
  const text = document.createElement("p");
  text.textContent = "selected words";
  text.style.cssText = "position:fixed;top:0;left:0;margin:0";
  const empty = document.createElement("div");
  empty.style.cssText = "position:fixed;top:160px;left:0;width:80px;height:40px";
  const page = document.createElement("div");
  page.append(text, empty);
  using _mounted = mount(page);
  const range = document.createRange();
  range.selectNodeContents(text);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  const rect = range.getBoundingClientRect();
  expect(rect.width).toBeGreaterThan(0);
  expect(
    dispatchContextMenu(text, rect.left + rect.width / 2, rect.top + rect.height / 2)
      .defaultPrevented,
  ).toBe(false);
  expect(dispatchContextMenu(empty, 8, 170).defaultPrevented).toBe(true);
});
