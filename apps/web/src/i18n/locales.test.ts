import { describe, expect, it } from "vite-plus/test";

import { resolveWebLocaleSelection } from "./locales";

describe("resolveWebLocaleSelection", () => {
  it.each([
    ["system", ["zh-TW", "en-GB"]],
    ["de", ["en-US"]],
  ] as const)("%s with browser languages %j resolves to English", (language, browserLocales) => {
    expect(resolveWebLocaleSelection(language, browserLocales)).toEqual({
      catalogLocale: "en",
      formattingLocale: undefined,
    });
  });

  it("system ignores non-English desktop OS languages", () => {
    const pinned = ["en-US", "fr-FR", "fr"];
    expect(resolveWebLocaleSelection("system", pinned, ["fr-FR", "fr"])).toEqual({
      catalogLocale: "en",
      formattingLocale: undefined,
    });
    expect(resolveWebLocaleSelection("system", pinned, [])).toEqual({
      catalogLocale: "en",
      formattingLocale: undefined,
    });
    expect(resolveWebLocaleSelection("de", pinned, ["fr-FR"])).toEqual({
      catalogLocale: "en",
      formattingLocale: undefined,
    });
  });
});
