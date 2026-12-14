// mend/token-only — colours, font sizes and radii come only from var(--token)
// (the design tokens in src/styles/tokens.css). Keywords that carry no visual
// value (inherit, transparent, currentColor, none, 0) stay allowed, and 50% for
// true circles (docs/QUALITY.md §5). Colour literals are rejected in every
// declaration, shorthands included; custom properties (the tokens) are exempt.
import stylelint from "stylelint";

const ruleName = "mend/token-only";
const messages = stylelint.utils.ruleMessages(ruleName, {
  rejected: (prop, value) => `Expected a var(--token) for "${prop}", not "${value}"`,
});

const TOKENISED = /^(color|background(-color)?|border(-\w+)?-color|outline-color|fill|stroke|caret-color|text-decoration(-color)?|column-rule-color|font-size|border(-\w+)?-radius)$/i;
const OK = /^(var\(--[\w-]+\)|inherit|initial|unset|revert|transparent|currentColor|none|0)$/;
const RADIUS = /radius$/i;
const COLOUR = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i;
/** A raw length as the size in a `font` shorthand; a length after "/" is the line height. */
const FONT_SIZE = /(^|\s)\d*\.?\d+(px|rem|em|pt)(?=[\s/]|$)/i;

export default stylelint.createPlugin(ruleName, (primary) => {
  return (root, result) => {
    if (primary === false) return;
    root.walkDecls((decl) => {
      if (decl.prop.startsWith("--")) return;
      const value = decl.value.trim();
      const bad = TOKENISED.test(decl.prop)
        ? !OK.test(value) && !(RADIUS.test(decl.prop) && value === "50%")
        : COLOUR.test(value) || (/^font$/i.test(decl.prop) && FONT_SIZE.test(value));
      if (bad) stylelint.utils.report({ message: messages.rejected(decl.prop, decl.value), node: decl, result, ruleName });
    });
  };
});
