import { assert, describe } from "@effect/vitest";

import { createOxlintRuleHarness } from "../test/utils.ts";

const rule = createOxlintRuleHarness("t3code/require-motion-safe", {
  filename: "fixture.tsx",
});

describe("t3code/require-motion-safe", () => {
  rule.valid(
    "allows indicators behind motion-safe",
    `const el = <Spinner className="size-4 motion-safe:animate-spin motion-safe:transition-transform" />;`,
  );

  rule.valid(
    "allows utilities that stop motion",
    `const el = <div className="transition-none animate-none motion-reduce:transition-none" />;`,
  );

  rule.valid(
    "allows the autofill background hack",
    `const el = <input className="w-full [transition:background-color_5000000s_ease-in-out_0s]" />;`,
  );

  rule.valid(
    "ignores lone words that are not class lists",
    `const keys = ["transform", "transition"]; const easing = "ease-in-out"; style.removeProperty("transition-property");`,
  );

  rule.invalid(
    "reports a hover fade",
    `const el = <button className="text-muted-foreground transition-colors duration-150 hover:text-foreground" />;`,
    (output) => {
      assert.match(output, /transition-colors animates the interface/);
    },
  );

  rule.invalid(
    "reports enter and exit styles",
    `const el = <div className={cn("opacity-100", "data-starting-style:opacity-0")} />;`,
    (output) => {
      assert.match(output, /data-starting-style:opacity-0 animates the interface/);
    },
  );

  rule.invalid(
    "reports an ungated animation in a template",
    "const el = <div className={`size-2 ${tone} animate-ping`} />;",
    (output) => {
      assert.match(output, /animate-ping animates the interface/);
    },
  );
});
