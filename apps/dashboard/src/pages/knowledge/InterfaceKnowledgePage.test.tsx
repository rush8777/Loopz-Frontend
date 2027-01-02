import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { interfaceKnowledgeApi } from "@/api/interfaceKnowledge";
import { useWorkspace } from "@/auth/WorkspaceContext";
import { InterfaceKnowledgePage } from "./InterfaceKnowledgePage";

vi.mock("@/api/interfaceKnowledge", async importOriginal => ({
  ...await importOriginal<typeof import("@/api/interfaceKnowledge")>(), interfaceKnowledgeApi: vi.fn(),
}));
vi.mock("@/api/agentSkills", () => ({ agentSkills: () => ({ list: async () => ({ skills: [] }) }) }));
vi.mock("@/auth/WorkspaceContext");

it("loads a saved screenshot only for its page and releases it on unmount", async () => {
  const preview = vi.fn().mockResolvedValue(new Blob());
  const createObjectURL = vi.fn().mockReturnValue("blob:preview");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL }));
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({
    list: vi.fn().mockResolvedValue([
      { id: "a", name: "Tables", route: "/tables", preview: 1 },
      { id: "b", name: "Other", route: "/other" },
    ]), preview,
  } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);
  try {
    const view = render(<MemoryRouter><InterfaceKnowledgePage /></MemoryRouter>);
    await waitFor(() => expect(view.container.querySelector("img")?.src).toBe("blob:preview"));
    expect(preview).toHaveBeenCalledExactlyOnceWith("a", expect.any(AbortSignal));
    expect(view.container.querySelector("img")).toHaveClass("object-contain");
    expect(screen.queryByRole("button", { name: "Remove screenshot for Tables" })).not.toBeInTheDocument();
    view.unmount();
    await waitFor(() => expect(revokeObjectURL).toHaveBeenCalledWith("blob:preview"));
    expect(view.container.querySelector("img")).toBeNull();
  } finally { vi.unstubAllGlobals(); }
});

it("allows a page to be submitted without an approved route", async () => {
  const create = vi.fn().mockResolvedValue({ id: "interface-page" });
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({ list: vi.fn().mockResolvedValue([]), taggedPages: vi.fn().mockResolvedValue([]), create } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);
  render(<MemoryRouter><InterfaceKnowledgePage /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Scan page" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("Page name"), { target: { value: "Project" } });
  fireEvent.change(dialog.getByLabelText("Application URL"), { target: { value: "https://example.test/projects/example" } });
  expect(dialog.getByLabelText("Approved route")).not.toBeRequired();
  fireEvent.click(dialog.getByRole("button", { name: "Continue to scanner" }));
  await waitFor(() => expect(create).toHaveBeenCalledWith({ name: "Project", url: "https://example.test/projects/example", route: "", description: "", mode: "curated" }));
});

it("prefills and submits the selected tagged page without typing a URL", async () => {
  const route = "/examples/plain-html/dashboard.html";
  const url = "http://127.0.0.1:8080" + route;
  const create = vi.fn().mockResolvedValue({ id: "interface-page" });
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({
    list: vi.fn().mockResolvedValue([]),
    taggedPages: vi.fn().mockResolvedValue([
      { id: "dashboard", name: "Dashboard", sample: { url, route } },
      { id: "reports", name: "Reports", sample: null },
    ]),
    create,
  } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);

  render(<MemoryRouter><InterfaceKnowledgePage /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Scan page" }));
  const dialog = within(screen.getByRole("dialog"));
  const picker = await dialog.findByLabelText("Tagged page");
  fireEvent.change(picker, { target: { value: "dashboard" } });
  expect(dialog.getByLabelText("Application URL")).toHaveValue(url);
  expect(dialog.getByLabelText("Approved route")).toHaveValue(route);
  fireEvent.change(picker, { target: { value: "reports" } });
  expect(dialog.getByLabelText("Application URL")).toHaveValue("");
  fireEvent.change(picker, { target: { value: "dashboard" } });
  fireEvent.click(dialog.getByRole("button", { name: "Continue to scanner" }));
  await waitFor(() => expect(create).toHaveBeenCalledWith({ name: "Dashboard", url, route, description: "", mode: "curated" }));
});

it("enables a disabled interface, saving and approving its draft first", async () => {
  const draft = { schemaVersion: 1 as const, description: "", mode: "curated" as const, liveEnabled: false, audience: "all" as const, staleDays: 30, skillIds: [], elements: [] };
  const page = { id: "p", name: "Projects", route: "/projects", launchUrl: "https://example.com/projects", version: 1, enabled: false, archived: false, revision: null, lastScannedAt: null, status: "draft", mode: "curated", liveEnabled: false, elementCount: 0, skillCount: 0, active: null, draft };
  const edited = { ...draft, description: "Project management" };
  const approved = { ...page, version: 3, active: edited, draft: edited, revision: "approved" };
  const update = vi.fn().mockResolvedValueOnce({ ...page, version: 2, draft: edited })
    .mockResolvedValueOnce({ ...approved, version: 4, enabled: true, status: "ready" });
  const approve = vi.fn().mockResolvedValue(approved);
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({ load: vi.fn().mockResolvedValue(page), list: vi.fn().mockResolvedValue([]), update, approve } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);
  render(<MemoryRouter initialEntries={["/knowledge/interface/p?tab=details"]}><Routes><Route path="/knowledge/interface/:pageId" element={<InterfaceKnowledgePage />} /></Routes></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText("Description"), { target: { value: "Project management" } });
  fireEvent.click(screen.getByRole("button", { name: "Enable interface for Geo" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("p", { version: 1, draft: { ...draft, description: "Project management" } }));
  await waitFor(() => expect(approve).toHaveBeenCalledExactlyOnceWith("p", 2));
  await waitFor(() => expect(update).toHaveBeenLastCalledWith("p", { version: 3, enabled: true }));
  expect(await screen.findByText("Geo can use this page’s approved interface.")).toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "Projects" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Close page details" })).toBeInTheDocument();
});

it("reviews supported suggestions in the draft and marks controls without published evidence", async () => {
  const controls = [
    { id: "invite", label: "Invite member", description: "Button labeled Invite member." },
    { id: "access", label: "Manage access", description: "" },
  ].map(element => ({ ...element, role: "button", category: "Controls", readable: true, selectors: [] }));
  const draft = { schemaVersion: 1, description: "", mode: "curated", liveEnabled: false, audience: "all", staleDays: 30,
    skillIds: [], elements: controls };
  const page = { id: "p", name: "Team", route: "/team", version: 3, enabled: true, archived: false, status: "ready",
    active: draft, draft, enrichmentCandidates: ["invite", "access"] };
  const semantic = { basis: "fixture", goals: ["Invite a colleague"], evidence: { kind: "documentation", id: "doc" } };
  const enrich = vi.fn().mockResolvedValue({
    version: 3, suggestions: [{ id: "invite", description: "Invite member opens the invitation form.", semantic }, { id: "access", description: "Manages access to the workspace.", semantic: { ...semantic, evidence: { kind: "inferred", id: "access" } } }], uncertain: [],
  });
  const update = vi.fn();
  const approve = vi.fn();
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({ load: vi.fn().mockResolvedValue(page), list: vi.fn().mockResolvedValue([]),
    enrich, update, approve } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);
  render(<MemoryRouter initialEntries={["/knowledge/interface/p"]}><Routes><Route path="/knowledge/interface/:pageId" element={<InterfaceKnowledgePage />} /></Routes></MemoryRouter>);
  fireEvent.keyDown(await screen.findByRole("button", { name: "Element actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Suggest descriptions" }));
  expect(await screen.findByText("Review the suggested descriptions before approving.")).toBeInTheDocument();
  expect(enrich).toHaveBeenCalledExactlyOnceWith("p", 3, ["invite", "access"]);
  expect(update).not.toHaveBeenCalled();
  expect(approve).not.toHaveBeenCalled();

  fireEvent.click(screen.getByText("Controls"));
  fireEvent.click(screen.getByRole("button", { name: "Invite member button" }));
  const description = within(screen.getByRole("dialog")).getByLabelText("Description");
  expect(description).toHaveValue("Invite member opens the invitation form.");
  expect(screen.getByText("Informed by product documentation. Review before approving.")).toBeInTheDocument();
  fireEvent.change(description, { target: { value: "Opens the member invitation panel." } });
  expect(screen.queryByText("Informed by product documentation. Review before approving.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Back to elements" }));
  if (!screen.getByText("Controls").closest("details")?.open) fireEvent.click(screen.getByText("Controls"));
  fireEvent.click(screen.getByRole("button", { name: "Manage access button" }));
  expect(screen.getByText("AI-inferred from interface context. Review before approving.")).toBeInTheDocument();
  expect(within(screen.getByRole("dialog")).getByLabelText("Description")).toHaveValue("Manages access to the workspace.");
});

it("opens page details over the list and keeps search when closing, guarding unsaved edits", async () => {
  const draft = { schemaVersion: 1, description: "", mode: "curated", liveEnabled: true, audience: "all", staleDays: 30, skillIds: [], elements: [] };
  const page = { id: "p", name: "Projects", route: "/projects", version: 1, enabled: true, archived: false, status: "ready", mode: "curated", liveEnabled: true, active: draft, draft, enrichmentCandidates: [] };
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({ list: vi.fn().mockResolvedValue([page]), load: vi.fn().mockResolvedValue(page) } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);
  try {
    render(<MemoryRouter initialEntries={["/knowledge/interface"]}><Routes><Route path="/knowledge/interface/:pageId?" element={<InterfaceKnowledgePage />} /></Routes></MemoryRouter>);
    fireEvent.change(screen.getByRole("textbox", { name: "Search interface pages" }), { target: { value: "Projects" } });
    fireEvent.click(await screen.findByRole("link", { name: "Projects" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Projects" }));
    fireEvent.click(dialog.getByRole("switch", { name: "Trusted Page" }));
    fireEvent.click(dialog.getByRole("button", { name: "Close page details" }));
    expect(confirm).toHaveBeenCalledWith("Discard unsaved changes?");
    expect(screen.getByRole("dialog", { name: "Projects" })).toBeInTheDocument();
    confirm.mockReturnValue(true);
    fireEvent.click(dialog.getByRole("button", { name: "Close page details" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("textbox", { name: "Search interface pages" })).toHaveValue("Projects");
  } finally { confirm.mockRestore(); }
});

it("offers one scanner action and launches continuous scanning", async () => {
  const draft = { schemaVersion: 1, description: "", mode: "curated", liveEnabled: true, audience: "all", staleDays: 30, skillIds: [], elements: [] };
  const page = { id: "p", name: "Projects", route: "/projects", version: 1, enabled: true, archived: false, status: "ready", mode: "curated", liveEnabled: true, active: draft, draft, lastScannedAt: "2026-12-31", enrichmentCandidates: [] };
  const scan = vi.fn().mockResolvedValue({ launchUrl: "https://example.test/projects?movcues_editor_token=isc_test" });
  const open = vi.spyOn(window, "open").mockReturnValue(null);
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({ list: vi.fn().mockResolvedValue([page]), load: vi.fn().mockResolvedValue(page), scan } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);
  try {
    render(<MemoryRouter initialEntries={["/knowledge/interface/p"]}><Routes><Route path="/knowledge/interface/:pageId" element={<InterfaceKnowledgePage />} /></Routes></MemoryRouter>);
    expect(screen.queryByRole("button", { name: "Learn website" })).not.toBeInTheDocument();
    const scanner = await screen.findByRole("button", { name: "Open interface scanner" });
    expect(screen.queryByRole("button", { name: "Learn from here" })).not.toBeInTheDocument();
    fireEvent.click(scanner);
    await waitFor(() => expect(scan).toHaveBeenCalledExactlyOnceWith("p", true));
    await waitFor(() => expect(screen.getByRole("link", { name: /open scanner/i })).toHaveAttribute("href", "https://example.test/projects?movcues_editor_token=isc_test"));
  } finally { open.mockRestore(); }
});
