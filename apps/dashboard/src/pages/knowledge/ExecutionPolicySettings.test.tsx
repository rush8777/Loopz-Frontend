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
  await screen.findByText("Trusted Page");
  fireEvent.change(screen.getByRole("textbox", { name: "Search elements" }), { target: { value } });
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

it("enables verified navigation from the unified access picker and binds policy to the newly approved revision", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await search("Reports");
  expect(screen.queryByRole("button", { name: "Execution policy" })).not.toBeInTheDocument();
  expect(access("Reports")).toHaveValue("excluded");
  setAccess("Reports", "read");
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
    await search(label);
    expect(executeOption(label)).toBeDisabled();
  }
  await search("Unregistered");
  setAccess("Unregistered link", "read");
  expect(executeOption("Unregistered link")).toBeDisabled();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("bulk enables eligible visible controls, reviews risk individually and saves in one update", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await search("search");
  fireEvent.keyDown(screen.getByRole("button", { name: "Element actions" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Select shown" }));
  expect(screen.getByText("2 selected")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Allow execution" }));
  expect(access("Supplier search")).toHaveValue("execute");
  expect(access("Stock search")).toHaveValue("execute");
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
  setAccess("Warehouse", "execute"); save();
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
  setAccess("Supplier search", "execute");
  setAccess("Supplier search", "read");
  expect(access("Supplier search")).toHaveValue("read");
  expect(screen.queryByRole("button", { name: "Save execution permissions" })).not.toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("preserves the 500-control policy limit", async () => {
  const controls = Array.from({ length: 499 }, (_, id) => ({ ...other, rule: { ...other.rule, targetId: String(id) } }));
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, controls } });
  await search("search");
  setAccess("Supplier search", "execute");
  setAccess("Stock search", "execute");
  save();
  expect(await screen.findByText(/workspace policy supports up to 500 controls/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});

it("never automatically enables workspace-wide execution", async () => {
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, enabled: false } });
  await search("Reports");
  setAccess("Reports", "read");
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({ enabled: false })));
});

it("removes a saved rule when its element is excluded and preserves other pages", async () => {
  const control: ExecutionPolicy["controls"][number] = { siteId: "site", pageId: "inventory", risk: "low",
    rule: { page: "/inventory", targetId: "supplier-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Supplier search", allowedValues: [] } };
  const { updateExecutionPolicy } = setup({ ...initial, policy: { ...initial.policy, controls: [other, control] } });
  await search("Supplier search");
  expect(access("Supplier search")).toHaveValue("execute");
  setAccess("Supplier search", "excluded");
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledExactlyOnceWith("policy-revision", initial.policy));
});

it("does not rebind a staged rule to an element changed after it was reviewed", async () => {
  const { updateExecutionPolicy } = setup();
  await search("Supplier search");
  setAccess("Supplier search", "execute");
  const dialog = edit("Supplier search");
  fireEvent.change(dialog.getByLabelText("Description"), { target: { value: "Changed behaviour" } });
  close();
  expect(screen.getByText("Review changed control")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  expect(await screen.findByText(/Review changed or unapproved controls/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
});


it("allows a previously excluded eligible control to be configured in one action but does not grant unknown risk", async () => {
  const { updateExecutionPolicy } = setup();
  await search("Excluded control");
  expect(access("Excluded control")).toHaveValue("excluded");
  expect(executeOption("Excluded control")).not.toBeDisabled();
  setAccess("Excluded control", "execute");
  expect(access("Excluded control")).toHaveValue("execute");
  expect(screen.getByText("Manual only")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    controls: [other, expect.objectContaining({ risk: "unknown", rule: expect.objectContaining({ targetId: "excluded" }) })],
  })));
});

it("Trusted Page is a draft-only change and does not enable ordinary discovery or execution", async () => {
  const { updateExecutionPolicy, update, approve } = setup();
  await search("");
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
  await search("Reports");
  setAccess("Reports", "read");
  expect(access("Reports")).toHaveValue("execute");
  setAccess("Reports", "read");
  expect(access("Reports")).toHaveValue("read");
  fireEvent.click(screen.getByRole("button", { name: "Approve changes" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    controls: [other], denied: [{ siteId: "site", pageId: "inventory", controlId: "reports" }],
  })));
});
