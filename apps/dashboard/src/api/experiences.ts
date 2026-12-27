import { ApiError, apiRequest } from "./client";
import type { ThemeComponent, ThemeReference } from "../types/themes";
import type { FlowAiProposal, FlowAiScope } from "../pages/experiences/flow/flowAuthoring";
import type { SkillRegistration } from "./agentSkills";
import type { BuilderMode, Experience, ExperienceAnalytics, ExperienceDefinition, ExperienceKind, ExperienceTargeting, GuideStep, SurveyConfig, SurveyStep, SurveyResponseRecord, ExperienceWidgetType, WidgetType } from "../types/experiences";
export type VisualPresetId = "minimal" | "modern" | "soft" | "dark";
export interface ExperienceTemplateSummary { id: string; version: 1; category: "widget" | "guide" | "survey" | "checklist"; widgetType?: WidgetType; name: string; description: string; accent: string; surface: string; preset: VisualPresetId; defaultComponent?: ThemeComponent }
export interface CreateExperienceInput { kind: ExperienceKind; widgetType?: ExperienceWidgetType | null; builderMode: BuilderMode; guidePattern?: "anchored_card" | "modal"; guideCreation?: "guided_capture" | "skill_demonstration"; name: string; buildPageId?: string | null; buildUrl?: string | null; template: string; theme?: { source: "template" | "site" } | { source: "preset"; preset: VisualPresetId } | { source: "saved"; presetId: string }; useBuildPageAsTarget: boolean }
const base = (orgId: string, siteId: string) => `/orgs/${orgId}/sites/${siteId}/experiences`;
export function listExperiences(orgId: string, siteId: string, kind?: ExperienceKind, widgetType?: ExperienceWidgetType) { return apiRequest<{ experiences: Experience[] }>(base(orgId, siteId), { query: { kind, widgetType } }); }
export function createExperience(orgId: string, siteId: string, input: CreateExperienceInput) { return apiRequest<Experience>(base(orgId, siteId), { method: "POST", body: input }); }
export function listExperienceTemplates(orgId: string, siteId: string, kind: ExperienceKind, widgetType?: ExperienceWidgetType | null) { return apiRequest<{ templates: ExperienceTemplateSummary[]; presets: VisualPresetId[]; hasSiteTheme: boolean; guidedCaptureEnabled?: boolean; siteThemeColors?: [string, string, string]; savedThemes?: Array<{ id: string; name: string }> }>(`/orgs/${orgId}/sites/${siteId}/experience-templates`, { query: { kind, widgetType: kind === "widget" ? widgetType ?? undefined : undefined } }); }
export function saveExperienceTemplate(orgId: string, siteId: string, id: string, input: { name: string; versionId: string; revision: number; retainCopy?: boolean; stepId?: string }) {
  return apiRequest<{ template: ExperienceTemplateSummary }>(`${base(orgId, siteId)}/${id}/save-template`, { method: "POST", body: input });
}
const savedTemplates = (orgId: string, siteId: string) => `/orgs/${orgId}/sites/${siteId}/saved-experience-templates`;
export const listSavedTemplates = (orgId: string, siteId: string) => apiRequest<{ templates: ExperienceTemplateSummary[] }>(savedTemplates(orgId, siteId));
export const deleteSavedTemplate = (orgId: string, siteId: string, id: string) => apiRequest<void>(`${savedTemplates(orgId, siteId)}/${encodeURIComponent(id)}`, { method: "DELETE" });
export function setDefaultExperienceTemplate(orgId: string, siteId: string, id: string, enabled: boolean) {
  return apiRequest<{ templates: ExperienceTemplateSummary[] }>(`${savedTemplates(orgId, siteId)}/${encodeURIComponent(id)}/default`,
    { method: "PUT", body: { enabled } });
}
export function getExperience(orgId: string, siteId: string, id: string) { return apiRequest<Experience>(`${base(orgId, siteId)}/${id}`); }
type GuideFlowStep = Pick<GuideStep, "id" | "label" | "advance" | "presentation" | "behavior"> & { seed?: GuideStep };
type FlowSettings = { kind: "guide"; steps: GuideFlowStep[] } | { kind: "survey"; steps: Pick<SurveyStep, "id" | "branching">[] };
export function updateExperience(orgId: string, siteId: string, id: string, input: { name?: string; definition?: ExperienceDefinition; composition?: ExperienceDefinition; settings?: { targeting: ExperienceTargeting | Pick<ExperienceTargeting,"pageRules"|"audience"|"priority"|"schedule"|"allowedOrigins">; flow?: FlowSettings }; revision?: number }) { return apiRequest<Experience>(`${base(orgId, siteId)}/${id}`, { method: "PATCH", body: input }); }
export function deleteExperience(orgId: string, siteId: string, id: string) { return apiRequest<void>(`${base(orgId, siteId)}/${id}`, { method: "DELETE" }); }
export function publishExperience(orgId: string, siteId: string, id: string, reviewed: { draftVersionId: string; revision: number; skill?: SkillRegistration }) { return apiRequest<Experience>(`${base(orgId, siteId)}/${id}/publish`, { method: "POST", body: reviewed }); }
export function completeLaunchSetup(orgId: string, siteId: string, id: string) { return apiRequest<Experience>(`${base(orgId, siteId)}/${id}/launch-setup/complete`, { method: "POST" }); }
export function pauseExperience(orgId: string, siteId: string, id: string) { return apiRequest<Experience>(`${base(orgId, siteId)}/${id}/pause`, { method: "POST" }); }
export function createEditorSession(orgId: string, siteId: string, id: string, draft?: { revision: number; stepId?: string }) { return apiRequest<{ sessionId: string; launchUrl: string; expiresAt: string }>(`${base(orgId, siteId)}/${id}/editor-sessions`, { method: "POST", body: draft }); }
export function listExperienceAnalytics(orgId: string, siteId: string, query?: { since?: string; until?: string }) { return apiRequest<{ experiences: ExperienceAnalytics[] }>(`/orgs/${orgId}/sites/${siteId}/experience-analytics`, { query }); }
export function getExperienceAnalytics(orgId: string, siteId: string, id: string, query?: { since?: string; until?: string }) { return apiRequest<ExperienceAnalytics>(`${base(orgId, siteId)}/${id}/analytics`, { query }); }
export interface SurveyResponseQuery { since?: string; until?: string; limit?: number; offset?: number; status?: "submitted" | "abandoned" | "started"; identityType?: "identified" | "anonymous"; versionId?: string; questionId?: string; answer?: string; ratingMin?: number; ratingMax?: number; npsCategory?: "promoter" | "passive" | "detractor" }
export function listSurveyResponses(orgId: string, siteId: string, id: string, query?: SurveyResponseQuery) { return apiRequest<{ responses: SurveyResponseRecord[]; total: number; limit: number; offset: number }>(`${base(orgId, siteId)}/${id}/responses`, { query: query as Record<string, string | number | undefined> | undefined }); }

export function proposeSurvey(orgId: string, siteId: string, id: string, revision: number, prompt: string) {
  return apiRequest<{ survey: SurveyConfig }>(`${base(orgId, siteId)}/${id}/survey-proposal`, { method: "POST", body: { revision, prompt } });
}

type FlowEditResult = { conversationId: string; revision: number; markdown: string; proposal: FlowAiProposal | null; verification?: "passed" | "unavailable" };

export type FlowEditEvent =
  | { type: "progress"; detail: string }
  | { type: "heartbeat" }
  | { type: "candidate"; id: string; revision: number; proposal: FlowAiProposal; targets: Array<{ key: string; stepId?: string }> };

export function proposeFlowEdit(
  orgId: string, siteId: string, experienceId: string,
  input: { revision: number; prompt: string; context: unknown; scope: FlowAiScope; conversationId?: string; image?: ThemeReference },
  signal: AbortSignal, onEvent: (event: FlowEditEvent) => void | Promise<void>,
) {
  return apiRequest<FlowEditResult>(
    `${base(orgId, siteId)}/${experienceId}/flow-ai/chat`, { method: "POST", body: input, signal, accept: "application/x-ndjson" },
    async response => {
      if (!response.headers.get("content-type")?.includes("application/x-ndjson")) return response.json() as Promise<FlowEditResult>;
      if (!response.body) throw new Error("Geo’s response was interrupted.");
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = "";
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          pending += value;
          const lines = pending.split("\n");
          pending = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            if (line.length > 230_000) throw new Error("Geo’s response exceeded the design limit.");
            const event = JSON.parse(line) as FlowEditEvent
              | { type: "result"; result: FlowEditResult }
              | { type: "error"; error: string; message: string };
            if (event.type === "result") return event.result;
            if (event.type === "error") throw new ApiError(event.error === "draft_conflict" ? 409 : 502, event);
            await onEvent(event);
          }
          if (pending.length > 230_000) throw new Error("Geo’s response exceeded the design limit.");
        }
        throw new Error("Geo’s response was interrupted.");
      } finally {
        await reader.cancel().catch(() => {});
      }
    },
  );
}
