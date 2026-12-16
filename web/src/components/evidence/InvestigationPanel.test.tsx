import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InvestigationPanel } from "./InvestigationPanel.tsx";

const inv = {
  answer: "customer_name → customer.display_name",
  quote: "renewal.customer_name was removed and replaced by renewal.customer.display_name.",
  sourceUrl: "https://mend.example/vendor/changelog",
  via: "autocua",
  foundAt: "2026-12-15T20:00:00Z",
} as const;

describe("InvestigationPanel", () => {
  it("shows the answer, the quote, the source and a Live browser tag", () => {
    render(<InvestigationPanel inv={inv} />);
    expect(screen.getByRole("region", { name: "AutoCua read the vendor's changelog" })).toBeInTheDocument();
    expect(screen.getByText("customer_name → customer.display_name")).toBeInTheDocument();
    expect(screen.getByText(/renewal\.customer_name was removed/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /mend\.example\/vendor\/changelog/ })).toHaveAttribute("href", inv.sourceUrl);
    expect(screen.getByText("Live browser")).toBeInTheDocument();
  });

  it("tags recorded investigations as Recorded", () => {
    render(<InvestigationPanel inv={{ ...inv, via: "recorded" }} />);
    expect(screen.getByText("Recorded")).toBeInTheDocument();
  });
});
