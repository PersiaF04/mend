import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { buildHyperframesArgs, DEFAULT_OUT, HYPERFRAMES_PKG, LAUNCH_DIR } from "./render.ts";

test("launch composition defines a deterministic 60s 1080p HyperFrames timeline covering all 4 beats", () => {
  const html = readFileSync(join(LAUNCH_DIR, "index.html"), "utf8");
  assert.match(html, /data-composition-id="mend-launch"/);
  assert.match(html, /data-duration="60"/);
  assert.match(html, /data-width="1920"/);
  assert.match(html, /data-height="1080"/);
  assert.match(html, /window\.__timelines\["mend-launch"\]/);
  for (const needle of ["2025-03-31.basil", "invoice.subscription", "n8n", "Make", "Zapier", "Naive rename", "Mend structural patch", "Approve &amp; deploy (7)"]) {
    assert.ok(html.includes(needle), `missing story beat token: ${needle}`);
  }
  assert.doesNotMatch(html, /Math\.random|Date\.now/);
});

test("buildHyperframesArgs produces pinned check and render invocations", () => {
  assert.deepEqual(buildHyperframesArgs("check", { dir: "/tmp/film" }), ["-y", HYPERFRAMES_PKG, "check", "/tmp/film"]);
  assert.deepEqual(buildHyperframesArgs("render", { dir: "/tmp/film", out: "/tmp/out.mp4", fps: 30, quality: "looks" }), [
    "-y", HYPERFRAMES_PKG, "render", "/tmp/film", "--output", "/tmp/out.mp4", "--fps", "30", "--quality", "looks",
  ]);
  assert.ok(DEFAULT_OUT.endsWith("mend-launch.mp4"));
});
