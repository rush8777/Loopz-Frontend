import type { VisualThemeState } from "./themes";
import type { GeoAgentDefinition } from "./geoAgent";
import type { PageRule } from "./api";
export type ExperienceKind = "guide" | "widget" | "checklist";
export type WidgetType = "anchored_card" | "toast" | "cursor_follow" | "modal" | "slideout" | "hotspot" | "banner" | "survey";
export type ExperienceWidgetType = WidgetType | "geo_agent";
export type BuilderMode = "grapesjs" | "onsite" | "geo_agent";
export type ExperienceStatus = "draft" | "published" | "paused" | "archived";
export interface ExperienceAction { id?: string; label: string; type: "dismiss" | "next_step" | "previous_step" | "open_url" | "track_event"; url?: string; eventName?: string }
export interface ExperienceContent { heading: string; body: string; primaryAction?: ExperienceAction; secondaryAction?: { label: string; type: "dismiss" } }
export interface ExperienceTarget { primarySelector: string; fallbackSelectors: string[]; label?: string; role?: string; tagName?: string; reliability: "reliable" | "moderate" | "fragile"; targetContext?: { pagePath: string; match?: "path" } }
export type LegacyExperienceWidth = "sm" | "md" | "lg";
export interface ExperienceSize { width: { mode: "auto" | "fixed" | "full"; value?: number }; height: { mode: "auto" | "fixed" | "viewport"; value?: number } }
export interface ExperienceDesign { width: LegacyExperienceWidth; size?: ExperienceSize; theme: { background: string; foreground: string; primary: string; borderRadius: "sm" | "md" | "lg"; spacing?: number } }
export interface BuilderCanvasViewport { zoom: number; panX: number; panY: number }
export interface WidgetBuilderState { version: 1; projectData: Record<string, unknown>; html: string; css: string; canvas?: BuilderCanvasViewport }
export type OnsiteCellSizing = { mode: "flexible"; weight: number } | { mode: "hug" } | { mode: "fixed"; value: number };
export type OnsiteButtonAction = { id: string; type: "next_step" | "previous_step" | "dismiss" } | { id: string; type: "open_url"; url: string } | { id: string; type: "track_event"; eventName: string };
export type OnsiteBlock =
  | { id: string; type: "heading"; html: string; level: 1 | 2 | 3 | 4; fontSize: number; weight: 400 | 500 | 600 | 700; color?: string; lineHeight?: number; align?: "left" | "center" | "right" }
  | { id: string; type: "text"; html: string; fontSize: number; weight: 400 | 500 | 600 | 700; color?: string; lineHeight?: number; align?: "left" | "center" | "right" }
  | { id: string; type: "button"; label: string; action: OnsiteButtonAction; variant: "primary" | "secondary" | "outline"; background?: string; color?: string; radius: number; paddingX: number; paddingY: number; width: "hug" | "full"; align?: "left" | "center" | "right" }
  | { id: string; type: "image"; src: string; alt: string; fit: "contain" | "cover"; width: number; height?: number; radius: number; align?: "left" | "center" | "right" }
  | { id: string; type: "divider"; orientation: "horizontal" | "vertical"; thickness: number; color: string }
  | { id: string; type: "spacer"; size: number }
  | { id: string; type: "icon"; icon: "check" | "star" | "info" | "warning" | "sparkles" | "arrow" | "heart" | "rocket"; size: number; color?: string; align?: "left" | "center" | "right" };
export interface OnsiteCell { type: "cell"; id: string; direction: "row" | "column"; sizing: OnsiteCellSizing; align: "start" | "center" | "end" | "stretch"; justify: "start" | "center" | "end" | "space-between"; gap: number; padding: { top: number; right: number; bottom: number; left: number }; responsiveStack?: boolean; style?: { background?: string; borderColor?: string; borderWidth?: number; borderRadius?: number }; children?: OnsiteCell[]; block?: OnsiteBlock }
export interface OnsiteDocument { schemaVersion: 2; id: string; root: OnsiteCell }
export type ExperienceLayer = { mode: "auto" } | { mode: "relative"; relation: "above" | "below"; target: ExperienceTarget } | { mode: "always_on_top" } | { mode: "custom"; zIndex: number };
export interface ExperienceBehavior { dismissible: boolean; layer?: ExperienceLayer; zIndex?: number; placement?: "auto" | "top" | "right" | "bottom" | "left"; alignment?: "start" | "center" | "end"; offset?: number; pointer?: { enabled?: boolean; size?: number }; toastPosition?: "top-left" | "top-right" | "bottom-left" | "bottom-right"; autoDismissMs?: number | null; cursorOffset?: { x: number; y: number }; modalLayout?: "center" | "fullscreen"; backdrop?: boolean; backdropOpacity?: number; closeOnBackdrop?: boolean; slideoutPosition?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "center-left" | "center-right"; bannerPosition?: "top" | "bottom"; bannerDisplayMode?: "inline" | "overlay"; hotspotStyle?: "pulse" | "dot" | "question"; hotspotColor?: string }
export interface ExperienceTargeting { pageRules: PageRule[]; audience: { type: "all" } | { type: "segment"; segmentId: string } | { type: "segment_rules"; logic: "all" | "any"; conditions: Array<{ id: string; segmentId: string; operator: "matches" | "not_matches" }> }; trigger: { type: "page_load" } | { type: "custom_event"; eventName: string } | { type: "manual" }; frequency: { mode: "once" | "once_per_session" | "every_time"; cooldownHours?: number; maxImpressions?: number }; priority: number; interruptPolicy?: "queue" | "interrupt"; schedule?: { startsAt?: string; endsAt?: string }; allowedOrigins?: string[] }
export type ChecklistTargeting = Pick<ExperienceTargeting, "pageRules" | "audience" | "priority" | "schedule" | "allowedOrigins">;
export type ChecklistItemAction = { type: "launch_guide"; experienceId: string } | { type: "navigate"; url: string } | { type: "open_url"; url: string } | { type: "none" };
export type ChecklistItemCompletion = { type: "segment"; segmentId: string } | { type: "guide_completed"; experienceId: string } | { type: "item_clicked" };
export interface ChecklistItem { id: string; title: string; description?: string; action: ChecklistItemAction; completion: ChecklistItemCompletion }
export interface ChecklistExperienceDefinition { title: string; description?: string; items: ChecklistItem[]; behavior: { position: "bottom-left" | "bottom-right"; order: "any" | "sequential"; dismissible: boolean; initialState: "expanded" | "collapsed"; showRemainingCount: boolean }; completionMessage: { title: string; description?: string; acknowledgeLabel: string }; targeting: ChecklistTargeting; builder: WidgetBuilderState }
export type GuideAdvance = { type: "button" } | { type: "element_click"; target?: ExperienceTarget } | { type: "element_hover"; durationMs?: number; target?: ExperienceTarget } | { type: "custom_event"; eventName: string } | { type: "route"; pageRules: PageRule[] };
export interface GuidePresentation { delayMs?: number; missingTarget?: { action: "wait" | "skip" | "dismiss"; timeoutMs: number } }
export type GuideStepPattern = "anchored_card" | "modal";
export interface GuideStep { id: string; label?: string; pattern?: GuideStepPattern; content: ExperienceContent; builder?: WidgetBuilderState; size?: ExperienceSize; advance?: GuideAdvance; presentation?: GuidePresentation; target?: ExperienceTarget; behavior: Pick<ExperienceBehavior, "placement" | "alignment" | "offset" | "pointer" | "dismissible" | "layer" | "backdrop" | "backdropOpacity" | "closeOnBackdrop"> }
export function getGuideStepPattern(step: Pick<GuideStep, "pattern">): GuideStepPattern { return step.pattern ?? "anchored_card"; }
export function guideStepRequiresTarget(step: Pick<GuideStep, "pattern">): boolean { return getGuideStepPattern(step) === "anchored_card"; }
export function guideStepSupportsTargetAdvance(step: Pick<GuideStep, "pattern">): boolean { return guideStepRequiresTarget(step); }
export interface SurveyOption { id: string; label: string }
export type SurveyQuestion =
  | { id: string; type: "single_choice"; label: string; required?: boolean; options: SurveyOption[] }
  | { id: string; type: "multiple_choice"; label: string; required?: boolean; options: SurveyOption[] }
  | { id: string; type: "short_text"; label: string; required?: boolean; placeholder?: string; maxLength?: number }
  | { id: string; type: "long_text"; label: string; required?: boolean; placeholder?: string; maxLength?: number }
  | { id: string; type: "rating"; label: string; required?: boolean; min: number; max: number }
  | { id: string; type: "nps"; label: string; required?: boolean };
export interface SurveyBranchRule { questionId: string; operator: "equals" | "not_equals" | "includes" | "gte" | "lte" | "answered"; value?: string | number; nextStepId: string }
export interface SurveyBranching { rules: SurveyBranchRule[]; defaultNextStepId?: string }
export interface SurveyStep { branching?: SurveyBranching; id: string; content: { heading: string; body: string }; questions: SurveyQuestion[]; builder?: WidgetBuilderState; size?: ExperienceSize; behavior?: { layer?: ExperienceLayer } }
export interface SurveyConfig { presentation?: "structured"; instructions?: string; steps: SurveyStep[]; showProgress: boolean; allowBack: boolean; submitLabel: string }
export type ExperienceDefinition =
  | { content: ExperienceContent; design: ExperienceDesign; behavior: ExperienceBehavior; builder?: WidgetBuilderState; target?: ExperienceTarget; targeting: ExperienceTargeting; survey?: SurveyConfig; visualTheme?: VisualThemeState }
  | { steps: GuideStep[]; design: ExperienceDesign; behavior?: { layer?: ExperienceLayer }; targeting: ExperienceTargeting }
  | ChecklistExperienceDefinition
  | GeoAgentDefinition;
export interface ExperienceVersion { id: string; experienceId: string; versionNumber: number; revision: number; state: "draft" | "published"; definition: ExperienceDefinition; createdBy: string; createdAt: string; publishedAt: string | null }
export interface Experience { id: string; siteId: string; kind: ExperienceKind; widgetType: ExperienceWidgetType | null; builderMode: BuilderMode; name: string; status: ExperienceStatus; buildPageId: string | null; buildUrl: string | null; publishedVersionId: string | null; launchSetupCompletedAt?: string | null; guidedCapturePending?: boolean; createdBy: string; createdAt: string; updatedAt: string; draftVersion: ExperienceVersion | null; publishedVersion: ExperienceVersion | null }
export interface ExperienceAnalytics {
  experience: { id: string; name: string; kind: ExperienceKind; widgetType: ExperienceWidgetType | null };
  summary: { usersSeen: number; usersStarted: number; completed: number; dismissed: number; completionRate: number };
  guide: null | { steps: { stepId: string; stepIndex: number; usersReached: number; usersAdvanced: number; dropOff: number; dropOffRate: number; averageDurationMs: number }[] };
  survey: null | { usersSeen: number; started: number; submitted: number; responseCount?: number; abandoned: number; responseRate: number; abandonmentRate?: number; averageCompletionTimeMs?: number | null; medianCompletionTimeMs?: number | null; questions: SurveyQuestionResult[]; commonResponses?: SurveyResponsePattern[]; investigationGroups?: SurveyInvestigationGroup[]; latestFeedback?: SurveyFeedbackItem[] };
  checklist?: null | { usersShown: number; usersOpened: number; usersStarted: number; usersCompleted: number; completionRate: number; usersDismissed: number; items: Array<{ itemId: string; title: string; index: number; uniqueClicks: number; uniqueCompletions: number; completionRate: number }> };
  trend: { date: string; usersSeen: number; interacted: number; completed: number; dismissed: number; submitted: number; starts?: number; responses?: number; abandoned?: number; responseRate?: number; abandonmentRate?: number }[];
}
export interface SurveyRespondent { identityKey: string; identityType: "identified" | "anonymous"; trackedUserId: string | null; externalUserId: string | null; anonymousId: string | null; displayName: string; email: string | null; profilePath: string | null; lastSeenAt: string | null }
export interface SurveyAnswerDetail { questionId: string; label: string; type: SurveyQuestion["type"] | "legacy"; value: string | string[] | number; displayValue: string; malformed: boolean }
export interface SurveyResponseRecord { responseId: string; experienceId?: string; versionId?: string; impressionId: string; anonymousId: string; trackedUserId: string | null; sessionId: string; answers: SurveyAnswers; answerDetails?: SurveyAnswerDetail[]; respondent?: SurveyRespondent; startedAt: string; submittedAt: string | null; abandonedAt: string | null }
export interface SurveyDistributionItem { value: string; label?: string; count: number; percent: number }
export interface SurveyQuestionResult { schemaKey?: string; questionId: string; label: string; type: SurveyQuestion["type"]; question?: SurveyQuestion; versionIds?: string[]; historical?: boolean; responseCount: number; distribution?: SurveyDistributionItem[]; textResponses?: string[]; percentagesMayExceed100?: boolean; average?: number | null; median?: number | null; mode?: number | null; min?: number; max?: number; npsScore?: number | null; nps?: { promoters: number; passives: number; detractors: number } }
export interface SurveyResponsePattern { schemaKey: string; questionId: string; label: string; value: string; displayValue: string; count: number; percent: number; historical: boolean }
export interface SurveyInvestigationGroup extends SurveyResponsePattern { observation: string }
export interface SurveyFeedbackItem { responseId: string; questionId: string; questionLabel: string; text: string; submittedAt: string; respondent: SurveyRespondent }
export type SurveyAnswers = Record<string, string | string[] | number>;
export function isGuideDefinition(definition: ExperienceDefinition): definition is Extract<ExperienceDefinition, { steps: GuideStep[] }> { return "steps" in definition; }
export function isChecklistDefinition(definition: ExperienceDefinition): definition is ChecklistExperienceDefinition { return "items" in definition; }
export function isWidgetDefinition(definition: ExperienceDefinition): definition is Extract<ExperienceDefinition, { content: ExperienceContent }> { return "content" in definition; }
