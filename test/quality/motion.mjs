import * as bar from "./bar.mjs";

const pass = (notes = []) => ({ ok: notes.length === 0, notes });

/** Audits that drive the page: keyboard focus, client-side route changes and reduced motion. They run
 * last, because they move focus, change the route and reload the page. */
export const motionChecks = [
  { id: "focus order", run: async ({ page }) => {
    await page.evaluate(() => { // start Tab from the top of the document
      const start = Object.assign(document.createElement("span"), { tabIndex: -1, id: "quality-start" });
      document.body.prepend(start); start.focus(); });
    const stops = [];
    for (let i = 0; i < bar.maxTabStops; i++) {
      await page.keyboard.press("Tab");
      const s = await page.evaluate(() => {
        const el = document.activeElement;
        if (!el || el === document.body) return null;
        const r = el.getBoundingClientRect(), c = getComputedStyle(el);
        return { name: (el.innerText || el.getAttribute("aria-label") || el.tagName).trim().slice(0, 30),
          x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, visible: r.width > 0 && r.height > 0 && c.visibility !== "hidden",
          ring: (c.outlineStyle !== "none" && parseFloat(c.outlineWidth) > 0) || c.boxShadow !== "none" };
      });
      if (!s || stops.some((p) => p.name === s.name && p.x === s.x && p.y === s.y)) break;
      stops.push(s);
    }
    await page.evaluate(() => document.getElementById("quality-start")?.remove());
    const notes = await page.evaluate(() => [...document.querySelectorAll("[tabindex]")].filter((el) => el.tabIndex > 0)
      .map((el) => `"${(el.innerText || el.tagName).trim().slice(0, 30)}" has tabindex ${el.tabIndex}; use DOM order`));
    stops.forEach((s, i) => {
      if (!s.visible) notes.push(`focus lands on hidden "${s.name}"`);
      else if (!s.ring) notes.push(`"${s.name}" has no visible focus ring`);
      const p = stops[i - 1];
      if (p && s.visible && p.visible && s.y < p.y - bar.maxShift && s.x < p.x + p.w && p.x < s.x + s.w)
        notes.push(`focus jumps up from "${p.name}" to "${s.name}"`);
    });
    return pass(notes);
  } },

  { id: "route shift", run: async ({ page, next }) => {
    if (!next) return pass();
    // pushState, not a click: a click marks the next 500ms as input, which layout-shift entries then exclude.
    const { cls, sources } = await page.evaluate((to) => new Promise((done) => {
      let cls = 0; const sources = new Set();
      const po = new PerformanceObserver((list) => list.getEntries().forEach((e) => {
        if (e.hadRecentInput) return; cls += e.value;
        e.sources?.forEach((s) => s.node?.nodeType === 1 && sources.add(s.node.tagName.toLowerCase() + (s.node.className ? "." + String(s.node.className).split(" ")[0] : "")));
      }));
      po.observe({ type: "layout-shift" });
      history.pushState({}, "", to); dispatchEvent(new PopStateEvent("popstate"));
      setTimeout(() => { po.disconnect(); done({ cls, sources: [...sources] }); }, 1500);
    }), next);
    return pass(cls > bar.maxRouteShift ? [`layout shifts ${cls.toFixed(3)} going to ${next} (${sources.slice(0, 3).join(", ")})`] : []);
  } },

  { id: "reduced motion", run: async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForTimeout(300);
    const moving = await page.evaluate((max) => document.getAnimations().filter((a) => a.playState === "running").map((a) => {
      const t = a.effect.getComputedTiming(), el = a.effect.target;
      return { what: (a.animationName || a.transitionProperty || "animation") + " on " + (el ? el.tagName.toLowerCase() + (el.className ? "." + String(el.className).split(" ")[0] : "") : "?"),
        long: t.iterations === Infinity || t.duration > max };
    }).filter((a) => a.long).map((a) => a.what), bar.maxReducedMs);
    return pass([...new Set(moving)].map((m) => `${m} still moves with prefers-reduced-motion: reduce`));
  } },
];
