// @vitest-environment node
import { fileURLToPath } from "node:url";
import stylelint from "stylelint";
import { describe, expect, it } from "vitest";

const config = {
  plugins: [fileURLToPath(new URL("../../stylelint/token-only.mjs", import.meta.url))],
  rules: { "mend/token-only": true },
};
const errors = async (code: string) => (await stylelint.lint({ code, config })).results[0].warnings.map((w) => w.text);

describe("mend/token-only", () => {
  it.each([
    "a { border: 1px solid #e5e5e5; }",
    "a { box-shadow: 0 0 0 3px rgba(0, 0, 0, 0.2); }",
    "a { outline: 2px solid hsl(200 50% 50%); }",
    "a { background: linear-gradient(#fff, var(--bg)); }",
    "a { font: 700 22px/1.2 var(--sans); }",
    "a { color: red; }",
    "a { text-decoration: underline #fff; }",
    "a { border-radius: 12px; }",
  ])("rejects %s", async (code) => {
    expect(await errors(code)).toHaveLength(1);
  });

  it.each([
    "a { border: 1px solid var(--line); }",
    "a { font: 800 var(--fs-3xl)/1.1 var(--sans); }",
    "a { font: 600 var(--fs-sm)/1.5rem var(--sans); }",
    "a { border-radius: 50%; }",
    "a { box-shadow: 0 0 0 3px var(--focus); }",
    "a { text-decoration: underline; text-decoration-color: var(--thread); }",
    ":root { --ink: #111; --focus: rgba(0, 0, 0, 0.2); }",
  ])("allows %s", async (code) => {
    expect(await errors(code)).toEqual([]);
  });
});
