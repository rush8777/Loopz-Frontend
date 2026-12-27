import { apiRequest } from "./client";

export interface SkillMetadata {
  name: string;
  description: string;
  intentExamples: string[];
  keywords: string[];
  preconditions: string[];
  completionEvidence?: string;
}

export interface SkillRegistration {
  enabled: boolean;
  metadata?: SkillMetadata;
}

export interface WorkflowScope {
  page: string;
  targetId: string;
  operation: "click" | "type" | "select" | "navigate";
  allowedValues: string[];
  valuePolicy?: "visitor_text" | "visitor_number" | "visitor_choice" | "visitor_checkbox" | "checkbox_state";
  inputName?: string;
  reviewed?: true;
  interfaceRevision?: string;
}

export interface WorkflowSkill {
  metadata: SkillMetadata;
  instructions: string;
  pages: string[];
  mode: "guide" | "execute";
  scope: WorkflowScope[];
  requiredInputs: string[];
  expectedOutcome: string;
  evidence?: { recording?: { id: string; revision: number; targets: number }; proposals: SkillProposal[] };
  completionEvents: string[];
  handoffConditions: string[];
}

export interface AgentSkill {
  id: string;
  revision: string;
  type?: "guide" | "natural_language";
  guideId: string | null;
  guideVersionId: string | null;
  draft?: WorkflowSkill | null;
  draftRevision?: string | null;
  workflow?: WorkflowSkill | null;
  metadata: SkillMetadata;
  enabled: boolean;
  status: "pending" | "ready" | "failed" | "disabled" | "unavailable" | "draft";
}

export const skillStatus: Record<AgentSkill["status"], string> = {
  draft: "Draft", pending: "Indexing pending", ready: "Ready", failed: "Indexing failed", disabled: "Disabled", unavailable: "Guide version unavailable",
};

export interface SkillProposal {
  label: string;
  page: string;
  operation?: string;
  targetId?: string;
  issue?: string;
  status?: "proposed" | "semantic_review_required" | "unavailable";
}

export const agentSkills = (orgId: string, siteId: string) => {
  const base = `/orgs/${encodeURIComponent(orgId)}/sites/${encodeURIComponent(siteId)}/agent-skills`;
  const guide = (id: string) => `${base}/${encodeURIComponent(id)}`;
  return {
    list: (signal?: AbortSignal) => apiRequest<{ skills: AgentSkill[]; executionEnabled?: boolean; recordingEnabled?: boolean }>(base, { signal }),
    recording: (id: string) => apiRequest<{ revision: number; targets: number; finished: boolean }>(
      `${base}/workflows/recordings/${encodeURIComponent(id)}`),
    generate: (body: { objective: string; mode: WorkflowSkill["mode"]; captureId?: string; captureRevision?: number; documentId?: string; answer?: string }) =>
      apiRequest<{ draft?: WorkflowSkill; question?: string; proposals?: SkillProposal[] }>(`${base}/workflows/generate`, { method: "POST", body }),
    createWorkflow: (draft: WorkflowSkill) =>
      apiRequest<{ id: string }>(`${base}/workflows`, { method: "POST", body: draft }),
    updateWorkflow: (id: string, draftRevision: string, action: "save" | "publish" | "disable" | "delete", draft?: WorkflowSkill) =>
      apiRequest<{ id: string }>(`${base}/workflows/${encodeURIComponent(id)}`, {
        method: "PUT", body: { action, draftRevision, ...(draft && { draft }) },
      }),
    update: (id: string, guideVersionId: string, expectedRevision: string | null, skill: SkillRegistration) =>
      apiRequest<{ skill: AgentSkill }>(guide(id), { method: "PUT", body: { guideVersionId, expectedRevision, skill } }),
    suggest: (id: string, versionId: string, revision: number) =>
      apiRequest<{ metadata: SkillMetadata; method: "ai" | "manual"; issue?: string }>(`${guide(id)}/suggest`, { method: "POST", body: { versionId, revision } }),
  };
};

export type SkillSuggestion = Awaited<ReturnType<ReturnType<typeof agentSkills>["suggest"]>>;
