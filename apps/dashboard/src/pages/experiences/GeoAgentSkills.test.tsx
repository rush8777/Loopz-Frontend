import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { GeoAgentSkills, SkillPreviewDiagnostics } from "./GeoAgentSkills";

const { list, createWorkflow, updateWorkflow, generate, recording, listPages, loadPage } = vi.hoisted(() => ({ list: vi.fn(), createWorkflow: vi.fn(), updateWorkflow: vi.fn(), generate: vi.fn(), recording: vi.fn(), listPages: vi.fn(), loadPage: vi.fn() }));
vi.mock("@/api/agentSkills", async importOriginal => ({
  ...await importOriginal<typeof import("@/api/agentSkills")>(),
  agentSkills: () => ({ list, createWorkflow, updateWorkflow, generate, recording }),
}));

vi.mock("@/api/interfaceKnowledge", () => ({ interfaceKnowledgeApi: () => ({ list: listPages, load: loadPage }) }));

beforeEach(() => { list.mockReset(); createWorkflow.mockReset(); updateWorkflow.mockReset(); generate.mockReset(); recording.mockReset(); listPages.mockReset(); loadPage.mockReset(); });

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
  fireEvent.click(screen.getByRole("button", { name: "Enter details manually" }));
  fireEvent.click(screen.getByText("Advanced settings"));
  for (const [label, value] of [
    ["Name", draft.metadata.name], ["Description", draft.metadata.description], ["Instructions", draft.instructions],
    ["Expected outcome", draft.expectedOutcome], ["Example requests (one per line)", draft.metadata.intentExamples[0]],
  ]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Save skill draft" }));
  await waitFor(() => expect(createWorkflow).toHaveBeenCalledWith(draft));
  expect(updateWorkflow).not.toHaveBeenCalled();
  await screen.findByText("Draft saved.");
  fireEvent.click(screen.getByRole("button", { name: "Publish saved draft" }));
  await waitFor(() => expect(updateWorkflow).toHaveBeenCalledWith("workflow", "reviewed", "publish", undefined));
});

it("requires an approved target and explicit effect review for an Execute draft", async () => {
  list.mockResolvedValue({ executionEnabled: true, skills: [] });
  listPages.mockResolvedValue([{ id: "billing", status: "ready", liveEnabled: true, route: "/billing", name: "Billing", revision: "current" }]);
  loadPage.mockResolvedValue({ active: { elements: [
    { id: "filter", role: "button", label: "Invoice filter", readable: true, selectors: ['[data-testid="invoice-filter"]'] },
    { id: "private", role: "button", label: "Hidden control", readable: false, selectors: ['[data-testid="private"]'] },
  ] } });
  createWorkflow.mockResolvedValue({ id: "workflow" });
  render(<MemoryRouter><GeoAgentSkills editable orgId="org" siteId="site" selected={[]} onChange={vi.fn()} /></MemoryRouter>);
  await screen.findByText("Create a natural-language skill or enable Geo on a published guide.");
  fireEvent.click(screen.getByRole("button", { name: "New natural-language skill" }));
  fireEvent.click(screen.getByRole("button", { name: "Enter details manually" }));
  fireEvent.click(screen.getByText("Advanced settings"));
  for (const [label, value] of [
    ["Name", "Filter invoices"], ["Description", "Filter invoice results"], ["Instructions", "Open the invoice filter."],
    ["Expected outcome", "Filter options appear."], ["Example requests (one per line)", "Open my invoice filter"],
  ]) fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.change(screen.getByRole("combobox", { name: "Mode" }), { target: { value: "execute" } });
  fireEvent.click(screen.getByRole("button", { name: "Add interaction" }));
  fireEvent.click(screen.getByText("Edit interaction"));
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
    mode: "execute", scope: [{ page: "/billing", targetId: "filter", operation: "click", allowedValues: [], interfaceRevision: "current", reviewed: true }],
  })));
});

it("keeps the objective through clarification and opens generated drafts for review", async () => {
  list.mockResolvedValue({ skills: [] });
  generate.mockRejectedValueOnce(new Error("Try again.")).mockResolvedValueOnce({ question: "Which invoices?" }).mockResolvedValueOnce({
    draft: { metadata: { name: "Find invoices", description: "Locate open invoices", intentExamples: ["Find invoices"], keywords: [], preconditions: [] },
      mode: "guide", pages: ["/billing"], scope: [], instructions: "Open Billing.", expectedOutcome: "Open invoices appear.",
      requiredInputs: [], completionEvents: [], handoffConditions: [] },
    proposals: [{ label: "Invoice filter", page: "/billing", operation: "click" }],
  });
  const composer = <MemoryRouter><GeoAgentSkills editable orgId="org" siteId="site" administratorId="composer-recovery-test" selected={[]} onChange={vi.fn()} /></MemoryRouter>;
  let mounted = render(composer);
  fireEvent.click(await screen.findByRole("button", { name: "New natural-language skill" }));
  expect(screen.queryByLabelText("Name")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  const objective = "Help me find invoices";
  fireEvent.change(screen.getByLabelText("What should Geo help users accomplish?"), { target: { value: objective } });
  fireEvent.change(screen.getByLabelText(/What should happen at the end/), { target: { value: "Outstanding invoices are visible." } });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByRole("radio", { name: /Guide the visitor/ })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByLabelText("What should Geo help users accomplish?")).toHaveValue(objective);
  expect(screen.getByLabelText(/What should happen at the end/)).toHaveValue("Outstanding invoices are visible.");
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByRole("heading", { name: "Give Geo context" })).toHaveFocus();
  const generateButton = screen.getByRole("button", { name: "Generate from existing knowledge" });
  fireEvent.click(generateButton);
  expect(await screen.findByRole("alert")).toHaveTextContent("Try again.");
  fireEvent.click(generateButton);
  const answer = await screen.findByLabelText("Which invoices?");
  expect(screen.getByRole("button", { name: "Continue with answer" })).toBeDisabled();
  fireEvent.change(answer, { target: { value: "Open invoices" } });
  mounted.unmount();
  mounted = render(composer);
  expect(await screen.findByLabelText("Which invoices?")).toHaveValue("Open invoices");
  fireEvent.click(screen.getByRole("button", { name: "Continue with answer" }));
  await screen.findByText("Review Skill");
  expect(screen.getByLabelText("Name", { exact: true })).toHaveValue("Find invoices");
  expect(screen.getByText(/Invoice filter/)).toBeInTheDocument();
  expect(generate).toHaveBeenLastCalledWith({ objective: objective + "\nExpected outcome: Outstanding invoices are visible.", mode: "guide", answer: "Which invoices? Open invoices" });
  fireEvent.change(screen.getByLabelText("Name", { exact: true }), { target: { value: "Review outstanding invoices" } });
  mounted.unmount();
  render(composer);
  expect(await screen.findByLabelText("Name", { exact: true })).toHaveValue("Review outstanding invoices");
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  fireEvent.click(screen.getByRole("button", { name: "Return to review" }));
  expect(screen.getByLabelText("Name", { exact: true })).toHaveValue("Review outstanding invoices");
  expect(generate).toHaveBeenCalledTimes(3);
  expect(createWorkflow).not.toHaveBeenCalled();
});

it("restores recorded proposals on reopening and permits bound visitor inputs after review", async () => {
  const { GeoWorkflowSkillEditor } = await import("./GeoWorkflowSkillEditor");
  const draft = {
    metadata: { name: "Prepare details", description: "Prepare the details form", intentExamples: ["Prepare details"], keywords: [], preconditions: [] },
    instructions: "Enter the name and review the details.", pages: ["/details"], mode: "execute" as const,
    scope: [{ page: "/details", targetId: "name", operation: "type" as const, allowedValues: [], reviewed: true as const,
      interfaceRevision: "current", valuePolicy: "visitor_text" as const, inputName: "Name" }],
    evidence: { recording: { id: "recording", revision: 3, targets: 3 }, proposals: [
      { label: "Name", page: "/details", targetId: "name", operation: "type", status: "proposed" as const },
      { label: "Unknown control", page: "/details", issue: "Could not match an approved target." },
    ] },
    requiredInputs: ["Name"], expectedOutcome: "Details ready for review.", completionEvents: [], handoffConditions: [],
  };
  const skill = { id: "workflow", revision: "rev", draftRevision: "reviewed", draft, metadata: draft.metadata,
    guideId: null, guideVersionId: null, status: "draft" as const, enabled: false };
  list.mockResolvedValue({ skills: [skill] });
  listPages.mockResolvedValue([{ id: "details", status: "ready", liveEnabled: true, route: "/details", name: "Details", revision: "current" }]);
  loadPage.mockResolvedValue({ active: { elements: [{ id: "name", role: "textbox", label: "Name", readable: true, selectors: ['[data-testid="name"]'] }] } });
  updateWorkflow.mockResolvedValue({ id: "workflow" });
  render(<GeoWorkflowSkillEditor orgId="org" siteId="site" skill={skill} executionEnabled onClose={vi.fn()} onChanged={vi.fn()} onSelect={vi.fn()} />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Workflow" }), { button: 0, ctrlKey: false });
  expect(screen.getByText("Recording saved · 3 captured controls")).toBeInTheDocument();
  expect(screen.getByText("Unknown control")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByRole("button", { name: "Publish saved draft" })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: "Publish saved draft" }));
  await waitFor(() => expect(updateWorkflow).toHaveBeenCalledWith("workflow", "reviewed", "publish", undefined));
});

it("recovers an explicitly identified finished recording into a legacy review draft without publishing", async () => {
  const { GeoWorkflowSkillEditor } = await import("./GeoWorkflowSkillEditor");
  const draft = {
    metadata: { name: "Prepare details", description: "Prepare the details form", intentExamples: ["Prepare details"], keywords: [], preconditions: [] },
    instructions: "Enter the name.", pages: ["/details"], mode: "execute" as const, scope: [],
    requiredInputs: [], expectedOutcome: "Details ready.", completionEvents: [], handoffConditions: [],
  };
  const skill = { id: "legacy", revision: "rev", draftRevision: "saved", draft, metadata: draft.metadata,
    guideId: null, guideVersionId: null, status: "draft" as const, enabled: false };
  const evidence = { recording: { id: "original", revision: 3, targets: 1 }, proposals: [{ label: "Name", page: "/details", operation: "type", targetId: "name" }] };
  list.mockResolvedValue({ skills: [skill] });
  listPages.mockResolvedValue([]);
  recording.mockResolvedValueOnce({ revision: 2, targets: 1, finished: false }).mockResolvedValueOnce({ revision: 3, targets: 1, finished: true });
  generate.mockResolvedValue({ draft: { ...draft, evidence }, proposals: evidence.proposals });
  render(<GeoWorkflowSkillEditor orgId="org" siteId="site" skill={skill} executionEnabled recordingEnabled onClose={vi.fn()} onChanged={vi.fn()} onSelect={vi.fn()} />);
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Workflow" }), { button: 0, ctrlKey: false });
  fireEvent.click(screen.getByText("Recover an existing recording"));
  fireEvent.change(screen.getByLabelText("Original recording ID"), { target: { value: "original" } });
  fireEvent.click(screen.getByRole("button", { name: "Regenerate from recording" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Choose a finished Skill recording");
  expect(generate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Regenerate from recording" }));
  expect(await screen.findByText("Recording saved · 1 captured controls")).toBeInTheDocument();
  expect(generate).toHaveBeenCalledWith({ objective: "Enter the name.\nExpected outcome: Details ready.", mode: "execute", captureId: "original", captureRevision: 3 });
  expect(screen.getByRole("button", { name: "Save skill draft" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Publish saved draft" })).toBeDisabled();
  expect(updateWorkflow).not.toHaveBeenCalled();
});
