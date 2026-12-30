import { readAloudText } from "@t3tools/shared/read-aloud";
import { Engine } from "speech-rule-engine/mjs/common/engine.js";
import { expect, it, vi } from "vite-plus/test";

const settings = vi.hoisted(() => ({ mathRenderingEnabled: true }));
vi.mock("../hooks/useSettings", () => ({ getClientSettings: () => settings }));

import { prepareReadAloudMath } from "./readAloudMath";

it("reads rendered formulas the way screen readers say them, and TeX when math shows as text", async () => {
  using _settings = {
    [Symbol.dispose]: () => {
      settings.mathRenderingEnabled = true;
    },
  };
  const markdown =
    "The loss is $x^2 + y^2$ over $n$ samples.\n\n$$\n\\frac{a}{b}\n$$\n\nPrices stay $5 and $10.";
  using request = vi.spyOn(XMLHttpRequest.prototype, "open");
  const speakMath = await prepareReadAloudMath(markdown);
  // The bundled rules must win over the engine's CDN download.
  expect(request).not.toHaveBeenCalled();
  expect(readAloudText(markdown, true, { math: speakMath })).toBe(
    "The loss is x squared plus y squared over n samples.\na over b.\nPrices stay $5 and $10.",
  );

  settings.mathRenderingEnabled = false;
  expect(await prepareReadAloudMath(markdown)).toBeUndefined();
  expect(readAloudText(markdown, true)).toContain("$x^2 + y^2$");
});

it("serializes overlapping math reads on the shared engine singleton", async () => {
  await prepareReadAloudMath("$x$");
  const engine = Engine.getInstance();
  const originalLoader = engine.customLoader;
  if (typeof originalLoader !== "function") throw new Error("Expected the bundled rule loader.");
  let inFlight = 0;
  let maxInFlight = 0;

  const wrapLoader = (loader: (name: string) => Promise<string>) => async (name: string) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      return await loader(name);
    } finally {
      inFlight--;
    }
  };

  engine.customLoader = wrapLoader(originalLoader);
  try {
    const [speakFirst, speakSecond] = await Promise.all([
      prepareReadAloudMath("$x^2$")!,
      prepareReadAloudMath("$y^2$")!,
    ]);
    expect(maxInFlight).toBeLessThanOrEqual(1);
    expect(readAloudText("$x^2$", true, { math: speakFirst })).toBe("x squared.");
    expect(readAloudText("$y^2$", true, { math: speakSecond })).toBe("y squared.");
  } finally {
    engine.customLoader = originalLoader;
  }
});
