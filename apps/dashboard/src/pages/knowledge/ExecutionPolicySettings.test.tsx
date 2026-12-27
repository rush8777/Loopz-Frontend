import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { ExecutionPolicy, ExecutionPolicyState, InterfaceDefinition, InterfaceElement, InterfacePageDetails, interfaceKnowledgeApi } from "@/api/interfaceKnowledge";
import { ExecutionPolicySettings } from "./ExecutionPolicySettings";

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
  const updateExecutionPolicy = vi.fn(async (_revision: string | null, policy: ExecutionPolicy) => ({ ...state, revision: "next-revision", policy }));
  const api = { executionPolicy: vi.fn().mockResolvedValue(state), updateExecutionPolicy } as unknown as ReturnType<typeof interfaceKnowledgeApi>;
  render(<ExecutionPolicySettings api={api} siteId="site" page={currentPage} />);
  return { updateExecutionPolicy, api };
}
async function open() {
  fireEvent.click(await screen.findByRole("button", { name: "Execution policy" }));
  return within(screen.getByRole("dialog", { name: "Execution policy" }));
}

it("selects multiple approved controls, reviews them, and saves a single revision-bound update", async () => {
  const { updateExecutionPolicy } = setup();
  const dialog = await open();
  expect(dialog.queryByRole("checkbox", { name: "Excluded control" })).not.toBeInTheDocument();
  expect(dialog.queryByRole("checkbox", { name: "Unresolved control" })).not.toBeInTheDocument();
  expect(dialog.queryByRole("checkbox", { name: "Inventory heading" })).not.toBeInTheDocument();
  fireEvent.click(dialog.getByRole("checkbox", { name: "Supplier search" }));
  fireEvent.click(dialog.getByRole("checkbox", { name: "In stock only" }));
  expect(dialog.getByText("2 selected")).toBeInTheDocument();
  expect(dialog.getByRole("button", { name: "Save policy" })).toBeDisabled();
  fireEvent.click(dialog.getByRole("button", { name: "Add selected controls (2)" }));
  expect(dialog.getByLabelText("Risk for Supplier search")).toHaveValue("unknown");
  expect(dialog.getByLabelText("Risk for In stock only")).toHaveValue("unknown");
  expect(dialog.queryByRole("checkbox", { name: "Supplier search" })).not.toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText("Risk for Supplier search"), { target: { value: "low" } });
  fireEvent.change(dialog.getByLabelText("Risk for In stock only"), { target: { value: "moderate" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save policy" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledExactlyOnceWith("policy-revision", {
    ...initial.policy, controls: [
      other,
      { siteId: "site", pageId: "inventory", risk: "low", rule: { page: "/inventory", targetId: "supplier-search", interfaceRevision: "page-revision", operation: "type", valuePolicy: "visitor_text", inputName: "Supplier search", allowedValues: [] } },
      { siteId: "site", pageId: "inventory", risk: "moderate", rule: { page: "/inventory", targetId: "in-stock", interfaceRevision: "page-revision", operation: "select", valuePolicy: "visitor_checkbox", inputName: "In stock only", allowedValues: [] } },
    ],
  }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("selects and deselects matching controls without losing selections in other filters", async () => {
  setup();
  const dialog = await open();
  fireEvent.click(dialog.getByRole("checkbox", { name: "In stock only" }));
  fireEvent.change(dialog.getByRole("textbox", { name: "Search approved controls" }), { target: { value: "search" } });
  fireEvent.click(dialog.getByRole("checkbox", { name: "Select all matching controls" }));
  expect(dialog.getByText("3 selected")).toBeInTheDocument();
  expect(dialog.getByRole("checkbox", { name: "Supplier search" })).toBeChecked();
  expect(dialog.getByRole("checkbox", { name: "Stock search" })).toBeChecked();
  fireEvent.click(dialog.getByRole("checkbox", { name: "Select all matching controls" }));
  expect(dialog.getByText("1 selected")).toBeInTheDocument();
  fireEvent.change(dialog.getByRole("textbox", { name: "Search approved controls" }), { target: { value: "" } });
  expect(dialog.getByRole("checkbox", { name: "In stock only" })).toBeChecked();
  expect(dialog.getByRole("checkbox", { name: "Select all matching controls" })).toHaveAttribute("aria-checked", "mixed");
});

it("requires explicit choice values before saving and preserves draft changes on validation errors", async () => {
  const { updateExecutionPolicy } = setup();
  const dialog = await open();
  fireEvent.click(dialog.getByRole("checkbox", { name: "Warehouse" }));
  fireEvent.click(dialog.getByRole("button", { name: "Add selected controls (1)" }));
  fireEvent.click(dialog.getByRole("button", { name: "Save policy" }));
  expect(await dialog.findByText(/Enter 1–12 distinct approved choices for Warehouse/)).toBeInTheDocument();
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
  fireEvent.change(dialog.getByLabelText("Approved choices for Warehouse"), { target: { value: "North, South" } });
  fireEvent.click(dialog.getByRole("button", { name: "Save policy" }));
  await waitFor(() => expect(updateExecutionPolicy).toHaveBeenCalledWith("policy-revision", expect.objectContaining({
    controls: [other, expect.objectContaining({ risk: "unknown", rule: expect.objectContaining({ allowedValues: ["North", "South"] }) })],
  })));
});

it("discards unsaved selections and rules when the dialog is cancelled", async () => {
  const { updateExecutionPolicy } = setup();
  let dialog = await open();
  fireEvent.click(dialog.getByRole("checkbox", { name: "Supplier search" }));
  fireEvent.click(dialog.getByRole("button", { name: "Add selected controls (1)" }));
  fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
  expect(updateExecutionPolicy).not.toHaveBeenCalled();
  dialog = await open();
  expect(dialog.getByText("0 selected")).toBeInTheDocument();
  expect(dialog.getByRole("checkbox", { name: "Supplier search" })).not.toBeChecked();
  expect(dialog.queryByLabelText("Risk for Supplier search")).not.toBeInTheDocument();
});

it("prevents adding more controls than the workspace policy limit", async () => {
  const controls = Array.from({ length: 499 }, (_, id) => ({ ...other, rule: { ...other.rule, targetId: String(id) } }));
  setup({ ...initial, policy: { ...initial.policy, controls } });
  const dialog = await open();
  fireEvent.click(dialog.getByRole("checkbox", { name: "Select all matching controls" }));
  expect(dialog.getByRole("button", { name: "Add selected controls (4)" })).toBeDisabled();
  expect(dialog.getByText(/workspace policy supports up to 500 controls/)).toBeInTheDocument();
});
