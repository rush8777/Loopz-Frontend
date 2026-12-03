import { ApiError, apiRequest } from "./client";
import type { SavedTheme, SiteThemeResponse, SiteThemeTokens, ThemeCandidate, ThemeCapture, ThemeEditScope, ThemeImportResult, ThemeInspectionReport, ThemePreview, ThemeProgress, ThemeProposal, ThemeReference, ThemeSelection } from "../types/themes";
import type { ExperienceTemplateSummary } from "./experiences";

const root = (orgId: string, siteId: string) => `/orgs/${orgId}/sites/${siteId}`;
export const getSiteTheme = (orgId: string, siteId: string) => apiRequest<SiteThemeResponse>(`${root(orgId, siteId)}/theme`);
export const createThemeCapture = (orgId: string, siteId: string, signal?: AbortSignal) => apiRequest<{ capture: ThemeCapture }>(`${root(orgId, siteId)}/theme-captures`, { method: "POST", body: { explicit: true }, signal });
export const getThemeCapture = (orgId: string, siteId: string, captureId: string, signal?: AbortSignal) => apiRequest<{ capture: ThemeCapture }>(`${root(orgId, siteId)}/theme-captures/${encodeURIComponent(captureId)}`, { signal });
export const activateTheme = (orgId: string, siteId: string, captureId: string, tokens: SiteThemeTokens) => apiRequest<Pick<SiteThemeResponse, "active" | "candidate">>(`${root(orgId, siteId)}/theme`, { method: "PUT", body: { captureId, tokens } });
export const discardThemeCandidate = (orgId: string, siteId: string) => apiRequest<void>(`${root(orgId, siteId)}/theme-candidate`, { method: "DELETE" });
export const listSavedThemes = (orgId: string, siteId: string) => apiRequest<{ presets: SavedTheme[] }>(`${root(orgId, siteId)}/style-presets`);
export const saveTheme = (orgId: string, siteId: string, definition: Pick<SavedTheme, "name" | "tokens"> & { sourceCaptureId?: string; sourcePresetId?: string; sourceFallback?: boolean; expectedUpdatedAt?: string }, id?: string) =>
  apiRequest<{ preset: SavedTheme }>(`${root(orgId, siteId)}/style-presets${id ? `/${encodeURIComponent(id)}` : ""}`, { method: id ? "PATCH" : "POST", body: definition });
export const deleteTheme = (orgId: string, siteId: string, id: string) =>
  apiRequest<void>(`${root(orgId, siteId)}/style-presets/${encodeURIComponent(id)}`, { method: "DELETE" });
export const setDefaultTheme = (orgId: string, siteId: string, selection: ThemeSelection | { source: "none" }) =>
  apiRequest<Pick<SiteThemeResponse, "active">>(`${root(orgId, siteId)}/theme/default`, { method: "PUT", body: selection });
export const getThemePreviews = (orgId: string, siteId: string, tokens: SiteThemeTokens, signal?: AbortSignal) =>
  apiRequest<{ previews: ThemePreview[]; templates: ExperienceTemplateSummary[] }>(`${root(orgId, siteId)}/theme-previews`, { method: "POST", body: tokens, signal });


const designPath = (orgId: string, siteId: string, captureId: string) => `${root(orgId, siteId)}/theme-captures/${encodeURIComponent(captureId)}/design`;
export const getImportedDesign = (orgId: string, siteId: string, captureId: string, signal?: AbortSignal) =>
  apiRequest<ThemeImportResult>(designPath(orgId, siteId, captureId), { signal });
export const generateImportedDesign = (orgId: string, siteId: string, captureId: string, retry: boolean, signal: AbortSignal) =>
  apiRequest<ThemeImportResult>(designPath(orgId, siteId, captureId), { method: "POST", body: { retry }, signal });
type ThemeStreamEvent =
  | { type: "progress"; stage: ThemeProgress; attempt: number }
  | ({ type: "candidate" } & ThemeCandidate)
  | { type: "complete"; result: ThemeProposal }
  | { type: "error"; status: number; error: string; message: string };

export function proposeThemeEdit(orgId: string, siteId: string, body: {
  tokens: SiteThemeTokens; request: string; scope: ThemeEditScope; revision: number;
  image?: ThemeReference; history?: { request: string; reply: string }[];
}, signal: AbortSignal, onEvent: (event: Exclude<ThemeStreamEvent, { type: "complete" | "error" }>) => void) {
  return apiRequest<ThemeProposal>(`${root(orgId, siteId)}/theme-proposals`, {
    method: "POST", body: { ...body, inspectPreview: true }, signal, accept: "application/x-ndjson",
  }, async response => {
    if (!response.headers.get("content-type")?.includes("application/x-ndjson")) return response.json() as Promise<ThemeProposal>;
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
          const event = JSON.parse(line) as ThemeStreamEvent;
          if (event.type === "complete") return event.result;
          if (event.type === "error") throw new ApiError(event.status, event);
          onEvent(event);
        }
        if (pending.length > 180_000) throw new Error("Geo’s response exceeded the design limit.");
      }
      throw new Error("Geo’s response was interrupted.");
    } finally {
      await reader.cancel().catch(() => {});
    }
  });
}

export const reportThemeInspection = (orgId: string, siteId: string, candidate: ThemeCandidate, reports: ThemeInspectionReport[], signal: AbortSignal) =>
  apiRequest<void>(`${root(orgId, siteId)}/theme-proposal-inspections/${encodeURIComponent(candidate.id)}`, {
    method: "POST", body: { revision: candidate.revision, reports }, signal,
  });
