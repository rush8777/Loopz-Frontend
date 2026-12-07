import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { interfaceKnowledgeApi } from "@/api/interfaceKnowledge";
import { useWorkspace } from "@/auth/WorkspaceContext";
import { InterfaceKnowledgePage } from "./InterfaceKnowledgePage";

vi.mock("@/api/interfaceKnowledge");
vi.mock("@/api/agentSkills", () => ({ agentSkills: () => ({ list: async () => ({ skills: [] }) }) }));
vi.mock("@/auth/WorkspaceContext");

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
  expect(screen.getByRole("link", { name: "Chat availability" })).toHaveAttribute("href", "/experiences/geo-agents/settings?tab=launcher");
});
