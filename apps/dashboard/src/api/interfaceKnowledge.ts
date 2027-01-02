import { apiRequest } from "./client";

export const elementCategories = ["Navigation", "Forms", "Controls", "Content", "Data displays"] as const;
export const elementRoles = ["link", "navigation", "tab", "button", "menu", "menuitem", "combobox", "textbox", "form",
  "checkbox", "radio", "switch", "dialog", "heading", "table", "note", "option"] as const;

export type InterfaceSemantics = {
  basis: string;
  goals: string[];
  suggestedRisk?: "low" | "moderate" | "high" | "critical" | "unknown";
  evidence: { kind: "documentation" | "interface" | "destination" | "walkthrough" | "inferred" | "observed"; id: string };
};
export type InterfaceElement = {
  id: string; role: typeof elementRoles[number]; category: typeof elementCategories[number];
  label: string; description: string; readable: boolean; selectors: string[];
  container?: string; lastObservedAt?: string; region?: string; parentLabel?: string; destination?: string;
  semantic?: InterfaceSemantics;
  descriptionEdited?: true;
};
export type InterfaceDefinition = {
  schemaVersion: 1; description: string; mode: "curated" | "live"; liveEnabled: boolean; discoverEnabled?: boolean; ordinaryDiscovery?: boolean;
  audience: "all" | "verified"; staleDays: number; skillIds: string[]; elements: InterfaceElement[];
};
export type InterfacePage = {
  id: string; name: string; launchUrl: string; route: string; version: number;
  enabled: boolean; archived: boolean; revision: string | null; lastScannedAt: string | null;
  status: "draft" | "ready" | "outdated" | "disabled" | "archived"; mode: InterfaceDefinition["mode"];
  preview?: number | null;
  draftLiveEnabled?: boolean;
  liveEnabled: boolean; elementCount: number; skillCount: number;
};
export type InterfacePageDetails = InterfacePage & { draft: InterfaceDefinition; active: InterfaceDefinition | null; enrichmentCandidates?: string[] };
export type TaggedInterfacePage = { id: string; name: string; sample: { url: string; route: string } | null };
export type ExecutionRule = {
  page: string; targetId: string; interfaceRevision: string; operation: "click" | "type" | "select" | "navigate";
  valuePolicy?: "visitor_text" | "visitor_number" | "visitor_choice" | "visitor_checkbox" | "checkbox_state";
  inputName?: string; allowedValues: string[];
};
export type WebsiteDefaults = { siteId: string; navigationMode?: "verified" | "explore" | "ask"; autoApprove: boolean; navigation: boolean; inputs: boolean };
export type ExecutionPolicy = { enabled: boolean; websites?: WebsiteDefaults[]; pages?: (Partial<Omit<WebsiteDefaults, "siteId">> & { siteId: string; pageId: string; access?: "read" | "execute" })[]; controls: { siteId: string; pageId: string; liveMatch?: true; risk: "low" | "moderate" | "high" | "critical" | "unknown"; rule: ExecutionRule }[];
  denied: { siteId?: string; routePrefix?: string; pageId?: string; controlId?: string }[] };
export type ExecutionPolicyState = { available: boolean; revision: string | null; policy: ExecutionPolicy };
export function interfaceKnowledgeApi(orgId: string, siteId: string) {
  const scope = `/orgs/${encodeURIComponent(orgId)}/sites/${encodeURIComponent(siteId)}/knowledge/interface`;
  const base = scope + "/pages";
  const path = (id: string) => `${base}/${encodeURIComponent(id)}`;
  return {
    syncPages(signal?: AbortSignal) { return apiRequest<void>(scope + "/sync-pages", { method: "POST", signal }); },
    executionPolicy(signal?: AbortSignal) { return apiRequest<ExecutionPolicyState>(scope + "/execution-policy", { signal }); },
    updateExecutionPolicy(revision: string | null, policy: ExecutionPolicy) {
      return apiRequest<ExecutionPolicyState>(scope + "/execution-policy", { method: "PUT", body: { revision, policy } });
    },
    async list(signal?: AbortSignal) { return (await apiRequest<{ pages: InterfacePage[] }>(base, { signal })).pages; },
    async taggedPages(signal?: AbortSignal) {
      return (await apiRequest<{ pages: TaggedInterfacePage[] }>(scope + "/tagged-pages", { signal })).pages;
    },
    async load(id: string, signal?: AbortSignal) { return (await apiRequest<{ page: InterfacePageDetails }>(path(id), { signal })).page; },
    async create(body: { name: string; url: string; route: string; description: string; mode: InterfaceDefinition["mode"] }) {
      return (await apiRequest<{ page: InterfacePage }>(base, { method: "POST", body })).page;
    },
    async update(id: string, body: { version: number; liveEnabled?: boolean; name?: string; draft?: InterfaceDefinition; enabled?: boolean; archived?: boolean }) {
      return (await apiRequest<{ page: InterfacePageDetails }>(path(id), { method: "PATCH", body })).page;
    },
    async approve(id: string, version: number) {
      return (await apiRequest<{ page: InterfacePageDetails }>(path(id) + "/approve", { method: "POST", body: { version } })).page;
    },
    remove(id: string) { return apiRequest(path(id), { method: "DELETE" }); },
    preview(id: string, signal: AbortSignal) {
      return apiRequest<Blob>(path(id) + "/preview", { signal }, response => response.blob());
    },
    removePreview(id: string) {
      return apiRequest<void>(path(id) + "/preview", { method: "DELETE" });
    },
    scan(id: string, continuous = false) {
      return apiRequest<{ launchUrl: string }>(path(id) + "/scan", { method: "POST", ...(continuous && { body: { continuous } }) });
    },
    learn() { return apiRequest<{ launchUrl: string }>(scope + "/learn", { method: "POST", body: {} }); },
    enrich(id: string, version: number, ids: string[]) {
      return apiRequest<{ suggestions: { id: string; description: string; semantic: InterfaceSemantics }[]; uncertain: string[]; diagnostics?: { id: string; reason: string }[]; version: number }>(
        path(id) + "/enrich", { method: "POST", body: { version, ids } });
    },
  };
}
