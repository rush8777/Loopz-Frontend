import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ExecutionPolicy, ExecutionPolicyState, InterfaceDefinition, InterfaceElement, InterfacePageDetails, interfaceKnowledgeApi } from "@/api/interfaceKnowledge";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { interfaceKnowledgeApi as apiFactory } from "@/api/interfaceKnowledge";
import { useWorkspace } from "@/auth/WorkspaceContext";
import { InterfaceKnowledgePage } from "./InterfaceKnowledgePage";
import { WebsiteExecutionSettings } from "./ExecutionPolicySettings";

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
    element("supplier-search", "Supplier search", "textbox", { semantic: { basis: "supplier", goals: [], suggestedRisk: "low", evidence: { kind: "documentation", id: "doc" } } }),
    element("stock-search", "Stock search", "textbox", { semantic: { basis: "stock", goals: [], suggestedRisk: "low", evidence: { kind: "documentation", id: "doc" } } }),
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
async function openControls() {
  await screen.findByText("Trusted Page");
  const group = screen.getByText("Controls");
  if (!group.closest("details")?.open) fireEvent.click(group);
}
const access = (label: string) => screen.getByRole("combobox", { name: "Access for " + label });
const setAccess = (label: string, value: string) => fireEvent.change(access(label), { target: { value } });
const executeOption = (label: string) => within(access(label)).getByRole("option", { name: "Execute" });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save execution permissions" }));
function edit(label: string) {
  fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + label + " ") }));
  return within(screen.getByRole("dialog"));
}
const close = () => fireEvent.click(screen.getByRole("button", { name: "Back to elements" }));

it("saves website defaults separately and preserves other sites and page overrides", async () => {
  const sibling = { siteId: "other", autoApprove: false, navigation: true, inputs: false };
  const policy: ExecutionPolicy = { ...initial.policy, websites: [sibling], pages: [{ siteId: "site", pageId: "inventory", access: "read" }] };
  const updateExecutionPolicy = vi.fn(async (_revision: string | null, next: ExecutionPolicy) => ({ ...initial, policy: next }));
  vi.mocked(apiFactory).mockReturnValue({ executionPolicy: async () => ({ ...initial, policy }), updateExecutionPolicy } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  render(<WebsiteExecutionSettings orgId="org" siteId="site" />);
  const mode = await screen.findByRole("combobox", { name: "Unregistered links" });
  fireEvent.change(mode, { target: { value: "ask" } });
  for (const name of ["Automatically approve scans", "Verified navigation", "Search fields and tabs"]) {
    fireEvent.click(screen.getByRole("switch", { name }));
  }
  fireEvent.click(screen.getByRole("button", { name: "Save website defaults" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", { ...policy,
    websites: [sibling, { siteId: "site", autoApprove: true, navigation: true, inputs: true, navigationMode: "ask" }] }));
});

it("applies a page default while preserving per-control access choices", async () => {
  const { updateExecutionPolicy, update } = setup();
  await openControls();
  const picker = screen.getByRole("combobox", { name: "Page access" });
  fireEvent.change(picker, { target: { value: "execute" } });
  expect(access("Supplier search")).toHaveValue("execute");
  expect(access("Stock search")).toHaveValue("execute");
  expect(access("Excluded control")).toHaveValue("excluded");
  setAccess("Supplier search", "read");
  expect(access("Supplier search")).toHaveValue("read");
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    pages: [{ siteId: "site", pageId: "inventory", access: "execute" }],
    denied: [{ siteId: "site", pageId: "inventory", controlId: "supplier-search" }], controls: [other],
  })));
  expect(update.mock.calls[0][1].draft).toMatchObject({ liveEnabled: true, ordinaryDiscovery: true });
});

it("excludes the page without publishing the draft", async () => {
  const { update, approve, updateExecutionPolicy } = setup();
  await openControls();
  fireEvent.change(screen.getByRole("combobox", { name: "Page access" }), { target: { value: "exclude" } });
  fireEvent.click(screen.getByRole("button", { name: "Exclude page" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("inventory", { version: 2, enabled: false }));
  expect(approve).not.toHaveBeenCalled();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("enables verified navigation from the unified access picker and binds policy to the newly approved revision", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await openControls();
  expect(screen.queryByRole("button", { name: "Execution policy" })).not.toBeInTheDocument();
  expect(access("Reports")).toHaveValue("excluded");
  setAccess("Reports", "execute");
  expect(access("Reports")).toHaveValue("execute");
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

it("does not authorize unresolved or unregistered controls or headings", async () => {
  const { updateExecutionPolicy } = setup();
  for (const label of ["Unresolved control", "Inventory heading"]) {
    await openControls();
    expect(executeOption(label)).toBeDisabled();
  }
  await openControls();
  setAccess("Unregistered link", "read");
  expect(executeOption("Unregistered link")).toBeDisabled();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("bulk enables eligible visible controls and saves in one update", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await openControls();
  fireEvent.click(screen.getByRole("button", { name: "Select" }));
  fireEvent.click(screen.getByRole("button", { name: "Supplier search textbox" }));
  fireEvent.click(screen.getByRole("button", { name: "Stock search textbox" }));
  expect(screen.getByText("2 selected")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Allow execution" }));
  expect(access("Supplier search")).toHaveValue("execute");
  expect(access("Stock search")).toHaveValue("execute");
  expect(screen.queryByLabelText("Risk")).not.toBeInTheDocument();
  save();
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledExactlyOnceWith("policy-revision", {
    ...initial.policy, controls: [other,
      { siteId: "site", pageId: "inventory", risk: "low", rule: { page: "/inventory", targetId: "supplier-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Supplier search", allowedValues: [] } },
      { siteId: "site", pageId: "inventory", risk: "low", rule: { page: "/inventory", targetId: "stock-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Stock search", allowedValues: [] } },
    ],
  }));
  expect(update).not.toHaveBeenCalled(); expect(approve).not.toHaveBeenCalled();
});

it("keeps unreviewed choices manual without asking administrators to type a list", async () => {
  setup();
  await openControls();
  expect(executeOption("Warehouse")).toBeDisabled();
});

it("turning off a staged rule removes it without disturbing other pages", async () => {
  const { updateExecutionPolicy } = setup();
  await openControls();
  setAccess("Supplier search", "execute");
  setAccess("Supplier search", "read");
  expect(access("Supplier search")).toHaveValue("read");
  expect(screen.queryByRole("button", { name: "Save execution permissions" })).not.toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("preserves the 500-control policy limit", async () => {
  const controls = Array.from({ length: 499 }, (_, id) => ({ ...other, rule: { ...other.rule, targetId: String(id) } }));
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, controls } });
  await openControls();
  setAccess("Supplier search", "execute");
  setAccess("Stock search", "execute");
  save();
  expect(await screen.findByText(/workspace policy supports up to 500 controls/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("never automatically enables workspace-wide execution", async () => {
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, enabled: false } });
  await openControls();
  setAccess("Reports", "execute");
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({ enabled: false })));
});

it("removes a saved rule when its element is excluded and preserves other pages", async () => {
  const control: ExecutionPolicy["controls"][number] = { siteId: "site", pageId: "inventory", risk: "low",
    rule: { page: "/inventory", targetId: "supplier-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Supplier search", allowedValues: [] } };
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, controls: [other, control] } });
  await openControls();
  expect(access("Supplier search")).toHaveValue("execute");
  setAccess("Supplier search", "excluded");
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledExactlyOnceWith("policy-revision", initial.policy));
});

it("does not rebind a staged rule to an element changed after it was reviewed", async () => {
  const { updateExecutionPolicy } = setup();
  await openControls();
  setAccess("Supplier search", "execute");
  const dialog = edit("Supplier search");
  fireEvent.change(dialog.getByLabelText("Description"), { target: { value: "Changed behaviour" } });
  close();
  expect(screen.getByText("Review changed control")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  expect(await screen.findByText(/Review changed or unapproved controls/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});


it("renews a stale input permission with one Execute choice", async () => {
  const control: ExecutionPolicy["controls"][number] = { siteId: "site", pageId: "inventory", risk: "unknown",
    rule: { page: "/inventory", targetId: "supplier-search", interfaceRevision: "old", operation: "type",
      valuePolicy: "visitor_text", inputName: "Supplier search", allowedValues: [] } };
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, controls: [other, control] } });
  await openControls();
  expect(access("Supplier search")).toHaveValue("read");
  setAccess("Supplier search", "execute");
  save();
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    controls: [other, { ...control, risk: "low", rule: { ...control.rule, interfaceRevision: page.revision } }],
  })));
});

it("keeps unknown buttons manual", async () => {
  setup();
  await openControls();
  expect(executeOption("Excluded control")).toBeDisabled();
});

it("offers direct execution for an approved low-risk checkbox with no selector", async () => {
  const elements = definition.elements.map(item => item.id !== "in-stock" ? item : {
    ...item, selectors: [], semantic: { basis: "basis", goals: [], suggestedRisk: "low" as const,
      evidence: { kind: "documentation" as const, id: "doc" } },
  });
  const active = { ...definition, elements };
  const { updateExecutionPolicy } = setup(initial, { ...page, active, draft: active });
  await openControls();
  setAccess("In stock only", "execute");
  save();
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    controls: [other, expect.objectContaining({ liveMatch: true, risk: "low", rule: expect.objectContaining({ valuePolicy: "visitor_checkbox" }) })],
  })));
});

it("Trusted Page is a draft-only change and does not enable ordinary discovery or execution", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await openControls();
  expect(screen.queryByText("Enable workspace execution")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Trusted Page" }));
  expect(update).not.toHaveBeenCalled();
  expect(approve).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(update).toHaveBeenCalledWith("inventory", expect.objectContaining({
    draft: expect.objectContaining({ mode: "live", liveEnabled: true, discoverEnabled: true }),
  })));
  expect(update.mock.calls[0][1].draft?.ordinaryDiscovery).toBeFalsy();
  await waitFor(() => expect(approve).toHaveBeenCalled());
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("inherits verified navigation and saves a read-only exception without creating individual grants", async () => {
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy,
    websites: [{ siteId: "site", autoApprove: true, navigation: true, inputs: true }],
  } });
  await openControls();
  setAccess("Reports", "execute");
  expect(access("Reports")).toHaveValue("execute");
  setAccess("Reports", "read");
  expect(access("Reports")).toHaveValue("read");
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    controls: [other], denied: [{ siteId: "site", pageId: "inventory", controlId: "reports" }],
  })));
});
