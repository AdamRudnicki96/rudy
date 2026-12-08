import { describe, expect, it } from "vite-plus/test";

import { carryTranslations, isRebrandedPath, rebrandLine, rebrandText } from "./rebrand.ts";

describe("rebrandLine", () => {
  it("renames the product and its tunnel", () => {
    expect(rebrandLine("Restart T3 Code, then open T3 Connect.")).toBe(
      "Restart Rudy, then open Rudy Connect.",
    );
  });

  it("keeps upstream identifiers and other T3 products", () => {
    const line = "Set T3CODE_HOME, run `t3 connect`, and link your T3 Chat account.";
    expect(rebrandLine(line)).toBe(line);
  });

  it("keeps lines that compare Rudy with T3 Code", () => {
    const line = "Separate profiles are what let Rudy and T3 Code run at the same time.";
    expect(rebrandLine(line)).toBe(line);
  });

  it("keeps the Codex client originator", () => {
    const line = 'const CODEX_CLIENT_NAME = "T3 Code";';
    expect(rebrandLine(line)).toBe(line);
  });
});

describe("rebrandText", () => {
  it("keeps troubleshooting headings that upstream clients link to", () => {
    const text = "## T3 Connect returned an error\nT3 Connect said no.";
    expect(rebrandText(text, "docs/user/t3-connect-troubleshooting.md")).toBe(
      "## T3 Connect returned an error\nRudy Connect said no.",
    );
  });

  it("keeps legacy profile names only where user data is migrated", () => {
    const line = 'path.join(directory, "T3 Code (Alpha)")';
    expect(rebrandText(line, "apps/desktop/src/app/DesktopUserData.test.ts")).toBe(line);
    expect(rebrandText('"productName": "T3 Code (Beta)"', "apps/desktop/package.json")).toBe(
      '"productName": "Rudy (Beta)"',
    );
  });
});

describe("isRebrandedPath", () => {
  it("skips vendored code, legal pages and catalogs", () => {
    expect(isRebrandedPath(".repos/effect/README.md")).toBe(false);
    expect(isRebrandedPath("apps/marketing/src/pages/privacy-policy.astro")).toBe(false);
    expect(isRebrandedPath("apps/web/src/i18n/translations/de.json")).toBe(false);
    expect(isRebrandedPath("apps/web/src/components/ChatView.tsx")).toBe(true);
  });
});

describe("carryTranslations", () => {
  it("moves a translation to the key of its renamed English text", () => {
    const { catalog, filled } = carryTranslations({
      english: { new: "Open Rudy" },
      locale: { new: "Open Rudy" },
      sources: [{ english: { old: "Open T3 Code" }, locale: { old: "T3 Code öffnen" } }],
    });
    expect(catalog).toEqual({ new: "Rudy öffnen" });
    expect(filled).toBe(1);
  });

  it("prefers an exact key from an earlier source and keeps existing translations", () => {
    const { catalog } = carryTranslations({
      english: { a: "Save", b: "Quit" },
      locale: { a: "Speichern", b: "Quit" },
      sources: [
        { english: { b: "Quit" }, locale: { b: "Beenden" } },
        { english: { a: "Save", b: "Quit" }, locale: { a: "Sichern", b: "Verlassen" } },
      ],
    });
    expect(catalog).toEqual({ a: "Speichern", b: "Beenden" });
  });

  it("renames product names inside message trees", () => {
    const { catalog } = carryTranslations({
      english: { new: ["Rudy on ", ["machine"]] },
      locale: {},
      sources: [
        {
          english: { old: ["T3 Code on ", ["machine"]] },
          locale: { old: ["T3 Code auf ", ["machine"]] },
        },
      ],
    });
    expect(catalog).toEqual({ new: ["Rudy auf ", ["machine"]] });
  });
});
