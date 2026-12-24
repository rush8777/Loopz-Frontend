import type { SiteThemeTokens } from "./themes";
import type { ExperienceBehavior, ExperienceDesign, ExperienceTargeting, WidgetBuilderState } from "./experiences";

export interface GuidancePreferences {
  mode: "highlight" | "cursor_follow" | "anchored";
  cursorVersionId?: string;
  cursorVersionRevision?: number;
  autoScroll: boolean;
  outline: boolean;
  backdrop: { enabled: boolean; opacity: number };
}

export interface GeoAgentConfig {
  schemaVersion: 1;
  appearance: {
    name: string; avatarUrl?: string; brandColor: string; theme: "light" | "dark" | "system";
    launcher: "icon" | "label"; launcherLabel: string; position: "bottom-left" | "bottom-right";
    welcome: string; placeholder: string; suggestions: string[];
      presentation?: "dock" | "side" | "both";
      dock?: { preset: "dark" | "glass" | "light" | "gradient"; width: number; radius: number; offset: number; showResources: boolean };
  };
  enabled: boolean;
  showLauncher: boolean;
  persistence: "page" | "tab";
  sourceIds: string[];
  skillIds?: string[];
  guidance?: { enabled: boolean; collapseOnStart: boolean; reopenOnEnd: boolean };
  guidancePresentation?: GuidancePreferences;
  themeSnapshot?: SiteThemeTokens;
  themeName?: string;
  instructions: string;
  fallback: string;
  identityPublicKey?: string;
}
export interface GuidanceCursorDesign {
  design: ExperienceDesign;
  builder?: WidgetBuilderState;
  cursorOffset?: ExperienceBehavior["cursorOffset"];
}
export interface GeoAgentDefinition { geoAgent: GeoAgentConfig; targeting: ExperienceTargeting; guidanceCursor?: GuidanceCursorDesign }
export interface GeoAgentCitation { documentId: string; title: string; url: string | null }
export interface GeoAgentMetrics {
  conversations: number; visitors: number; messages: number; responses: number; failed: number;
  helpful: number; unhelpful: number; answeredWithKnowledge: number; tokens: number;
  guidanceRecommendations?: number;
  guidance?: {
    accepted: number; started: number; completed: number; cancelled: number; failed: number;
    recoveries: number; missingTargets: number; stepAdvances: number;
  };
  averageLatencyMs: number | null; averageFirstDeltaMs: number | null;
  previous?: Pick<GeoAgentMetrics, "conversations" | "visitors" | "helpful" | "unhelpful" | "averageLatencyMs"> | null;
  trend?: GeoAgentActivityPoint[];
  skills?: { id: string; name: string | null; recommendations: number; accepted: number; started: number; completed: number }[];
  questions?: GeoAgentQuestionCount[];
  knowledgeGaps?: GeoAgentQuestionCount[];
  retentionDays?: number;
  partialHistory?: boolean;
}
export type GeoAgentGranularity = "hour" | "day" | "week";
export type GeoAgentMetricsResult = GeoAgentMetrics | { outsideRetention: true; retentionDays: number };
export type GeoAgentActivityPoint = Pick<GeoAgentMetrics, "conversations" | "visitors" | "helpful" | "unhelpful" | "averageLatencyMs"> & { date: string };
export type GeoAgentQuestionCount = { label: string; count: number };

export type GeoAgentPreviewContext = {
  mode: "admin" | "visitor";
  url?: string;
  identityToken?: string;
  priorQuestion?: string;
  targeting?: ExperienceTargeting;
};

export type GeoReasoningFlag =
  | "no_documents" | "no_eligible_skills" | "low_relevance" | "ambiguous_intent"
  | "invalid_provider_output" | "invalid_attribution" | "unsupported_claim" | "provider_failure"
  | "invalid_action_proposal" | "guidance_decision_mismatch" | "corrected_decision" | "budget_exhausted"
  | "reasoning_timeout" | "embedding_failure" | "missing_context" | "grounded";

export type GeoActionOutcome = "interactive" | "text_only" | "clarification" | "continuation" | "guidance_unavailable" | "fallback";

export interface GeoAgentPreviewResult {
  actionDecision?: { intent: string; resolution: "deterministic" | "model"; candidateCount: number; outcome?: GeoActionOutcome;
    capability?: "highlight_element" | "start_guide" | "start_task"; candidate?: string; evidenceRef?: string; reason?: string };
  adaptiveTask?: { source: "route" | "document"; available: boolean; instruction?: string };
  highlight?: { available: true; label: string } | { available: false; reason: string };
  navigation?: { kind: "planned"; destination: string; steps: { from: string; to: string; control: string }[] }
    | { kind: "unreachable" | "clarify"; message: string };
  message: string;
  citations: GeoAgentCitation[];
  decision?: { decision: "answer_only" | "clarify" | "insufficient_evidence" }
    | { decision: "recommend_skill"; skillId: string; reason: string };
  candidates: { id: string; name: string; score: number; eligible: boolean; reason?: string }[];
  documentation: { title: string; url: string | null; excerpt: string; score: number }[];
  retrievalMs: number;
  reasoning?: {
    flags: GeoReasoningFlag[];
    providerCalls: number;
    retrievalRounds?: number;
    path?: "fast" | "standard" | "adaptive";
    fallbackReason?: string;
    interfaceFacts?: number;
    liveFacts?: number;
    embeddingCalls: number;
    embeddingTokens: number;
    inputTokens: number;
    outputTokens: number;
    firstDeltaMs: number | null;
    firstActionMs?: number | null;
    totalMs: number;
  };
  permitted: boolean;
  guidance?: { available: false; reason: string }
    | { available: true; label: "Guide me"; entry: { mode: "here" } | { mode: "navigate"; path: string } };
}
