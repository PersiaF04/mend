import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";
import { Notifications } from "./notifications.tsx";

// vitest runs with globals off, so testing-library's auto-cleanup never registers.
afterEach(cleanup);

const at = () =>
  render(
    <MemoryRouter initialEntries={["/settings/notifications"]}>
      <Notifications />
    </MemoryRouter>,
  );

const webhook = () => screen.getByLabelText("Slack webhook URL");
const sendTest = () => screen.getByRole("button", { name: "Send test" });

describe("settings — notifications", () => {
  it("shows the settings sub-nav with Notifications active", () => {
    at();
    const nav = screen.getByRole("navigation", { name: "Settings" });
    for (const name of ["Members", "Invite link", "Notifications", "Danger zone"])
      expect(within(nav).getByRole("link", { name })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Notifications" })).toHaveAttribute("aria-current", "page");
  });

  it("shows the webhook field, the three email toggles and both actions", () => {
    at();
    expect(screen.getByRole("heading", { name: "Notifications" })).toBeInTheDocument();
    expect(webhook()).toHaveValue("https://hooks.slack.com/services/T0123ABCD/B0456EFGH/xxxxxxxxxxxx");
    expect(screen.getByRole("checkbox", { name: "A fix is ready to review" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "A fix is applied" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "A client report is sent" })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(sendTest()).toBeEnabled();
  });

  it("flips an email toggle", () => {
    at();
    const report = screen.getByRole("checkbox", { name: "A client report is sent" });
    fireEvent.click(report);
    expect(report).toBeChecked();
  });

  it("confirms on save, and stays disabled until something changes", () => {
    at();
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "A client report is sent" }));
    expect(save).toBeEnabled();
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(save);
    expect(screen.getByText("Notification settings saved.")).toBeInTheDocument();
  });

  it("sends a test to the Slack channel, and disables it with no webhook", () => {
    at();
    fireEvent.click(sendTest());
    expect(screen.getByText("Test message sent to your Slack channel.")).toBeInTheDocument();
    fireEvent.change(webhook(), { target: { value: " " } });
    expect(sendTest()).toBeDisabled();
  });
});
