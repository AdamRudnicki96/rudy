import { describe, expect, it } from "vite-plus/test";

import { shouldIncludeEditContextMenuItems } from "./editContextMenu.ts";

const flags = {
  canCut: false,
  canCopy: false,
  canPaste: false,
};

describe("shouldIncludeEditContextMenuItems", () => {
  it("skips the edit menu when the page can only select all", () => {
    expect(
      shouldIncludeEditContextMenuItems({
        isBrowserContents: false,
        isEditable: false,
        editFlags: flags,
      }),
    ).toBe(false);
  });

  it("keeps the edit menu for a text field", () => {
    expect(
      shouldIncludeEditContextMenuItems({
        isBrowserContents: false,
        isEditable: true,
        editFlags: flags,
      }),
    ).toBe(true);
  });

  it("keeps the edit menu when text is selected", () => {
    expect(
      shouldIncludeEditContextMenuItems({
        isBrowserContents: false,
        isEditable: false,
        editFlags: { ...flags, canCopy: true },
      }),
    ).toBe(true);
  });

  it("keeps the edit menu for a browser preview", () => {
    expect(
      shouldIncludeEditContextMenuItems({
        isBrowserContents: true,
        isEditable: false,
        editFlags: flags,
      }),
    ).toBe(true);
  });
});
