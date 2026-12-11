import { defineRule, type ESTree } from "@oxlint/plugins";

const MOTION_UTILITY =
  /^(?:transition(?:-.+)?|duration-.+|ease-.+|delay-.+|(?:visible-)?animate-.+|\[(?:transition|animation)(?:-[a-z-]+)?:.+\])$/u;
const STILL_UTILITY = new Set(["transition-none", "animate-none"]);
const ENTRY_EXIT_VARIANTS = new Set(["starting", "data-starting-style", "data-ending-style"]);
// A whole string that is one bare word is usually not a class list ("transition" as a
// prop name, "ease-in-out" as a WAAPI easing), so only unmistakable classes count there.
const STANDALONE_CLASS =
  /^(?:transition-(?:colors|opacity|transform|all|shadow|\[.+\])|duration-\d+|animate-[a-z-]+)$/u;

function parseClass(token: string) {
  const variants: string[] = [];
  let depth = 0;
  let start = 0;
  for (let index = 0; index < token.length; index++) {
    const character = token[index];
    if (character === "[" || character === "(") {
      depth++;
    } else if (character === "]" || character === ")") {
      depth--;
    } else if (character === ":" && depth === 0) {
      variants.push(token.slice(start, index));
      start = index + 1;
    }
  }
  return { variants, utility: token.slice(start).replace(/^!|!$/gu, "") };
}

function offenders(text: string) {
  const tokens = text.split(/\s+/u).filter(Boolean);
  const standalone = tokens.length === 1;
  const found: string[] = [];
  for (const token of tokens) {
    const { variants, utility } = parseClass(token);
    if (variants.includes("motion-safe")) {
      continue;
    }
    // The autofill hack keeps Chromium's autofill background from showing; it never moves.
    if (utility.includes("5000000s")) {
      continue;
    }
    if (variants.some((variant) => ENTRY_EXIT_VARIANTS.has(variant))) {
      found.push(token);
      continue;
    }
    if (!MOTION_UTILITY.test(utility) || STILL_UTILITY.has(utility)) {
      continue;
    }
    if (standalone && variants.length === 0 && !STANDALONE_CLASS.test(utility)) {
      continue;
    }
    found.push(token);
  }
  return found;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Keep the interface still: animation and transition classes need motion-safe, and only indicators may use it.",
    },
  },
  create(context) {
    const check = (node: ESTree.Node, text: string) => {
      for (const token of offenders(text)) {
        context.report({
          node,
          message: `${token} animates the interface. Rudy does not animate its UI; an activity indicator that must move goes behind motion-safe: so it stops when the OS asks for reduced motion.`,
        });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") {
          check(node, node.value);
        }
      },
      TemplateLiteral(node) {
        for (const part of node.quasis) {
          check(node, part.value.cooked ?? part.value.raw);
        }
      },
    };
  },
});
