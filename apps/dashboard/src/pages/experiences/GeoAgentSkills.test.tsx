import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { GeoAgentSkills, SkillPreviewDiagnostics } from "./GeoAgentSkills";

const { list, createWorkflow, updateWorkflow, listPages, loadPage } = vi.hoisted(() => ({ list: vi.fn(), createWorkflow: vi.fn(), updateWorkflow: vi.fn(), listPages: vi.fn(), loadPage: vi.fn() }));
vi.mock("@/api/agentSkills", async importOriginal => ({
  ...await importOriginal<typeof import("@/api/agentSkills")>(),
  agentSkills: () => ({ list, createWorkflow, updateWorkflow }),
}));

vi.mock("@/api/interfaceKnowledge", () => ({ interfaceKnowledgeApi: () => ({ list: listPages, load: loadPage }) }));

beforeEach(() => { list.mockReset(); createWorkflow.mockReset(); updateWorkflow.mockReset(); });

it("loads and searches the site registry, exposes readiness, and selects explicitly", async () => {
  list.mockResolvedValue({ skills: [
    { id: "invoice", guideId: "g1", enabled: true, status: "ready", metadata: { name: "Create invoice", description: "Invoice", keywords: ["billing"] } },
    { id: "team", guideId: "g2", enabled: true, status: "failed", metadata: { name: "Invite teammate", description: "Invite a user", keywords: [] } },
  ] });
  const select = vi.fn();
  render(<MemoryRouter><GeoAgentSkills editable orgId="org" siteId="site" selected={[]} onChange={select} /></MemoryRouter>);
  const invoice = await screen.findByRole("checkbox", { name: /Create invoice Ready/ });
  expect(invoice).not.toBeChecked();
  expect(screen.getByText("Indexing failed")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Edit guide for Create invoice" })).toHaveAttribute("href", "/experiences/g1/edit");
  fireEvent.change(screen.getByLabelText("Search skills"), { target: { value: "billing" } });
  expect(screen.queryByText("Invite teammate")).not.toBeInTheDocument();
  fireEvent.click(invoice);
  expect(select).toHaveBeenCalledWith(["invoice"]);
});

it("displays the admin recommendation, evidence, and safe exclusion diagnostics", async () => {
  render(<SkillPreviewDiagnostics result={{
    message: "Create a customer invoice.", citations: [], permitted: true, retrievalMs: 13,
    decision: { decision: "recommend_skill", skillId: "invoice", reason: "Matches approved metadata." },
    actionDecision: { outcome: "interactive", resolution: "model", intent: "guide_workflow", candidateCount: 1, capability: "start_guide" },
    reasoning: { flags: ["corrected_decision"], providerCalls: 2, inputTokens: 20, outputTokens: 10, embeddingCalls: 0,
      embeddingTokens: 0, firstDeltaMs: 220, firstActionMs: 219, totalMs: 220 },
    candidates: [
      { id: "invoice", name: "Create invoice", score: 0.95, eligible: true },
      { id: "edit", name: "Edit invoice", score: 0.62, eligible: false, reason: "audience_restricted" },
    ],
    documentation: [{ title: "Invoice help", url: null, excerpt: "Open Billing.", score: 0.1 }],
  }} />);
  fireEvent.click(screen.getByText("Retrieval diagnostics"));
  expect(await screen.findByText("Recommend Create invoice")).toBeInTheDocument();
  expect(screen.getByText(/Excluded · Outside the guide audience/)).toBeInTheDocument();
  expect(screen.getByText("Retrieval 13 ms")).toBeInTheDocument();
  expect(screen.getByText("Open Billing.")).toBeInTheDocument();
  expect(screen.getByText("Interactive guidance offered")).toBeInTheDocument();
  expect(screen.getByText("First validated action 219 ms")).toBeInTheDocument();
  expect(screen.getByText("Correction requested")).toBeInTheDocument();
});

it("saves a standalone draft and requires a separate publish action", async () => {
  const draft = {
    metadata: { name: "Find invoices", description: "Find open invoices", intentExamples: ["Show my unpaid invoices"], keywords: [], preconditions: [] },
    instructions: "Open Billing and filter by Outstanding.", pages: [], mode: "guide", scope: [],
    requiredInputs: [], expectedOutcome: "Outstanding invoices appear.", completionEvents: [], handoffConditions: [],
  };
  list.mockResolvedValueOnce({ skills: [] }).mockResolvedValue({ skills: [{
    id: "workflow", draft, draftRevision: "reviewed", metadata: draft.metadata, guideId: null, status: "draft", enabled: false,
  }] });
  createWorkflow.mockResolvedValue({ id: "workflow" });
  updateWorkflow.mockResolvedValue({ id: "workflow" });
  render(<MemoryRouter><GeoAgentSkills editable orgId="org" siteId="site" selected={[]} onChange={vi.fn()} /></MemoryRouter>);
  await screen.findByText("Create a natural-language skill or enable Geo on a published guide.");
  fireEvent.click(screen.getByRole("button", { name: "New natural-language skill" }));
  for (const [label, value] of [
    ["Name", draft.metadata.name], ["Description", draft.metadata.description], ["Instructions", draft.instructions],
    ["Expected outcome", draft.expectedOutcome], ["Example requests (one per line)", draft.metadata.intentExamples[0]],
  ]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save skill draft" }));
  await waitFor(() => expect(createWorkflow).toHaveBeenCalledWith(draft));
  expect(updateWorkflow).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole("button", { name: "Edit skill" }));
  fireEvent.click(screen.getByRole("button", { name: "Publish saved draft" }));
  await waitFor(() => expect(updateWorkflow).toHaveBeenCalledWith("workflow", "reviewed", "publish", undefined));
});

it("requires an approved target and explicit effect review for an Execute draft", async () => {
  list.mockResolvedValue({ executionEnabled: true, skills: [] });
  listPages.mockResolvedValue([{ id: "billing", status: "ready", liveEnabled: true, route: "/billing", name: "Billing" }]);
  loadPage.mockResolvedValue({ active: { elements: [
    { id: "filter", role: "button", label: "Invoice filter", readable: true, selectors: ['[data-testid="invoice-filter"]'] },
    { id: "private", role: "button", label: "Hidden control", readable: false, selectors: ['[data-testid="private"]'] },
  ] } });
  createWorkflow.mockResolvedValue({ id: "workflow" });
  render(<MemoryRouter><GeoAgentSkills editable orgId="org" siteId="site" selected={[]} onChange={vi.fn()} /></MemoryRouter>);
  await screen.findByText("Create a natural-language skill or enable Geo on a published guide.");
  fireEvent.click(screen.getByRole("button", { name: "New natural-language skill" }));
  for (const [label, value] of [
    ["Name", "Filter invoices"], ["Description", "Filter invoice results"], ["Instructions", "Open the invoice filter."],
    ["Expected outcome", "Filter options appear."], ["Example requests (one per line)", "Open my invoice filter"],
  ]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.change(screen.getByRole("combobox", { name: "Mode" }), { target: { value: "execute" } });
  fireEvent.click(screen.getByRole("button", { name: "Add interaction" }));
  await screen.findByRole("option", { name: "Billing (/billing)" });
  fireEvent.change(screen.getByRole("combobox", { name: "Approved page" }), { target: { value: "/billing" } });
  await screen.findByRole("option", { name: "Invoice filter (button)" });
  expect(screen.queryByRole("option", { name: /Hidden control/ })).toBeNull();
  const review = screen.getByRole("checkbox", { name: /I verified this interaction/ });
  expect(review).toBeDisabled();
  fireEvent.change(screen.getByRole("combobox", { name: "Approved interface target" }), { target: { value: "filter" } });
  expect(review).toBeEnabled();
  fireEvent.click(review);
  fireEvent.click(screen.getByRole("button", { name: "Save skill draft" }));
  await waitFor(() => expect(createWorkflow).toHaveBeenCalledWith(expect.objectContaining({
    mode: "execute", scope: [{ page: "/billing", targetId: "filter", operation: "click", allowedValues: [], reviewed: true }],
  })));
});
