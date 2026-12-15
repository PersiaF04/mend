import * as bar from "./bar.mjs";
import { VISIBLE, pass } from "./checks.mjs";

/** Computed-style audits: type families and sizes on the scale, corner radii from the tokens. */
export const styleChecks = [
  { id: "type", run: async ({ page }) => {
    const { families, sizes } = await page.evaluate(`(() => { const vis = ${VISIBLE}, families = {}, sizes = {};
      for (const el of document.querySelectorAll("body *")) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || !vis(el)) continue;
        const s = getComputedStyle(el), f = s.fontFamily.split(",")[0].replace(/["']/g, "").trim();
        families[f] = el.tagName.toLowerCase(); sizes[parseFloat(s.fontSize)] = el.tagName.toLowerCase() + (el.className ? "." + String(el.className).split(" ")[0] : "");
      } return { families, sizes }; })()`);
    const notes = [];
    const fams = Object.keys(families), px = Object.keys(sizes).map(Number).sort((a, b) => a - b);
    if (fams.length > bar.maxFamilies) notes.push(`${fams.length} font families: ${fams.join(", ")}`);
    if (px.length > bar.maxSizes) notes.push(`${px.length} font sizes: ${px.join(", ")}px`);
    for (const p of px) if (!bar.typeScale.some((t) => Math.abs(t - p) <= 0.5)) notes.push(`${p}px off the scale (${sizes[p]})`);
    return pass(notes);
  } },

  { id: "radii", run: async ({ page }) => {
    const seen = await page.evaluate(`(() => { const vis = ${VISIBLE}, seen = {};
      for (const el of document.querySelectorAll("body *")) {
        if (!vis(el)) continue; const s = getComputedStyle(el);
        for (const c of ["TopLeft", "TopRight", "BottomRight", "BottomLeft"]) {
          const v = s["border" + c + "Radius"]; if (v && v !== "0px")
            seen[v] = el.tagName.toLowerCase() + (el.className ? "." + String(el.className).split(" ")[0] : ""); }
      } return seen; })()`);
    return pass(Object.entries(seen).filter(([v]) => !bar.radii.includes(v)).map(([v, el]) => `radius ${v} not a token (${el})`));
  } },
  { id: "mend bar", run: async ({ page }) => {
    const notes = await page.evaluate(`(() => {
      const notes = [], seen = {};
      for (const el of document.querySelectorAll("body *")) {
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        const f = getComputedStyle(el).fontFamily.split(",")[0].replace(/["']/g, "").trim();
        seen[f] = (seen[f] || 0) + 1;
      }
      const main = Object.entries(seen).sort((a, b) => b[1] - a[1])[0];
      if (main && !/^Instrument Sans/.test(main[0])) notes.push('body type is "' + main[0] + '", want Instrument Sans');
      const logo = document.querySelector('a[aria-label="Mend home"], a.logo, .logo');
      if (logo && !logo.querySelector("svg")) notes.push("the logo lost its stitch mark");
      return notes; })()`);
    return pass(notes);
  } },
];
