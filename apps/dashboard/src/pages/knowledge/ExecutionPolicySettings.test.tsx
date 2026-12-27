import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ExecutionPolicy, ExecutionPolicyState, InterfaceDefinition, InterfaceElement, InterfacePageDetails, interfaceKnowledgeApi } from "@/api/interfaceKnowledge";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { interfaceKnowledgeApi as apiFactory } from "@/api/interfaceKnowledge";
import { useWorkspace } from "@/auth/WorkspaceContext";
import { InterfaceKnowledgePage } from "./InterfaceKnowledgePage";

vi.mock("@/api/interfaceKnowledge", async importOriginal => ({
  ...await importOriginal<typeof import("@/api/interfaceKnowledge")>(), interfaceKnowledgeApi: vi.fn(),
}));
vi.mock("@/api/agentSkills", () => ({ agentSkills: () => ({ list: async () => ({ skills: [] }) }) }));
vi.mock("@/auth/WorkspaceContext");

const element = (id: string, label: string, role: InterfaceElement["role"], patch: Partial<InterfaceElement> = {}): InterfaceElement =>
  ({ id, label, role, category: "Controls", description: "", readable: true, selectors: [`[data-testid="${id}"]`], ...patch });
const definition: InterfaceDefinition = {
  schemaVersion: 1, description: "", mode: "curated", liveEnabled: true, audience: "all", staleDays: 30, skillIds: [],
  elements: [
    element("supplier-search", "Supplier search", "textbox"),
    element("stock-search", "Stock search", "textbox"),
    element("in-stock", "In stock only", "checkbox"),
    element("warehouse", "Warehouse", "combobox"),
    element("excluded", "Excluded control", "button", { readable: false }),
    element("no-selector", "Unresolved control", "button", { selectors: [] }),
    element("heading", "Inventory heading", "heading"),
    element("reports", "Reports", "link", { readable: false, destination: "/reports" }),
    element("unregistered", "Unregistered link", "link", { readable: false, destination: "/unknown" }),
  ],
};
const page: InterfacePageDetails = {
  id: "inventory", route: "/inventory", name: "Inventory", launchUrl: "https://example.test/inventory", enabled: true,
  archived: false, version: 2, revision: "page-revision", status: "ready", lastScannedAt: null, mode: "curated",
  liveEnabled: true, elementCount: 7, skillCount: 0, draft: definition, active: definition,
};
const other: ExecutionPolicy["controls"][number] = {
  siteId: "site", pageId: "other-page", risk: "low", rule: { page: "/other", targetId: "other", interfaceRevision: "other-revision", operation: "click", allowedValues: [] },
};
const initial: ExecutionPolicyState = { available: true, revision: "policy-revision", policy: { enabled: true, controls: [other], denied: [] } };

function setup(state = initial, currentPage = page) {
  let stored = structuredClone(currentPage);
  const update = vi.fn(async (_id: string, patch: { draft?: InterfaceDefinition; enabled?: boolean }) => {
    stored = { ...stored, ...patch, version: stored.version + 1 }; return stored;
  });
  const approve = vi.fn(async () => {
    stored = { ...stored, version: stored.version + 1, active: stored.draft, revision: "new-page-revision" }; return stored;
  });
  const updateExecutionPolicy = vi.fn(async (_revision: string | null, policy: ExecutionPolicy) => ({ ...state, revision: "next-revision", policy }));
  vi.mocked(apiFactory).mockReturnValue({
    load: vi.fn().mockResolvedValue(stored),
    list: vi.fn().mockResolvedValue([{ ...page, id: "reports-page", route: "/reports" }]),
    executionPolicy: vi.fn().mockResolvedValue(state), updateExecutionPolicy, update, approve,
  } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);
  render(<MemoryRouter initialEntries={["/knowledge/interface/inventory"]}><Routes><Route path="/knowledge/interface/:pageId" element={<InterfaceKnowledgePage />} /></Routes></MemoryRouter>);
  return { updateExecutionPolicy, update, approve };
}
async function search(value: string) {
  await screen.findByText("Enable workspace execution");
  fireEvent.change(screen.getByRole("textbox", { name: "Search elements" }), { target: { value } });
}
const execute = (label: string) => screen.getByRole("switch", { name: "Allow Geo to execute " + label });
const read = (label: string) => screen.getByRole("switch", { name: "Allow Geo to read " + label });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save execution permissions" }));
function edit(label: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + label + " .*Readable$") }));
  return within(screen.getByRole("dialog"));
}
const close = () => fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

it("enables verified navigation from the existing Read switch and binds policy to the newly approved revision", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await search("Reports");
  expect(screen.queryByRole("button", { name: "Execution policy" })).not.toBeInTheDocument();
  expect(read("Reports")).not.toBeChecked();
  fireEvent.click(read("Reports"));
  expect(execute("Reports")).toBeChecked();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledExactlyOnceWith("policy-revision", {
    ...initial.policy, controls: [other, { siteId: "site", pageId: "inventory", risk: "low", rule: {
      page: "/inventory", targetId: "reports", interfaceRevision: "new-page-revision", operation: "navigate", allowedValues: [],
    } }],
  }));
  expect(update.mock.invocationCallOrder[0]).toBeLessThan(approve.mock.invocationCallOrder[0]);
  expect(approve.mock.invocationCallOrder[0]).toBeLessThan(updateExecutionPolicy.mock.invocationCallOrder[0]);
});

it("does not authorize unresolved, excluded or unregistered controls or headings", async () => {
  const { updateExecutionPolicy } = setup();
  for (const label of ["Unresolved control", "Excluded control", "Inventory heading"]) {
    await search(label);
    expect(screen.queryByRole("switch", { name: "Allow Geo to execute " + label })).not.toBeInTheDocument();
  }
  await search("Unregistered");
  fireEvent.click(read("Unregistered link"));
  expect(screen.queryByRole("switch", { name: "Allow Geo to execute Unregistered link" })).not.toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("bulk enables eligible visible controls, reviews risk individually and saves in one update", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await search("search");
  fireEvent.keyDown(screen.getByRole("button", { name: "Element actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Select shown" }));
  expect(screen.getByText("2 selected")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Allow execution" }));
  expect(execute("Supplier search")).toBeChecked();
  expect(execute("Stock search")).toBeChecked();
  const dialog = edit("Supplier search");
  expect(dialog.getByLabelText("Risk")).toHaveValue("unknown");
  fireEvent.change(dialog.getByLabelText("Risk"), { target: { value: "low" } });
  close();
  save();
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledExactlyOnceWith("policy-revision", {
    ...initial.policy, controls: [other,
      { siteId: "site", pageId: "inventory", risk: "low", rule: { page: "/inventory", targetId: "supplier-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Supplier search", allowedValues: [] } },
      { siteId: "site", pageId: "inventory", risk: "unknown", rule: { page: "/inventory", targetId: "stock-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Stock search", allowedValues: [] } },
    ],
  }));
  expect(update).not.toHaveBeenCalled(); expect(approve).not.toHaveBeenCalled();
});

it("requires distinct choices and keeps staged edits after a validation error", async () => {
  const { updateExecutionPolicy } = setup();
  await search("Warehouse");
  fireEvent.click(execute("Warehouse")); save();
  expect(await screen.findByText(/Enter 1–12 distinct approved choices for Warehouse/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
  const dialog = edit("Warehouse");
  fireEvent.change(dialog.getByLabelText("Approved choices (comma separated)"), { target: { value: "North, South" } });
  close(); save();
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    controls: [other, expect.objectContaining({ risk: "unknown", rule: expect.objectContaining({ allowedValues: ["North", "South"] }) })],
  })));
});

it("turning off a staged rule removes it without disturbing other pages", async () => {
  const { updateExecutionPolicy } = setup();
  await search("Supplier search");
  fireEvent.click(execute("Supplier search"));
  fireEvent.click(execute("Supplier search"));
  expect(execute("Supplier search")).not.toBeChecked();
  expect(screen.queryByRole("button", { name: "Save execution permissions" })).not.toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("preserves the 500-control policy limit", async () => {
  const controls = Array.from({ length: 499 }, (_, id) => ({ ...other, rule: { ...other.rule, targetId: String(id) } }));
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, controls } });
  await search("search");
  fireEvent.click(execute("Supplier search"));
  fireEvent.click(execute("Stock search"));
  save();
  expect(await screen.findByText(/workspace policy supports up to 500 controls/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("never automatically enables workspace-wide execution", async () => {
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, enabled: false } });
  await search("Reports");
  fireEvent.click(read("Reports"));
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({ enabled: false })));
});

it("removes a saved rule when its element is excluded and preserves other pages", async () => {
  const control: ExecutionPolicy["controls"][number] = { siteId: "site", pageId: "inventory", risk: "low",
    rule: { page: "/inventory", targetId: "supplier-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Supplier search", allowedValues: [] } };
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, controls: [other, control] } });
  await search("Supplier search");
  expect(execute("Supplier search")).toBeChecked();
  fireEvent.click(read("Supplier search"));
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledExactlyOnceWith("policy-revision", initial.policy));
});

it("does not rebind a staged rule to an element changed after it was reviewed", async () => {
  const { updateExecutionPolicy } = setup();
  await search("Supplier search");
  fireEvent.click(execute("Supplier search"));
  const dialog = edit("Supplier search");
  fireEvent.change(dialog.getByLabelText("Description"), { target: { value: "Changed behaviour" } });
  close();
  expect(screen.getByText("Review changed control")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  expect(await screen.findByText(/Review changed or unapproved controls/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});
