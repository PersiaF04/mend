// mend/token-only — colours, font sizes and radii come only from var(--token)
// (the design tokens in src/styles/tokens.css). Keywords that carry no visual
// value (inherit, transparent, currentColor, none, 0) stay allowed.
import stylelint from "stylelint";

const ruleName = "mend/token-only";
const messages = stylelint.utils.ruleMessages(ruleName, {
  rejected: (prop, value) => `Expected a var(--token) for "${prop}", not "${value}"`,
});

const TOKENISED = /^(color|background(-color)?|border(-\w+)?-color|outline-color|fill|stroke|caret-color|text-decoration(-color)?|column-rule-color|font-size|border(-\w+)?-radius)$/i;
const OK = /^(var\(--[\w-]+\)|inherit|initial|unset|revert|transparent|currentColor|none|0)$/;

export default stylelint.createPlugin(ruleName, (primary) => {
  return (root, result) => {
    if (primary === false) return;
    root.walkDecls((decl) => {
      if (!TOKENISED.test(decl.prop)) return;
      if (OK.test(decl.value.trim())) return;
      stylelint.utils.report({ message: messages.rejected(decl.prop, decl.value), node: decl, result, ruleName });
    });
  };
});
