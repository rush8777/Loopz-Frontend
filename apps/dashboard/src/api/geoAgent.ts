import { apiRequest } from "./client";
import type { GeoAgentConfig, GeoAgentGranularity, GeoAgentMetricsResult, GeoAgentPreviewContext, GeoAgentPreviewResult } from "../types/geoAgent";
import type { ResolvedDateRange } from "../lib/dateRange";

const base = (orgId: string, siteId: string, experienceId: string) =>
  `/orgs/${encodeURIComponent(orgId)}/sites/${encodeURIComponent(siteId)}/experiences/${encodeURIComponent(experienceId)}/geo-agent`;
export function previewGeoAgent(orgId: string, siteId: string, experienceId: string, config: GeoAgentConfig, question: string, evaluation?: GeoAgentPreviewContext) {
  return apiRequest<GeoAgentPreviewResult>(`${base(orgId, siteId, experienceId)}/preview`, { method: "POST", body: { config, question, evaluation } });
}
export function getGeoAgentMetrics(orgId: string, siteId: string, experienceId: string,
  query?: ResolvedDateRange & { granularity: GeoAgentGranularity; compare: "true" | "false" }, signal?: AbortSignal) {
  return apiRequest<GeoAgentMetricsResult>(`${base(orgId, siteId, experienceId)}/metrics`, { query: query && { ...query }, signal });
}
