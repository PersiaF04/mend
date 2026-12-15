import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VendorChangelog } from "./VendorChangelog.tsx";

const ENTRIES = [
  { version: "v2", status: "released", date: "2026-12-15T19:38:00Z", title: "v2 — customer_name moved under customer", removed: "renewal.customer_name", replacement: "renewal.customer.display_name" },
  { version: "v1.1", status: "released", date: "2026-12-01", title: "Renewal records gained a due date" },
  { version: "v1", status: "released", date: "2026-11-14", title: "First release of the renewals API" },
];

const stub = (impl: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn().mockImplementation(impl));
const ok = () => Promise.resolve(new Response(JSON.stringify({ vendor: "mend-demo-vendor", entries: ENTRIES }), { status: 200 }));
const page = () => render(<MemoryRouter><VendorChangelog /></MemoryRouter>);

afterEach(() => vi.unstubAllGlobals());

describe("/vendor/changelog", () => {
  it("renders entries newest-first with the v2 field paths in <code> — the sentence AutoCua reads", async () => {
    stub(ok);
    page();
    expect(await screen.findByRole("heading", { level: 1, name: "Billing API changelog" })).toBeInTheDocument();
    const items = screen.getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining("v2"), expect.stringContaining("v1.1"), expect.stringContaining("v1"),
    ]);
    expect([...items[0]!.querySelectorAll("code")].map((c) => c.textContent)).toEqual(["renewal.customer_name", "renewal.customer.display_name"]);
    expect(items[0]).toHaveTextContent(/Released.*was removed and replaced by/s);
  });

  it("shows v2 as Scheduled until the switch ships it", async () => {
    stub(() => Promise.resolve(new Response(JSON.stringify({ vendor: "mend-demo-vendor", entries: [{ ...ENTRIES[0], status: "scheduled", date: null }] }), { status: 200 })));
    page();
    expect(await screen.findByText("Scheduled")).toBeInTheDocument();
    expect(screen.queryByText(/Released/)).not.toBeInTheDocument();
  });

  it("still reads like docs when the API is unreachable — scheduled state, honestly labelled", async () => {
    stub(() => Promise.reject(new Error("offline")));
    page();
    expect(await screen.findByText(/Live status unavailable/)).toBeInTheDocument();
    expect(screen.getAllByText("renewal.customer_name").length).toBeGreaterThan(0);
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
  });
});
