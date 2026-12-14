import { AxeBuilder } from "@axe-core/playwright";
import * as bar from "./bar.mjs";
import { styleChecks } from "./style.mjs";
import { motionChecks } from "./motion.mjs";

/** In-page helper: elements a person can see. */
export const VISIBLE = `(el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.opacity !== "0" && r.right > 0 && r.bottom > -scrollY; }`;

export const pass = (notes = []) => ({ ok: notes.length === 0, notes });

/** Each check gets { page, vp, errors, boxes, next } and returns { ok, notes }. Order = table columns. */
export const checks = [
  { id: "console", run: ({ errors }) => pass(errors.map((e) => `console error: ${e}`)) },

  { id: "no h-scroll", run: async ({ page }) => {
    const [sw, iw] = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    return pass(sw > iw ? [`scrollWidth ${sw} > innerWidth ${iw}`] : []);
  } },

  { id: "1 primary", run: async ({ page }) => {
    const found = await page.evaluate(`(() => { const vis = ${VISIBLE};
      return [...document.querySelectorAll(".btn.primary, [data-primary]")].filter(vis).map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.innerText.trim(), above: r.top >= 0 && r.bottom <= innerHeight }; }); })()`);
    if (found.length !== 1) return pass([`${found.length} primary buttons (${found.map((f) => `"${f.text}"`).join(", ")}); want exactly 1`]);
    return pass(found[0].above ? [] : [`primary "${found[0].text}" is below the fold`]);
  } },

  ...styleChecks,

  { id: "tap 44", run: async ({ page, vp }) => {
    if (vp.width > 600) return pass();
    const small = await page.evaluate(`(() => { const vis = ${VISIBLE};
      return [...document.querySelectorAll("a[href], button, summary, input, select, textarea, [role=button], [tabindex='0']")]
        .filter((el) => vis(el) && el.getBoundingClientRect().left >= 0)
        .filter((el) => !(el.tagName === "A" && getComputedStyle(el).display === "inline" && el.parentElement.innerText.trim() !== el.innerText.trim()))
        .map((el) => { const r = el.getBoundingClientRect(); return [el.innerText.trim().slice(0, 30) || el.getAttribute("aria-label"), Math.round(r.width), Math.round(r.height)]; })
        .filter(([, w, h]) => w < ${bar.minTap} || h < ${bar.minTap}); })()`);
    return pass(small.map(([t, w, h]) => `"${t}" is ${w}x${h}px`));
  } },

  { id: "words", run: async ({ page }) => {
    const text = await page.evaluate(() => document.body.innerText);
    const hits = [...new Set((text.match(bar.banned) ?? []).map((w) => w.toLowerCase()))];
    return pass(hits.map((w) => `jargon on screen: "${w}"`));
  } },

  { id: "a11y", run: async ({ page }) => {
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    return pass(violations.filter((v) => ["serious", "critical"].includes(v.impact))
      .map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join("; ")}`));
  } },

  { id: "no shift", run: ({ boxes }) => pass(boxes) },

  ...motionChecks,
];

/** Samples key elements every 100ms for 3s; returns notes for any non-animated one that moved > maxShift. */
export async function sampleShift(page) {
  return page.evaluate(`new Promise((done) => {
    const key = [...document.querySelectorAll("main > *, h1, h2, .btn, [data-primary], .msg, img, svg, canvas, article, section, aside")];
    const animated = () => document.getAnimations().map((a) => a.effect && a.effect.target).filter(Boolean);
    const name = (el) => el.tagName.toLowerCase() + (el.id ? "#" + el.id : el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : "");
    const box = (el) => { const r = el.getBoundingClientRect(); return [r.left + scrollX, r.top + scrollY, r.width, r.height]; };
    const first = key.map(box), moved = new Map(); let n = 0;
    const t = setInterval(() => {
      const anim = animated().concat([...document.querySelectorAll("[data-animated]")]);
      key.forEach((el, i) => {
        if (anim.some((a) => a === el || a.contains(el))) return; // the animated element itself may move
        const d = Math.max(...box(el).map((v, j) => Math.abs(v - first[i][j])));
        if (d > ${bar.maxShift}) moved.set(name(el), Math.max(moved.get(name(el)) ?? 0, Math.round(d)));
      });
      if (++n >= 30) { clearInterval(t); done([...moved].map(([el, d]) => el + " moved " + d + "px")); }
    }, 100);
  })`);
}
