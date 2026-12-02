import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Sidebar } from "./Sidebar";
import * as workspace from "@/auth/WorkspaceContext";

vi.mock("@/auth/WorkspaceContext");

describe("Sidebar navigation", () => {
  beforeEach(() => {
    vi.mocked(workspace.useWorkspace).mockReturnValue({ currentSite: { id: "site_1", name: "Site" } } as never);
  });

  it("does not show Heatmaps", () => {
    render(<MemoryRouter><Sidebar onOpenSettings={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByText("Heatmaps")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Heatmaps" })).not.toBeInTheDocument();
  });

  it("shows all experience types in the focused Experiences navigation", () => {
    render(<MemoryRouter><Sidebar onOpenSettings={vi.fn()} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Experiences" }));
    expect(screen.getByText("More experiences")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Anchored cards" })).toHaveAttribute("href", "/experiences/anchored-cards");
    expect(screen.getByRole("link", { name: "Toasts" })).toHaveAttribute("href", "/experiences/toasts");
    expect(screen.getByRole("link", { name: "Cursor followers" })).toHaveAttribute("href", "/experiences/cursor-followers");
    expect(screen.getByRole("link", { name: "Modals" })).toHaveAttribute("href", "/experiences/modals");
    expect(screen.getByRole("link", { name: "Slideouts" })).toHaveAttribute("href", "/experiences/slideouts");
    expect(screen.getByRole("link", { name: "Hotspots" })).toHaveAttribute("href", "/experiences/hotspots");
  });
  it("links to the authenticated Geo workspace", () => {
    render(<MemoryRouter><Sidebar onOpenSettings={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("link", { name: "Geo" })).toHaveAttribute("href", "/ai");
  });
  it("replaces the main navigation with focused Agent navigation and preserves the Knowledge permission", () => {
    vi.mocked(workspace.useWorkspace).mockReturnValue({ currentSite: { name: "Site" }, currentOrg: { role: "ADMIN" } } as never);
    render(<MemoryRouter><Sidebar onOpenSettings={vi.fn()} /></MemoryRouter>);
    expect(screen.getByText("Workspace").parentElement).toHaveTextContent("OverviewDashboardsGeo");
    const adoption = screen.getByText("AI Adoption").parentElement!;
    const group = within(adoption);
    expect(group.getByRole("button", { name: "Agent" })).toBeInTheDocument();
    fireEvent.click(group.getByRole("button", { name: "Agent" }));
    expect(screen.queryByText("Workspace")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Experiences" })).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Agent navigation" })).toBeInTheDocument();
    for (const [name, path] of [["Overview", "/experiences/geo-agents"], ["Skills", "/experiences/geo-agents/skills"],
      ["Settings", "/experiences/geo-agents/settings"], ["Knowledge", "/knowledge"],
      ["Activity", "/experiences/geo-agents/activity"]]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", path);
    }
    fireEvent.click(screen.getByRole("button", { name: "All navigation" }));
    expect(screen.getByText("Workspace")).toBeInTheDocument();
  });

  it.each(["/experiences/surveys", "/experiences/guides", "/experiences/checklists", "/experiences/toasts"]) ("uses focused Experiences navigation for %s", path => {
    render(<MemoryRouter initialEntries={[path]}><Sidebar onOpenSettings={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("navigation", { name: "Experiences navigation" })).toBeInTheDocument();
    expect(screen.queryByText("Workspace")).not.toBeInTheDocument();
  });

  it("uses focused Agent navigation and hides Knowledge from non-admins", () => {
    render(<MemoryRouter initialEntries={["/experiences/geo-agents"]}><Sidebar onOpenSettings={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("navigation", { name: "Agent navigation" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Knowledge" })).not.toBeInTheDocument();
  });

  it.each([["/knowledge", "Knowledge"], ["/knowledge/interface", "Knowledge"], ["/knowledge/interface/page-fixture", "Knowledge"], ["/experiences/geo-agents/skills", "Skills"], ["/experiences/geo-agents/settings", "Settings"],
    ["/experiences/geo-agents/activity", "Activity"], ["/experiences/geo-agents/appearance", "Settings"], ["/experiences/geo-agents/behaviour", "Settings"], ["/experiences/geo-agents/conversations", "Activity"]]
  )("opens Geo Agent at %s and marks %s current", (path, name) => {
    vi.mocked(workspace.useWorkspace).mockReturnValue({ currentOrg: { role: "ADMIN" } } as never);
    render(<MemoryRouter initialEntries={[path]}><Sidebar onOpenSettings={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("navigation", { name: "Agent navigation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("button", { name: "Experiences" })).not.toBeInTheDocument();
  });

});
