import { strict as assert } from "node:assert";
import { after, before, test } from "node:test";
import { chromium } from "@playwright/test";
import { motionChecks } from "./motion.mjs";

const check = Object.fromEntries(motionChecks.map((c) => [c.id, c.run]));
let browser, page;
before(async () => { browser = await chromium.launch(); page = await browser.newPage({ viewport: { width: 390, height: 844 } }); });
after(() => browser.close());
const at = async (html) => {
  await page.unrouteAll();
  await page.route("http://quality.test/**", (r) => r.fulfill({ contentType: "text/html", body: html }));
  await page.goto("http://quality.test/");
  return { page };
};

test("focus order passes a plain top-to-bottom page with focus rings", async () => {
  const r = await check["focus order"](await at(`<style>:focus{outline:2px solid blue}</style><a href="#a">One</a><p><button>Two</button>`));
  assert.deepEqual(r.notes, []);
});

test("focus order flags a missing ring, positive tabindex and an upward jump", async () => {
  const r = await check["focus order"](await at(`<style>*:focus{outline:none}</style>
    <div style="display:flex;flex-direction:column-reverse"><button>Low</button><button>High</button></div>
    <button tabindex="2">Jump</button>`));
  assert.ok(r.notes.some((n) => n.includes('"Jump" has tabindex 2')), r.notes.join("; "));
  assert.ok(r.notes.some((n) => n.includes("no visible focus ring")));
  assert.ok(r.notes.some((n) => n.includes('jumps up from "Low" to "High"')));
});

test("reduced motion flags an endless spinner that ignores the media query", async () => {
  const spin = `<style>@keyframes s{to{transform:rotate(1turn)}} .spin{width:20px;height:20px;animation:s 1s infinite}</style>`;
  const r = await check["reduced motion"](await at(`${spin}<div class="spin"></div>`));
  assert.match(r.notes[0], /^s on div\.spin still moves/);
  const ok = await check["reduced motion"](await at(`${spin}<style>@media (prefers-reduced-motion: reduce){.spin{animation:none}}</style><div class="spin"></div>`));
  assert.deepEqual(ok.notes, []);
  await page.emulateMedia({ reducedMotion: null });
});

test("route shift flags content that jumps when the route changes, and skips without a next route", async () => {
  const html = (h) => `<p id=gap></p><h1>Title</h1><p>Body text</p><script>addEventListener("popstate", () => { gap.style.height = "${h}"; });</script>`;
  const bad = await check["route shift"]({ ...(await at(html("300px"))), next: "/next" });
  assert.match(bad.notes[0], /^layout shifts 0\.\d+ going to \/next/);
  assert.deepEqual((await check["route shift"]({ ...(await at(html("0px"))), next: "/next" })).notes, []);
  assert.deepEqual((await check["route shift"]({ page, next: false })).notes, []);
});
