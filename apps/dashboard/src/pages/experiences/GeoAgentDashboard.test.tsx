import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/api/client";
import type { Experience } from "@/types/experiences";
import type { GeoAgentDefinition } from "@/types/geoAgent";
import { GeoAgentDashboard } from "./GeoAgentDashboard";
import { geoAgentPages, geoAgentLegacyPaths } from "@/lib/geoAgentNavigation";

const api = vi.hoisted(() => ({
  list: vi.fn(), create: vi.fn(), update: vi.fn(), publish: vi.fn(), pause: vi.fn(), segments: vi.fn(), sources: vi.fn(), skills: vi.fn(), metrics: vi.fn(), preview: vi.fn(), interfacePages: vi.fn(),
}));
const workspace = vi.hoisted(() => ({ orgId: "org", siteId: "site-a", role: "OWNER" }));

vi.mock("@/auth/AuthContext", () => ({ useAuth: () => ({ user: { id: "user" } }) }));
vi.mock("@/auth/WorkspaceContext", () => ({ useWorkspace: () => ({
  currentOrg: { orgId: workspace.orgId, role: workspace.role }, currentSite: { id: workspace.siteId, name: workspace.siteId },
}) }));
vi.mock("@/api/experiences", () => ({ listExperiences: api.list, createExperience: api.create, updateExperience: api.update, publishExperience: api.publish, pauseExperience: api.pause }));
vi.mock("@/api/interfaceKnowledge", async importOriginal => ({
  ...await importOriginal<typeof import("@/api/interfaceKnowledge")>(), interfaceKnowledgeApi: () => ({ list: api.interfacePages }),
}));
vi.mock("@/api/pages", () => ({ listPages: async () => ({ pages: [] }) }));
vi.mock("@/api/segments", () => ({ listSegments: api.segments }));
vi.mock("@/api/knowledge", () => ({ knowledgeApi: () => ({ list: api.sources }) }));
vi.mock("@/api/agentSkills", async importOriginal => ({
  ...await importOriginal<typeof import("@/api/agentSkills")>(), agentSkills: () => ({ list: api.skills }),
}));
vi.mock("@/api/geoAgent", () => ({ getGeoAgentMetrics: api.metrics, previewGeoAgent: api.preview }));

const time = "2026-01-01T00:00:00.000Z";

function agent(id: string, name: string, siteId = "site-a", status: Experience["status"] = "draft"): Experience {
  const definition: GeoAgentDefinition = {
    geoAgent: { schemaVersion: 1, enabled: true, showLauncher: true, persistence: "tab", sourceIds: [],
      instructions: "", fallback: "Try again", appearance: { name, brandColor: "#123456", theme: "system", launcher: "icon", launcherLabel: "Ask Geo", position: "bottom-right", welcome: "How can I help?", placeholder: "Ask", suggestions: [] } },
    targeting: { pageRules: [], audience: { type: "all" }, trigger: { type: "page_load" }, frequency: { mode: "every_time" }, priority: 0 },
  };
  const draftVersion = { id: `draft-${id}`, experienceId: id, versionNumber: 1, revision: 1, state: "draft" as const, definition, createdBy: "user", createdAt: time, publishedAt: null };
  const publishedVersion = status === "draft" ? null : { ...draftVersion, id: `published-${id}`, state: "published" as const, publishedAt: time };
  return { id, siteId, name, status, kind: "widget", widgetType: "geo_agent", builderMode: "geo_agent", buildPageId: null, buildUrl: null,
    createdBy: "user", createdAt: time, updatedAt: time, publishedVersionId: publishedVersion?.id ?? null, draftVersion, publishedVersion };
}

const page = (initialPath = geoAgentPages[0].path as string) => <MemoryRouter initialEntries={[initialPath]}>
  <nav>{geoAgentPages.map(item => <Link key={item.id} to={item.path}>{item.label}</Link>)}</nav>
  <Routes><Route element={<GeoAgentDashboard />}>
    {geoAgentPages.map(item => <Route key={item.id} path={item.path} element={null} />)}
    {geoAgentLegacyPaths.map(path => <Route key={path} path={path} element={null} />)}
  </Route></Routes>
</MemoryRouter>;

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(workspace, { orgId: "org", siteId: "site-a", role: "OWNER" });
  api.segments.mockResolvedValue({ segments: [] });
  api.sources.mockResolvedValue([]);
  api.skills.mockResolvedValue({ skills: [] });
  api.metrics.mockResolvedValue(null);
  api.interfacePages.mockResolvedValue([]);
});

it("sets up the first agent once, then opens its editor in place", async () => {
  api.list.mockResolvedValue({ experiences: [] });
  const created = agent("new", "Billing helper");
  let finish!: (value: Experience) => void;
  api.create.mockReturnValue(new Promise<Experience>(resolve => { finish = resolve; }));
  render(page());

  const setup = await screen.findByRole("button", { name: "Set up Geo Agent" });
  fireEvent.change(screen.getByLabelText("Agent name"), { target: { value: "  Billing helper  " } });
  fireEvent.click(setup);
  fireEvent.click(setup);
  expect(api.create).toHaveBeenCalledExactlyOnceWith("org", "site-a", {
    name: "Billing helper", kind: "widget", widgetType: "geo_agent", builderMode: "geo_agent", template: "blank", useBuildPageAsTarget: false,
  });
  await act(async () => finish(created));
  expect(await screen.findByRole("heading", { name: "Billing helper" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Set up Geo Agent" })).toBeNull();
  expect(api.publish).not.toHaveBeenCalled();
});

it("opens the agent created by another administrator and keeps setup hidden from viewers", async () => {
  api.list.mockResolvedValueOnce({ experiences: [] }).mockResolvedValueOnce({ experiences: [agent("existing", "Billing")] });
  api.create.mockRejectedValue(new ApiError(409, { error: "geo_agent_exists" }));
  const view = render(page());
  fireEvent.click(await screen.findByRole("button", { name: "Set up Geo Agent" }));
  expect(await screen.findByRole("heading", { name: "Billing" })).toBeVisible();
  expect(api.list).toHaveBeenCalledTimes(2);

  workspace.role = "VIEWER";
  workspace.siteId = "site-b";
  api.list.mockResolvedValue({ experiences: [] });
  view.rerender(page());
  expect(await screen.findByText("A workspace administrator can set up the assistant for this site.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Set up Geo Agent" })).toBeNull();
});

it("previews the draft launcher text and toggles the chat with keyboard focus", async () => {
  api.list.mockResolvedValue({ experiences: [agent("a", "Billing")] });
  api.preview.mockResolvedValue({ message: "Open Billing for your invoices.", citations: [] });
  render(page("/experiences/geo-agents/appearance"));

  fireEvent.click(await screen.findByRole("button", { name: "Launcher" }));
  fireEvent.change(await screen.findByLabelText("Geo presentation"), { target: { value: "side" } });
  const style = await screen.findByLabelText("Launcher style");
  fireEvent.change(style, { target: { value: "label" } });
  fireEvent.change(screen.getByLabelText("Launcher label"), { target: { value: "Help with billing" } });
  const preview = within(screen.getByRole("region", { name: "Widget preview" }));
  const collapse = preview.getByRole("button", { name: "Collapse chat preview" });
  expect(preview.getByRole("link", { name: "Movcues" })).toHaveAttribute("href", "https://movcues.com/");
  fireEvent.click(collapse);
  const launcher = preview.getByRole("button", { name: "Help with billing · Chat with Billing" });
  expect(launcher).toHaveTextContent("Help with billing");
  expect(launcher).toHaveAttribute("aria-expanded", "false");
  expect(launcher).toHaveFocus();
  fireEvent.click(launcher);
  expect(launcher).toHaveAttribute("inert");
  const input = preview.getByRole("textbox", { name: "Preview question" });
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "Where are my invoices?" } });
  fireEvent.click(preview.getByRole("button", { name: "Ask" }));
  expect(await preview.findByText("Open Billing for your invoices.")).toBeVisible();
  fireEvent.keyDown(input, { key: "Escape" });
  expect(launcher).toHaveFocus();
});

it("uses the overview as a hub for live preview and agent settings", async () => {
  const billing = agent("a", "Billing");
  api.list.mockResolvedValue({ experiences: [billing] });
  const view = render(page());

  const manage = within(await screen.findByRole("navigation", { name: "Manage agent" }));
  expect(within(screen.getByRole("region", { name: "Widget preview" })).getByRole("textbox", { name: "Preview question" })).toBeVisible();
  for (const item of geoAgentPages.filter(item => item.id !== "overview")) {
    expect(manage.getByRole("link", { name: item.label })).toHaveAttribute("href", item.path);
  }
  expect(manage.getByRole("link", { name: "Settings" })).toHaveAccessibleDescription(/All pages/);

  fireEvent.click(manage.getByRole("link", { name: "Settings" }));
  fireEvent.change(screen.getByLabelText("Assistant name"), { target: { value: "Billing assistant" } });
  fireEvent.click(screen.getByRole("button", { name: "Launcher" }));
  fireEvent.change(screen.getByLabelText("Geo presentation"), { target: { value: "side" } });
  fireEvent.change(screen.getByLabelText("Launcher style"), { target: { value: "label" } });
  fireEvent.click(screen.getByRole("link", { name: "Geo Agent overview" }));
  expect(within(screen.getByRole("region", { name: "Widget preview" })).getByText("Billing assistant")).toBeVisible();
  expect(within(screen.getByRole("navigation", { name: "Manage agent" })).getByRole("link", { name: "Settings" })).toHaveAccessibleDescription(/Icon \+ text/);
  expect(api.update).not.toHaveBeenCalled();

  workspace.role = "VIEWER";
  view.rerender(page());
  const readOnlyManage = within(screen.getByRole("navigation", { name: "Manage agent" }));
  expect(readOnlyManage.queryByRole("link", { name: "Knowledge" })).toBeNull();
  expect(readOnlyManage.getByRole("link", { name: "Activity" })).toHaveAccessibleDescription(/Admin access/);
});

it("selects a stable primary without exposing legacy agents and ignores responses from a previous site", async () => {
  const primary = agent("a", "Primary");
  const legacy = { ...agent("b", "Existing live agent", "site-a", "published"), updatedAt: "2026-11-01T00:00:00.000Z" };
  api.list.mockResolvedValueOnce({ experiences: [legacy, primary] });
  let finish!: (value: { experiences: Experience[] }) => void;
  api.list.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  api.list.mockResolvedValueOnce({ experiences: [agent("site-c-agent", "Another site’s agent", "site-c")] });
  const view = render(page());

  expect(await screen.findByRole("heading", { name: "Primary" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Review & publish" }));
  expect(await screen.findByText(/Another Geo Agent is published on this site/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(screen.getByText(/This site also has legacy agents/)).toBeVisible();
  expect(screen.queryByText("Existing live agent")).toBeNull();
  expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  expect(api.update).not.toHaveBeenCalled();
  expect(api.pause).not.toHaveBeenCalled();

  workspace.siteId = "site-b";
  view.rerender(page());
  expect(screen.queryByRole("heading", { name: "Existing live agent" })).toBeNull();
  workspace.siteId = "site-c";
  view.rerender(page());
  expect(await screen.findByRole("heading", { name: "Another site’s agent" })).toBeVisible();
  await act(async () => finish({ experiences: [agent("stale", "Stale agent", "site-b")] }));
  expect(screen.queryByRole("heading", { name: "Stale agent" })).toBeNull();
  expect(api.list).toHaveBeenLastCalledWith("org", "site-c", "widget", "geo_agent");
});

it("retains unsaved changes across pages, reuses Knowledge, and publishes one reviewed revision", async () => {
  const draft = agent("a", "Primary");
  api.list.mockResolvedValue({ experiences: [draft] });
  api.segments.mockResolvedValue({ segments: [{ id: "pro", name: "Pro members" }, { id: "beta", name: "Beta users" }] });
  api.sources.mockResolvedValue(["Docs", "FAQs"].map(name => ({ id: name, name, visibility: "public", enabled: true, status: "ready" })));
  api.skills.mockResolvedValue({ skills: ["Invoices", "Teams"].map(name => ({ id: name, guideId: name, enabled: true, status: "ready", metadata: { name, description: name, keywords: [] } })) });
  api.update.mockImplementation(async (_org, _site, _id, { definition }) => ({ ...draft, draftVersion: { ...draft.draftVersion, revision: 2, definition } }));
  api.publish.mockResolvedValue({ ...draft, status: "published" });
  api.metrics.mockResolvedValue({ conversations: 4, visitors: 2, messages: 5, responses: 5, failed: 0, helpful: 1,
    unhelpful: 0, answeredWithKnowledge: 5, tokens: 50, averageLatencyMs: 60, averageFirstDeltaMs: 30 });
  render(page("/experiences/geo-agents/appearance"));

  const open = (name: string) => fireEvent.click(screen.getByRole("link", { name }));
  fireEvent.change(await screen.findByLabelText("Assistant name"), { target: { value: "Invoice support" } });
  open("Knowledge");
  expect(await screen.findByRole("button", { name: "Add source" })).toBeVisible();
  for (const name of [/Docs/, /FAQs/]) fireEvent.click(await screen.findByRole("switch", { name }));
  open("Skills");
  for (const name of [/Invoices/, /Teams/]) fireEvent.click(await screen.findByRole("checkbox", { name }));
  open("Settings");
  fireEvent.click(screen.getByRole("button", { name: "Launcher" }));
  fireEvent.change(screen.getByLabelText("Product page"), { target: { value: "custom" } });
  fireEvent.change(screen.getByLabelText("Page rule 1 path"), { target: { value: "/billing" } });
  fireEvent.click(screen.getByRole("button", { name: "Add custom rule" }));
  fireEvent.change(screen.getByLabelText("Page rule 2 path"), { target: { value: "/settings" } });
  fireEvent.change(screen.getByLabelText("Who should see this?"), { target: { value: "segment_rules" } });
  fireEvent.click(screen.getByRole("button", { name: "Add Segment rule" }));
  fireEvent.click(screen.getByRole("button", { name: "Add Segment rule" }));
  fireEvent.change(screen.getByLabelText("Match"), { target: { value: "any" } });
  fireEvent.change(screen.getByLabelText("Segment rule 2 segment"), { target: { value: "beta" } });
  fireEvent.change(screen.getByLabelText("Segment rule 2 operator"), { target: { value: "not_matches" } });
  fireEvent.click(screen.getByRole("button", { name: "Advanced" }));
  fireEvent.change(screen.getByLabelText(/Visitor identity public key/), { target: { value: "test-public-key" } });
  open("Activity");
  expect(await screen.findByText("60 ms")).toBeVisible();
  expect(api.metrics).toHaveBeenCalledExactlyOnceWith("org", "site-a", "a",
    expect.objectContaining({ since: expect.any(String), until: expect.any(String), granularity: "day", compare: "false" }),
    expect.any(AbortSignal));
  open("Settings");
  expect(screen.getByLabelText("Assistant name")).toHaveValue("Invoice support");
  open("Knowledge");
  expect(await screen.findByRole("switch", { name: /Docs/ })).toBeChecked();
  expect(api.update).not.toHaveBeenCalled();
  expect(api.list).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole("button", { name: "Review & publish" }));
  const review = await screen.findByRole("dialog", { name: "Publish Primary?" });
  expect(api.update).toHaveBeenCalledExactlyOnceWith("org", "site-a", "a", { revision: 1, definition: expect.objectContaining({
    geoAgent: expect.objectContaining({ appearance: expect.objectContaining({ name: "Invoice support" }), sourceIds: ["Docs", "FAQs"], skillIds: ["Invoices", "Teams"], identityPublicKey: "test-public-key" }),
    targeting: expect.objectContaining({ pageRules: [expect.objectContaining({ value: "/billing" }), expect.objectContaining({ value: "/settings" })],
      audience: { type: "segment_rules", logic: "any", conditions: [expect.objectContaining({ segmentId: "pro", operator: "matches" }), expect.objectContaining({ segmentId: "beta", operator: "not_matches" })] } }),
  }) });
  fireEvent.click(within(review).getByRole("button", { name: "Publish now" }));
  await waitFor(() => expect(api.publish).toHaveBeenCalledExactlyOnceWith("org", "site-a", "a", { draftVersionId: "draft-a", revision: 2 }));
  expect(await screen.findByText("Geo Agent published.")).toBeVisible();
});

it("filters Activity by period and granularity without showing configuration actions", async () => {
  api.list.mockResolvedValue({ experiences: [agent("live", "Billing", "site-a", "published")] });
  api.metrics.mockResolvedValue({ conversations: 0, visitors: 0, messages: 0, responses: 0, failed: 0,
    helpful: 0, unhelpful: 0, answeredWithKnowledge: 0, tokens: 0, averageLatencyMs: null, averageFirstDeltaMs: null, trend: [] });
  render(page(geoAgentPages.find(item => item.id === "activity")!.path));

  expect(await screen.findByText("No conversations in this date range.", {}, { timeout: 5000 })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Save draft" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Review & publish" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Pause" })).toBeNull();
  expect(screen.getByText("Advanced performance metrics").closest("details")).not.toHaveAttribute("open");
  fireEvent.change(screen.getByLabelText("Time granularity"), { target: { value: "week" } });
  await waitFor(() => expect(api.metrics).toHaveBeenLastCalledWith("org", "site-a", "live",
    expect.objectContaining({ granularity: "week" }), expect.any(AbortSignal)));
  fireEvent.click(screen.getByRole("button", { name: "30 days" }));
  await waitFor(() => {
    const { since, until } = api.metrics.mock.lastCall![3];
    expect(Date.parse(until) - Date.parse(since)).toBe(30 * 86_400_000);
  });
  fireEvent.click(screen.getByRole("link", { name: "Settings" }));
  expect(await screen.findByRole("button", { name: "Pause" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Save draft" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Review & publish" })).toBeVisible();
});

it("keeps interactive guidance opt-in and saves the chosen chat behavior with the draft", async () => {
  const draft = agent("a", "Billing assistant");
  api.list.mockResolvedValue({ experiences: [draft] });
  api.update.mockImplementation(async (_org, _site, _id, input) => ({
    ...draft, draftVersion: { ...draft.draftVersion!, definition: input.definition, revision: 2 },
  }));
  render(page(geoAgentPages.find(item => item.id === "skills")!.path));
  const enable = await screen.findByRole("switch", { name: "Allow visitors to launch guides" });
  expect(enable).not.toBeChecked();
  fireEvent.click(enable);
  fireEvent.click(screen.getByRole("link", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Guidance" }));
  const collapse = screen.getByRole("switch", { name: "Collapse chat when guidance starts" });
  expect(collapse).toBeChecked();
  fireEvent.click(collapse);
  const save = screen.getByRole("button", { name: "Save draft" });
  fireEvent.click(save);
  await waitFor(() => expect(api.update).toHaveBeenCalledWith("org", "site-a", "a", {
    revision: 1, definition: expect.objectContaining({ geoAgent: expect.objectContaining({
      guidance: { enabled: true, collapseOnStart: false, reopenOnEnd: true },
    }) }),
  }));
});

it("saves dynamic presentation settings without opting into prerecorded guides", async () => {
  const draft = agent("a", "Billing assistant");
  api.list.mockResolvedValue({ experiences: [draft] });
  api.update.mockImplementation(async (_org, _site, _id, input) => ({
    ...draft, draftVersion: { ...draft.draftVersion!, definition: input.definition, revision: 2 },
  }));
  render(page(geoAgentPages.find(item => item.id === "settings")!.path));
  fireEvent.click(await screen.findByRole("button", { name: "Guidance" }));
  const style = screen.getByLabelText("Presentation style");
  expect(style).toHaveValue("highlight");
  fireEvent.change(style, { target: { value: "anchored" } });
  expect(screen.queryByRole("slider")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("switch", { name: "Enable backdrop" }));
  fireEvent.change(screen.getByRole("slider"), { target: { value: "61" } });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(api.update).toHaveBeenCalledWith("org", "site-a", "a", {
    revision: 1, definition: expect.objectContaining({ geoAgent: expect.objectContaining({
      guidancePresentation: { mode: "anchored", autoScroll: true, outline: true, backdrop: { enabled: true, opacity: 0.61 } },
    }) }),
  }));
  fireEvent.click(screen.getByRole("link", { name: "Skills" }));
  expect(await screen.findByRole("switch", { name: "Allow visitors to launch guides" })).not.toBeChecked();
});

it.each(["draft", "paused"] as const)("selects and saves a Cursor Follower with status %s from Guidance", async status => {
  const draft = agent("a", "Billing assistant");
  const cursor = { ...agent("cursor", "Branded cursor", "site-a", status), widgetType: "cursor_follow" };
  api.list.mockImplementation(async (_org, _site, _kind, widgetType) => ({
    experiences: widgetType === "cursor_follow" ? [cursor] : [draft],
  }));
  api.update.mockImplementation(async (_org, _site, _id, input) => ({
    ...draft, draftVersion: { ...draft.draftVersion!, definition: input.definition, revision: 2 },
  }));
  render(page("/experiences/geo-agents/settings?tab=guidance"));
  fireEvent.change(await screen.findByLabelText("Presentation style"), { target: { value: "cursor_follow" } });
  const picker = await screen.findByLabelText("Cursor Follower design");
  expect(picker).toHaveValue("");
  await within(picker).findByRole("option", { name: "Branded cursor" });
  const version = cursor.publishedVersion ?? cursor.draftVersion!;
  const revision = cursor.publishedVersion ? undefined : version.revision;
  fireEvent.change(picker, { target: { value: revision === undefined ? version.id : `${version.id}:${revision}` } });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(api.update).toHaveBeenCalledWith("org", "site-a", "a", {
    revision: 1, definition: expect.objectContaining({ geoAgent: expect.objectContaining({
      guidancePresentation: expect.objectContaining({ mode: "cursor_follow", cursorVersionId: version.id, cursorVersionRevision: revision }),
    }) }),
  }));
});

it("enables chat and targets a registered page from Launcher settings", async () => {
  const draft = agent("agent", "Billing assistant");
  const definition = draft.draftVersion!.definition as GeoAgentDefinition;
  definition.geoAgent.enabled = false;
  definition.geoAgent.showLauncher = true;
  api.list.mockResolvedValue({ experiences: [draft] });
  api.interfacePages.mockResolvedValue([
    { id: "billing", name: "Billing", launchUrl: "https://example.test/app/billing", route: "/app/billing", archived: false },
    { id: "archived", name: "Archived", launchUrl: "https://example.test/archive", route: "/archive", archived: true },
  ]);
  api.update.mockResolvedValue(draft);

  render(page(geoAgentPages[1].path + "?tab=launcher"));
  const enabled = await screen.findByRole("switch", { name: "Enable Geo" });
  expect(enabled).not.toBeChecked();
  fireEvent.click(enabled);
  expect(enabled).toBeChecked();
  fireEvent.change(screen.getByLabelText("Geo presentation"), { target: { value: "both" } });
  fireEvent.change(screen.getByLabelText("Finish"), { target: { value: "glass" } });
  fireEvent.change(screen.getByRole("slider", { name: /Width/ }), { target: { value: "500" } });
  fireEvent.click(screen.getByRole("switch", { name: "Show resource center" }));

  await screen.findByRole("option", { name: "Billing (/app/billing)" });
  expect(screen.queryByRole("option", { name: "Archived (/archive)" })).toBeNull();
  fireEvent.change(screen.getByLabelText("Product page"), { target: { value: "interface:billing" } });
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
  await waitFor(() => expect(api.update).toHaveBeenCalledWith("org", "site-a", "agent", expect.objectContaining({
    definition: expect.objectContaining({
      geoAgent: expect.objectContaining({ enabled: true, showLauncher: true, appearance: expect.objectContaining({ presentation: "both", dock: expect.objectContaining({ preset: "glass", width: 500, showResources: false }) }) }),
      targeting: expect.objectContaining({
        pageRules: expect.arrayContaining([
          expect.objectContaining({ kind: "include", operator: "equals", value: "/app/billing" }),
          expect.objectContaining({ kind: "include", operator: "starts_with", value: "/app/billing?" }),
          expect.objectContaining({ kind: "include", operator: "starts_with", value: "/app/billing#" }),
        ]),
      }),
    }),
  })));
});
