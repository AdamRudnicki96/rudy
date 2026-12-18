import { describe, expect, it } from "vite-plus/test";

import { resolveCopyReferenceSurface } from "./useActiveCopyReferenceTarget";

const browserSurface = {
  id: "browser:tab-1" as const,
  kind: "preview" as const,
  resourceId: "tab-1",
};

const previewFile = {
  id: "file:src/app.ts" as const,
  kind: "file" as const,
  relativePath: "src/app.ts",
  revealLine: 12,
  revealRequestId: 3,
};

describe("resolveCopyReferenceSurface", () => {
  it("prefers the right panel, then the preview pane, then the left panel", () => {
    expect(
      resolveCopyReferenceSurface({
        rightPanelSurface: browserSurface,
        previewSurface: previewFile,
        leftPanel: { isOpen: true, activeView: "files" },
      }),
    ).toEqual(browserSurface);

    expect(
      resolveCopyReferenceSurface({
        rightPanelSurface: null,
        previewSurface: previewFile,
        leftPanel: { isOpen: true, activeView: "files" },
      }),
    ).toMatchObject({
      id: "file:src/app.ts",
      kind: "file",
      relativePath: "src/app.ts",
      revealLine: 12,
    });

    expect(
      resolveCopyReferenceSurface({
        rightPanelSurface: null,
        previewSurface: null,
        leftPanel: { isOpen: true, activeView: "files" },
      }),
    ).toEqual({ id: "files", kind: "files" });

    expect(
      resolveCopyReferenceSurface({
        rightPanelSurface: null,
        previewSurface: null,
        leftPanel: { isOpen: true, activeView: "diff" },
      }),
    ).toEqual({ id: "diff", kind: "diff" });

    expect(
      resolveCopyReferenceSurface({
        rightPanelSurface: null,
        previewSurface: null,
        leftPanel: { isOpen: false, activeView: "diff" },
      }),
    ).toBeNull();
  });
});
