import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "./App.tsx";

afterEach(cleanup);

/**
 * #603 drift check at unit level: the round-5 identity lives in tokens and the
 * mark — if --sans drifts off Onest or the logo loses the stitch svg, the
 * required web job fails even without a browser.
 */
describe("round-5 tokens", () => {
  it("--sans resolves to Instrument Sans and platform marks exist", () => {
    const tokens = readFileSync(resolve(process.cwd(), "src/styles/tokens.css"), "utf8");
    expect(tokens).toMatch(/--sans:[^;]*Instrument Sans/);
    for (const t of ["--pf-n8n", "--pf-make", "--pf-zapier"]) expect(tokens).toContain(t);
  });

  it("the logo carries the stitch mark", () => {
    const { container } = render(<MemoryRouter><App /></MemoryRouter>);
    const logo = container.querySelector('[aria-label="Mend home"]');
    expect(logo).not.toBeNull();
    expect(logo!.querySelector("svg")).not.toBeNull();
  });
});
