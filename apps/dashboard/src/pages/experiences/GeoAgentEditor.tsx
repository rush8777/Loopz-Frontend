import { WebsiteExecutionSettings } from "../knowledge/ExecutionPolicySettings";
import { GeoGuidancePreview } from "./GeoGuidancePreview";
import { listSavedThemes } from "@/api/themes";
import type { SavedTheme } from "@/types/themes";
import { lazy, Suspense, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Badge, Button, Checkbox, Switch, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label, Textarea } from "@movcues/ui";
import { Compass, MessageSquareMore, MousePointer, Minus, Pencil, SendHorizontal, SquarePen } from "lucide-react";
import * as experiences from "@/api/experiences";
import { useAuth } from "@/auth/AuthContext";
import { GeoAgentSkills, SkillPreviewDiagnostics } from "./GeoAgentSkills";
import { previewGeoAgent } from "@/api/geoAgent";
import { knowledgeApi, type KnowledgeSource } from "@/api/knowledge";
import { PageHeader } from "@/components/PageHeader";
import { ErrorNotice, Metric, MetricGrid } from "@/components/PageSurface";
import { AudienceTargeting } from "@/components/experiences/AudienceTargeting";
import type { Segment } from "@/types/api";
import { isWidgetDefinition, type Experience } from "@/types/experiences";
import type { GuidancePreferences, GeoAgentConfig, GeoAgentDefinition, GeoAgentPreviewResult } from "@/types/geoAgent";
import { geoAgentPages, geoAgentSettingsTab, type GeoAgentSection } from "@/lib/geoAgentNavigation";
import { GeoAgentOverview } from "./GeoAgentOverview";
import { GeoAgentPageTargeting } from "./GeoAgentPageTargeting";
import type { KnowledgeAgentSelection } from "../knowledge/KnowledgePage";
import "./GeoAgentPreview.css";

const GeoAgentActivity = lazy(() => import("./GeoAgentActivity"));
const legacyPresentation: GuidancePreferences = { mode: "highlight", autoScroll: true, outline: true,
  backdrop: { enabled: false, opacity: 0.4 } };
const selectClass = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const errors: Record<string, string> = {
  invalid_geo_agent_sources: "Each selected source must be enabled and available to visitors before publishing.",
  geo_agent_verified_identity_required: "Add your Ed25519 public key to use segment targeting.",
  invalid_geo_guidance_cursor: "This Cursor Follower is no longer available. Choose another design.",
  invalid_geo_guidance_layout: "This Cursor Follower contains an invalid layout. Open the widget editor and save the design again.",
  geo_guidance_cursor_changed: "The Cursor Follower changed while you were editing. Reopen Guidance and select its latest saved design.",
  invalid_geo_agent_skills: "Remove unavailable skills from the widget before saving.",
  preview_visitor_context_required: "Enter a full URL for the visitor simulation.",
  invalid_visitor_identity: "The signed visitor identity could not be verified.",
  draft_conflict: "This draft changed elsewhere. Reload to get the latest saved revision.",
  reviewed_draft_changed: "This draft changed after review. Reload and review it again.",
};
const explain = (error: unknown) => error instanceof Error ? errors[error.message] ?? error.message : "Something went wrong. Try again.";

function EditableText({ label, value, onChange, maxLength, placeholder, rows = 3 }: {
  label: string; value: string; onChange: (value: string) => void; maxLength: number; placeholder?: string; rows?: number;
}) {
  const [editing, setEditing] = useState(false);
  return <div className="grid gap-1.5">
    <div className="flex items-start justify-between gap-3">
      <Label>{label}</Label>
      <Button type="button" variant="ghost" size="icon" className="size-7 shrink-0" aria-label={`${editing ? "Close" : "Edit"} ${label}`} onClick={() => setEditing(value => !value)}>
        <Pencil className="size-3.5" aria-hidden="true" />
      </Button>
    </div>
    {editing ? <Textarea autoFocus value={value} maxLength={maxLength} placeholder={placeholder} rows={rows} onChange={event => onChange(event.target.value)} />
      : <p className="min-h-10 whitespace-pre-wrap rounded-md border bg-muted/20 px-3 py-2 text-sm text-muted-foreground">{value || placeholder || "Not set"}</p>}
  </div>;
}

function launcherForeground(color: string) {
  const luminance = [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
    const channel = parseInt(color.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return sum + weight * (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  }, 0);
  return luminance > 0.179 ? "#000" : "#fff";
}

export function GeoAgentEditor({ experience, initial, orgId, siteId, segments, editable, dashboard }: {
  experience: Experience; initial: GeoAgentDefinition; orgId: string; siteId: string; segments: Segment[]; editable: boolean;
  dashboard?: {
    siteName: string;
    section: GeoAgentSection;
    KnowledgePage: ComponentType<{ agentSelection?: KnowledgeAgentSelection }>;
    hasOtherAgents: boolean;
    hasOtherPublishedAgent: boolean;
    segmentError: boolean;
  };
}) {
  const { user } = useAuth();
  const [saved, setSaved] = useState(experience);
  const [definition, setDefinition] = useState(initial);
  const [legacySection, setLegacySection] = useState<GeoAgentSection>("settings");
  const section = dashboard?.section ?? legacySection;
  const { pathname } = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const settingsTab = geoAgentSettingsTab(pathname, searchParams.get("tab"));
  const setSettingsTab = (tab: "chat" | "launcher" | "guidance" | "advanced") => setSearchParams(current => { const next = new URLSearchParams(current); next.set("tab", tab); return next; });
  const [sources, setSources] = useState<KnowledgeSource[] | null>(null);
  const [savedThemes, setSavedThemes] = useState<SavedTheme[]>([]);
  const [cursorWidgets, setCursorWidgets] = useState<Experience[] | null>(null);
  const [cursorError, setCursorError] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<{ draftVersionId: string; revision: number } | null>(null);
  const [question, setQuestion] = useState("");
  const [preview, setPreview] = useState<GeoAgentPreviewResult | null>(null);
  const [mode, setMode] = useState<"admin" | "visitor">("admin");
  const [visitorUrl, setVisitorUrl] = useState("");
  const [identityToken, setIdentityToken] = useState("");
  const [priorQuestion, setPriorQuestion] = useState("");
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState("");
  const [previewOpen, setPreviewOpen] = useState(true);
  const previewPanelId = useId();
  const previewLauncher = useRef<HTMLButtonElement>(null);
  const previewInput = useRef<HTMLInputElement>(null);
  const focusPreview = useRef(false);
  const { geoAgent: config, targeting } = definition;
  const { appearance } = config;
  const dock = appearance.dock ?? { preset: "dark" as const, width: 440, radius: 24, offset: 16, showResources: true };
  const dockMode = appearance.presentation === "side" ? "side" : "dock";
  const updateDock = (patch: Partial<NonNullable<GeoAgentConfig["appearance"]["dock"]>>) => changeAppearance({ dock: { ...dock, ...patch } });
  const guidance = config.guidance ?? { enabled: false, collapseOnStart: !config.guidancePresentation, reopenOnEnd: true };
  const theme = config.themeSnapshot;
  const presentation = config.guidancePresentation ?? legacyPresentation;
  const cursorOptions = useMemo(() => (cursorWidgets ?? []).flatMap(widget => [
    ...(widget.publishedVersion ? [{
      key: widget.publishedVersion.id, label: widget.name, version: widget.publishedVersion, revision: undefined,
    }] : []),
    ...(widget.draftVersion ? [{
      key: `${widget.draftVersion.id}:${widget.draftVersion.revision}`,
      label: widget.publishedVersion ? `${widget.name} · Saved draft` : widget.name,
      version: widget.draftVersion, revision: widget.draftVersion.revision,
    }] : []),
  ]), [cursorWidgets]);
  const { cursorVersionId, cursorVersionRevision } = presentation;
  const cursorKey = cursorVersionId && cursorVersionRevision !== undefined ? `${cursorVersionId}:${cursorVersionRevision}` : cursorVersionId ?? "";
  const cursorOption = cursorOptions.find(option => option.key === cursorKey);
  const selectedCursor = cursorOption?.version.definition;
  const savedCursor = saved.draftVersion && "geoAgent" in saved.draftVersion.definition ? saved.draftVersion.definition : undefined;
  const previewCursor = useMemo(() => {
    if (!cursorVersionId || presentation.mode !== "cursor_follow") return undefined;
    const previous = savedCursor?.geoAgent.guidancePresentation;
    if (previous?.cursorVersionId === cursorVersionId && previous.cursorVersionRevision === cursorVersionRevision && savedCursor?.guidanceCursor) {
      return savedCursor.guidanceCursor;
    }
    if (selectedCursor && isWidgetDefinition(selectedCursor)) return {
      design: selectedCursor.design, builder: selectedCursor.builder, cursorOffset: selectedCursor.behavior.cursorOffset,
    };
    return undefined;
  }, [cursorVersionId, cursorVersionRevision, presentation.mode, savedCursor, selectedCursor]);
  const chatStyle = theme?.components?.geo_agent;
  const dirty = JSON.stringify(saved.draftVersion?.definition) !== JSON.stringify(definition);
  const identityNeeded = targeting.audience.type !== "all";
  const launcherVisible = config.enabled && config.showLauncher;
  const panelOpen = previewOpen || !launcherVisible;
  const launcherText = appearance.launcher === "label" ? appearance.launcherLabel.trim() : "";
  const launcherName = `Chat with ${appearance.name}`;
  const showsPreview = section === "overview" || (section === "settings" && (settingsTab === "chat" || settingsTab === "launcher"));
  const isDashboardOverview = Boolean(dashboard && section === "overview");
  const KnowledgePage = dashboard?.KnowledgePage;
  const pageTitle = dashboard && section !== "overview" ? geoAgentPages.find(page => page.id === section)?.label : experience.name;
  const pageDescription = dashboard?.siteName ?? "Configure your customer-facing assistant.";
  const avatar = useMemo(() => {
    try { const url = new URL(appearance.avatarUrl ?? ""); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; }
    catch { return null; }
  }, [appearance.avatarUrl]);
  const previewStyle = {
    "--geo-preview-brand": appearance.brandColor,
    "--geo-preview-on-brand": launcherForeground(appearance.brandColor),
    ...(theme ? {
      "--geo-preview-bg": chatStyle?.background ?? theme.colors.background,
      "--geo-preview-ink": chatStyle?.text ?? theme.colors.text,
      "--geo-preview-border": theme.colors.border,
      "--geo-preview-surface": theme.colors.surface,
      "--geo-preview-radius": chatStyle?.radius ?? theme.radii.lg,
      "--geo-preview-spacing": chatStyle?.spacing ?? theme.spacing,
      fontFamily: theme.typography.bodyFontFamily,
      fontSize: chatStyle?.bodyFontSize ?? theme.typography.bodyFontSize,
    } : {}),
  } as CSSProperties;

  function togglePreview(open: boolean) {
    focusPreview.current = true;
    setPreviewOpen(open);
  }

  useLayoutEffect(() => {
    if (!focusPreview.current) return;
    focusPreview.current = false;
    (panelOpen || dockMode === "dock" ? previewInput : previewLauncher).current?.focus();
    const launcher = previewLauncher.current;
    launcher?.getAnimations?.().forEach(animation => animation.cancel());
    const label = launcher?.querySelector("span");
    label?.getAnimations?.().forEach(animation => animation.cancel());
    if (!panelOpen && launcher && window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches) {
      const width = launcher.getBoundingClientRect().width;
      launcher.animate([
        { opacity: 0, width: "52px", borderRadius: "26px", offset: 0, easing: "ease-out" },
        { opacity: 1, width: "52px", borderRadius: "26px", offset: 0.3, easing: "ease-in-out" },
        { opacity: 1, width: `${width}px`, borderRadius: "12px", offset: 0.8 },
        { opacity: 1, width: `${width}px`, borderRadius: "12px", offset: 1 },
      ].map(frame => ({ ...frame, overflow: "hidden", justifyContent: "flex-start" })), { duration: 500 });
      label?.animate([
        { opacity: 0, whiteSpace: "nowrap", flexShrink: "0", offset: 0 },
        { opacity: 0, whiteSpace: "nowrap", flexShrink: "0", offset: 0.7 },
        { opacity: 1, whiteSpace: "nowrap", flexShrink: "0", offset: 1 },
      ], { duration: 500, easing: "linear" });
    }
  }, [panelOpen]);

  useEffect(() => {
    if (!editable || section !== "knowledge" || KnowledgePage) return;
    const controller = new AbortController();
    void knowledgeApi(orgId, siteId).list(controller.signal).then(result => {
      if (!controller.signal.aborted) setSources(result);
    }).catch(error => { if (!controller.signal.aborted) setError(explain(error)); });
    return () => controller.abort();
  }, [editable, orgId, siteId, section, KnowledgePage]);

  useEffect(() => {
    if (section !== "settings" || settingsTab !== "chat" || !editable) return;
    let current = true;
    void listSavedThemes(orgId, siteId).then(result => { if (current) setSavedThemes(result.presets); }).catch(() => {});
    return () => { current = false; };
  }, [section, settingsTab, editable, orgId, siteId]);

  useEffect(() => {
    if (section !== "settings" || settingsTab !== "guidance" || !editable) return;
    let current = true;
    setCursorWidgets(null);
    setCursorError(false);
    void experiences.listExperiences(orgId, siteId, "widget", "cursor_follow").then(result => {
      if (current) setCursorWidgets(result.experiences.filter(widget => widget.status !== "archived"));
    }).catch(() => { if (current) setCursorError(true); });
    return () => { current = false; };
  }, [section, settingsTab, editable, orgId, siteId]);

  function changeConfig(patch: Partial<GeoAgentConfig>) {
    setDefinition(current => ({ ...current, geoAgent: { ...current.geoAgent, ...patch } }));
  }
  function changeAppearance(patch: Partial<GeoAgentConfig["appearance"]>) {
    setDefinition(current => ({ ...current, geoAgent: { ...current.geoAgent, appearance: { ...current.geoAgent.appearance, ...patch } } }));
  }
  function changeTargeting(patch: Partial<GeoAgentDefinition["targeting"]>) {
    setDefinition(current => ({ ...current, targeting: { ...current.targeting, ...patch } }));
  }

  async function saveDraft() {
    if (targeting.pageRules.some(rule => !rule.value.trim())) throw new Error("Enter a value for every page rule before saving.");
    const draft = saved.draftVersion;
    if (!draft) throw new Error("Draft not found.");
    if (!dirty) return draft;
    const response = await experiences.updateExperience(orgId, siteId, saved.id, { definition, revision: draft.revision });
    if (!response.draftVersion || !("geoAgent" in response.draftVersion.definition)) throw new Error("Draft not found.");
    setSaved(response);
    setDefinition(response.draftVersion.definition);
    return response.draftVersion;
  }
  async function apply(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try { await action(); } catch (failure) { setError(explain(failure)); }
    finally { setBusy(false); }
  }
  async function test(event: FormEvent) {
    event.preventDefault();
    if (!question.trim() || testing) return;
    setTesting(true);
    setTestError("");
    setPreview(null);
    try {
      setPreview(await previewGeoAgent(orgId, siteId, experience.id, config, question, {
        mode, priorQuestion: priorQuestion.trim() || undefined,
        ...(mode === "visitor" ? { url: visitorUrl.trim(), targeting, identityToken: identityToken.trim() || undefined } : {}),
      }));
    }
    catch (failure) { setTestError(explain(failure)); }
    finally { setTesting(false); }
  }

  const agentSelection: KnowledgeAgentSelection = { selected: config.sourceIds, disabled: !editable || busy, onChange: sourceIds => changeConfig({ sourceIds }) };

  function knowledgeSettings(availableSources: KnowledgeSource[]) {
    return <fieldset disabled={!editable || busy} className="mt-6 grid gap-5 rounded-lg border bg-card p-4 sm:p-6">
      <div><h2 className="text-base font-semibold">Agent knowledge settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">Choose sources that have visitor access. {!KnowledgePage && <Link className="font-medium text-foreground underline underline-offset-4" to="/knowledge">Manage sources</Link>}</p></div>
      {availableSources.filter(source => source.visibility === "public" || config.sourceIds.includes(source.id)).map(source => {
        const checked = config.sourceIds.includes(source.id);
        const available = source.enabled && source.visibility === "public";
        return <label key={source.id} className="flex items-center gap-3 rounded-lg border px-4 py-3 text-sm">
          <Checkbox checked={checked} disabled={!checked && !available} onCheckedChange={value => changeConfig({ sourceIds: value === true ? [...config.sourceIds, source.id] : config.sourceIds.filter(id => id !== source.id) })} />
          {source.name} <span className="text-xs text-muted-foreground">{available ? source.status : "Unavailable"}</span>
        </label>;
      })}
      {config.sourceIds.filter(id => !availableSources.some(source => source.id === id)).map(id => <Button key={id} variant="outline" size="sm" onClick={() => changeConfig({ sourceIds: config.sourceIds.filter(sourceId => sourceId !== id) })}>Remove unavailable source</Button>)}
    </fieldset>;
  }

  const actions = <div className="flex flex-wrap items-center gap-2">
    <Badge variant="outline" className="capitalize">{saved.status === "published" ? "Live" : saved.status}</Badge>
    {saved.status === "published" && editable && <Button variant="outline" disabled={busy} onClick={() => void apply(async () => {
      setSaved(await experiences.pauseExperience(orgId, siteId, saved.id));
      setNotice("Geo Agent paused.");
    })}>Pause</Button>}
    <Button variant="outline" disabled={!editable || !dirty || busy} onClick={() => void apply(async () => { await saveDraft(); setNotice("Draft saved."); })}>Save draft</Button>
    <Button disabled={!editable || busy} onClick={() => void apply(async () => {
      const draft = await saveDraft();
      setReview({ draftVersionId: draft.id, revision: draft.revision });
    })}>Review &amp; publish</Button>
  </div>;

  return <div className={dashboard ? undefined : "relative mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8"}>
    {!dashboard && <div className="pointer-events-none absolute right-8 top-5 hidden lg:flex"><img src="/movcues_logo.png" alt="movcues" className="h-8 w-auto object-contain" /></div>}
    {section !== "activity" && !(section === "knowledge" && /^\/knowledge\/interface\/[^/]+\/?$/i.test(pathname)) && <PageHeader section="Adoption Agent" title={pageTitle} description={section === "knowledge" || dashboard ? undefined : pageDescription} actions={actions} className={!dashboard ? "lg:pr-28" : undefined} />}
    {!dashboard && <nav className="mb-5 flex flex-wrap gap-2" aria-label="Agent management">
      {geoAgentPages.filter(page => page.id !== "knowledge" || editable).map(page => <Button type="button" key={page.id} variant={section === page.id ? "outline" : "ghost"}
        aria-current={section === page.id ? "page" : undefined} onClick={() => setLegacySection(page.id)}>{page.label}</Button>)}
    </nav>}
    {error && !review && <ErrorNotice>{error}</ErrorNotice>}{notice && <p role="status" className="my-2 text-sm">{notice}</p>}
    {!editable && section !== "activity" && <p className="my-2 text-sm text-muted-foreground">Workspace administrators can edit and publish this widget.</p>}
    {section === "settings" && <nav aria-label="Agent settings sections" className="mb-5 flex flex-wrap gap-1 border-b">{(["chat", "launcher", "guidance", "advanced"] as const).map(tab => <Button key={tab} type="button" variant="ghost" aria-pressed={settingsTab === tab} className={settingsTab === tab ? "rounded-b-none border-b-2 border-primary" : ""} onClick={() => setSettingsTab(tab)}>{tab === "chat" ? "Chat" : tab === "launcher" ? "Launcher" : tab === "guidance" ? "Guidance" : "Advanced"}</Button>)}</nav>}
    {section === "knowledge" && (KnowledgePage ? <Suspense fallback={<p role="status">Loading knowledge…</p>}>
      <KnowledgePage agentSelection={agentSelection} />
    </Suspense> : sources ? knowledgeSettings(sources) : !error && <p role="status">Loading knowledge…</p>)}
    <div className={isDashboardOverview
      ? "grid min-w-0 grid-cols-1 items-start gap-5"
      : showsPreview ? "grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(280px,320px)]" : undefined}>
      {section === "overview" && !dashboard && <section className="space-y-4 rounded-lg border bg-card p-4 sm:p-6" aria-label="Agent overview">
        <h2 className="text-base font-semibold">Overview</h2>
        <MetricGrid className="lg:grid-cols-3">
          <Metric label="Knowledge sources" value={config.sourceIds.length} />
          <Metric label="Skills" value={config.skillIds?.length ?? 0} />
          <Metric label="Page targeting" value={targeting.pageRules.length || "All pages"} />
        </MetricGrid>
      </section>}
      {section === "settings" && settingsTab === "chat" && <fieldset disabled={!editable || busy} className="grid min-w-0 gap-5 rounded-lg border bg-card p-4 sm:p-6">
        <div><h2 className="text-base font-semibold">Chat identity</h2><p className="mt-1 text-sm text-muted-foreground">Customize how Geo looks, greets visitors and responds.</p></div>
        <Label className="grid gap-1.5">Saved design system<select className={selectClass} value="" onChange={event => {
          const preset = savedThemes.find(savedTheme => savedTheme.id === event.target.value);
          if (preset) changeConfig({ themeSnapshot: preset.tokens, themeName: preset.name });
          else if (event.target.value === "clear") changeConfig({ themeSnapshot: undefined, themeName: undefined });
        }}>
          <option value="">{config.themeName ?? "Default chat styling"}</option>
          {savedThemes.map(preset => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          {theme && <option value="clear">Use default chat styling</option>}
        </select></Label>
        <Label className="grid gap-1.5">Assistant name<Input maxLength={60} value={appearance.name} onChange={event => changeAppearance({ name: event.target.value })} /></Label>
        <Label className="grid gap-1.5">Avatar URL<Input type="url" value={appearance.avatarUrl ?? ""} placeholder="https://…" onChange={event => changeAppearance({ avatarUrl: event.target.value || undefined })} /></Label>
        <div className="grid gap-5 sm:grid-cols-2">
          <Label className="grid gap-1.5">Brand color<Input type="color" className="size-10 cursor-pointer rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border [&::-webkit-color-swatch]:border-slate-300 [&::-webkit-color-swatch-wrapper]:rounded-full [&::-webkit-color-swatch-wrapper]:p-0" value={appearance.brandColor} onChange={event => changeAppearance({ brandColor: event.target.value })} /></Label>
          <Label className="grid gap-1.5">Theme<select className={selectClass} value={appearance.theme} onChange={event => changeAppearance({ theme: event.target.value as typeof appearance.theme })}><option value="system">Match device</option><option value="light">Light</option><option value="dark">Dark</option></select></Label>
        </div>
        <EditableText label="Welcome message" value={appearance.welcome} maxLength={500} onChange={value => changeAppearance({ welcome: value })} />
        <EditableText label="Tone and presentation instructions" value={config.instructions} maxLength={1500} rows={4} onChange={value => changeConfig({ instructions: value })} />
        <EditableText label="Fallback reply" value={config.fallback} maxLength={350} onChange={value => changeConfig({ fallback: value })} />
        <Label className="grid gap-1.5">Input placeholder<Input value={appearance.placeholder} maxLength={80} onChange={event => changeAppearance({ placeholder: event.target.value })} /></Label>
        <EditableText label="Suggested questions, one per line" value={appearance.suggestions.join("\n")} maxLength={605} rows={4} onChange={value => changeAppearance({ suggestions: value.split("\n").map(item => item.trim().slice(0, 120)).filter(Boolean).slice(0, 5) })} />
      </fieldset>}
      {section === "skills" && <fieldset disabled={!editable || busy} className="min-w-0 rounded-lg border bg-card p-4 sm:p-6">
        <GeoAgentSkills orgId={orgId} siteId={siteId} administratorId={user?.id} selected={config.skillIds ?? []} onChange={skillIds => changeConfig({ skillIds })} editable={editable} />
        <div className="mt-5 grid gap-3 border-t pt-4">
          <label className="flex items-center gap-2 text-sm font-medium"><Switch checked={guidance.enabled}
            onCheckedChange={value => changeConfig({ guidance: { ...guidance, enabled: value === true } })} />Allow visitors to launch guides</label>
        </div>
      </fieldset>}
      {section === "settings" && settingsTab === "launcher" && <fieldset disabled={!editable || busy} className="grid min-w-0 gap-5 rounded-lg border bg-card p-4 sm:p-6">
        <div><h2 className="text-base font-semibold">Launcher and targeting</h2><p className="mt-1 text-sm text-muted-foreground">Choose how Geo appears, customize the command dock, then publish to your selected pages.</p></div>
        {dashboard?.segmentError && <ErrorNotice>Couldn’t load saved segments. Reload to try again.</ErrorNotice>}
        <label className="flex items-center justify-between gap-3 text-sm font-medium">Enable Geo
          <Switch checked={launcherVisible} onCheckedChange={value => changeConfig({ enabled: value, showLauncher: value })} />
        </label>
        <GeoAgentPageTargeting orgId={orgId} siteId={siteId} rules={targeting.pageRules} onChange={pageRules => changeTargeting({ pageRules })} editable={editable && !busy} />
        <Label className="grid gap-1.5">Geo presentation<select className={selectClass} value={dockMode} onChange={event => changeAppearance({ presentation: event.target.value as typeof dockMode })}>
          <option value="dock">Bottom-center command dock</option><option value="side">Side chat</option>
        </select></Label>
        {dockMode !== "side" && <div className="grid gap-4 rounded-xl border p-4">
          <div><h3 className="text-sm font-semibold">Command dock</h3><p className="text-xs text-muted-foreground">Applies to the collapsed and expanded command dock. During a task, Geo uses its original compact execution dock.</p></div>
          <div className="relative flex min-h-32 items-end justify-center overflow-hidden rounded-xl border bg-muted/30 px-2" style={{ paddingBottom: Math.min(40, dock.offset / 2) }}>
            <div className="flex min-w-0 items-center gap-2 border px-2 py-1.5 shadow-md" style={{ width: dock.width, maxWidth: "100%", borderRadius: dock.radius, background: dock.preset === "light" ? "#fff" : dock.preset === "glass" ? "#233149cc" : dock.preset === "gradient" ? "linear-gradient(115deg,#253044,#314a79)" : "#253044", color: dock.preset === "light" ? "#172033" : "#f5f7fc" }}>
              <img src="/geo/companion.webp" alt="" className="size-8 shrink-0 rounded-full object-cover" />
              <span className="min-w-0 flex-1 truncate text-xs opacity-80">{appearance.placeholder === "Ask a question…" ? "What would you like to do?" : appearance.placeholder}</span>
              {dock.showResources && <Compass className="size-4 shrink-0" aria-hidden="true" />}
              <MousePointer className="size-4 shrink-0" aria-hidden="true" />
              <span className="grid size-8 shrink-0 place-items-center rounded-full" style={{ background: appearance.brandColor, color: launcherForeground(appearance.brandColor) }}><SendHorizontal className="size-4" aria-hidden="true" /></span>
            </div>
          </div>
          <Label className="grid gap-1.5">Finish<select className={selectClass} value={dock.preset} onChange={event => updateDock({ preset: event.target.value as typeof dock.preset })}><option value="dark">Midnight</option><option value="glass">Frosted glass</option><option value="light">Porcelain</option><option value="gradient">Blue gradient</option></select></Label>
          <Label className="grid gap-1.5">Width · {dock.width}px<input type="range" min={320} max={620} step={10} value={dock.width} onChange={event => updateDock({ width: Number(event.target.value) })} /></Label>
          <Label className="grid gap-1.5">Corner radius · {dock.radius}px<input type="range" min={10} max={30} value={dock.radius} onChange={event => updateDock({ radius: Number(event.target.value) })} /></Label>
          <Label className="grid gap-1.5">Bottom offset · {dock.offset}px<input type="range" min={8} max={80} value={dock.offset} onChange={event => updateDock({ offset: Number(event.target.value) })} /></Label>
          <label className="flex items-center justify-between gap-3 text-sm font-medium">Show resource center<Switch checked={dock.showResources} onCheckedChange={showResources => updateDock({ showResources })} /></label>
        </div>}
        {dockMode !== "dock" && <>
          <Label className="grid gap-1.5">Launcher style<select className={selectClass} value={appearance.launcher} onChange={event => changeAppearance({ launcher: event.target.value as typeof appearance.launcher })}><option value="icon">Icon</option><option value="label">Icon + text</option></select></Label>
          <Label className="grid gap-1.5">Launcher position<select className={selectClass} value={appearance.position} onChange={event => changeAppearance({ position: event.target.value as typeof appearance.position })}><option value="bottom-right">Bottom right</option><option value="bottom-left">Bottom left</option></select></Label>
        {appearance.launcher === "label" && <Label className="grid gap-1.5">Launcher label<Input value={appearance.launcherLabel} maxLength={35} onChange={event => changeAppearance({ launcherLabel: event.target.value })} /></Label>}

        </>}
        <AudienceTargeting audience={targeting.audience} segments={segments} onChange={audience => changeTargeting({ audience })} />
        {identityNeeded && !config.identityPublicKey && <p className="text-sm text-muted-foreground">Verified audiences require a visitor identity public key. <Button variant="ghost" type="button" onClick={() => setSettingsTab("advanced")}>Open advanced settings</Button></p>}
      </fieldset>}
      {section === "settings" && settingsTab === "advanced" && <fieldset disabled={!editable || busy} className="grid min-w-0 gap-5 rounded-lg border bg-card p-4 sm:p-6">
        <div><h2 className="text-base font-semibold">Advanced settings</h2><p className="mt-1 text-sm text-muted-foreground">Manage conversation history and verified visitor identity.</p></div>
        <WebsiteExecutionSettings key={siteId} orgId={orgId} siteId={siteId} />
        <Label className="grid gap-1.5">Remember conversation<select aria-describedby="geo-conversation-persistence" className={selectClass} value={config.persistence} onChange={event => changeConfig({ persistence: event.target.value as GeoAgentConfig["persistence"] })}><option value="tab">Across pages in this tab</option><option value="page">On this page only</option></select></Label>
        <p id="geo-conversation-persistence" className="-mt-3 text-sm text-muted-foreground">
          {config.persistence === "tab"
            ? "Keeps the conversation when the same visitor returns to this published agent in the same tab, including after a reload."
            : "Starts a fresh chat after navigation or reload."}
        </p>
        <details className="border-t pt-4"><summary className="cursor-pointer text-sm font-semibold">Security &amp; Identity{identityNeeded && !config.identityPublicKey ? " · Public key required" : ""}</summary><div className="pt-4"><EditableText label={`Visitor identity public key${identityNeeded ? " (required for this audience)" : " (optional)"}`} value={config.identityPublicKey ?? ""} maxLength={512} placeholder="-----BEGIN PUBLIC KEY-----" rows={4} onChange={value => changeConfig({ identityPublicKey: value || undefined })} /></div></details>
      </fieldset>}
      {section === "settings" && settingsTab === "guidance" && <fieldset disabled={!editable || busy} className="grid min-w-0 gap-5 rounded-lg border bg-card p-4 sm:p-6">
        <section className="grid gap-4" aria-label="Guidance preferences">
          <h2 className="text-base font-semibold">Guidance preferences</h2>
          <h3 className="text-sm font-semibold">Presentation</h3>
          <Label className="flex flex-wrap items-center justify-between gap-3">Presentation style
            <select className="h-9 w-48 rounded-md border border-input bg-background px-2 text-sm" value={presentation.mode}
              onChange={event => changeConfig({ guidancePresentation: { ...presentation, mode: event.target.value as GuidancePreferences["mode"] } })}>
              <option value="highlight">Highlight</option>
              <option value="cursor_follow">Cursor follower</option>
              <option value="anchored">Anchored instruction</option>
            </select>
          </Label>
          {presentation.mode === "cursor_follow" && <div className="grid gap-1.5">
            <Label className="flex flex-wrap items-center justify-between gap-3">Cursor Follower design
              <select className="h-9 w-48 rounded-md border border-input bg-background px-2 text-sm" value={cursorKey}
                onChange={event => {
                  const option = cursorOptions.find(item => item.key === event.target.value);
                  changeConfig({ guidancePresentation: { ...presentation, cursorVersionId: option?.version.id, cursorVersionRevision: option?.revision } });
                }}>
                <option value="">Default Cursor Follower</option>
                {cursorKey && !cursorOption && <option value={cursorKey}>Previously selected version</option>}
                {cursorOptions.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
              </select>
            </Label>
            {cursorError && <p className="text-sm text-destructive" role="status">Cursor Follower designs couldn’t load.</p>}
            <p className="text-sm text-muted-foreground">Geo uses the saved design. Choosing it here doesn’t publish the standalone widget.</p>
          </div>}
          <GeoGuidancePreview appearance={appearance} theme={theme} preferences={presentation} cursorDesign={previewCursor} />
          <h3 className="border-t pt-4 text-sm font-semibold">Target behaviour</h3>
          <label className="flex items-center justify-between gap-3 text-sm">Automatically scroll to target<Switch checked={presentation.autoScroll}
            onCheckedChange={value => changeConfig({ guidancePresentation: { ...presentation, autoScroll: value } })} /></label>
          <label className="flex items-center justify-between gap-3 text-sm">Show target outline<Switch checked={presentation.outline}
            onCheckedChange={value => changeConfig({ guidancePresentation: { ...presentation, outline: value } })} /></label>
          <h3 className="border-t pt-4 text-sm font-semibold">Backdrop</h3>
          <label className="flex items-center justify-between gap-3 text-sm">Enable backdrop<Switch checked={presentation.backdrop.enabled}
            onCheckedChange={value => changeConfig({ guidancePresentation: { ...presentation, backdrop: { ...presentation.backdrop, enabled: value } } })} /></label>
          {presentation.backdrop.enabled && <Label className="grid gap-1.5">Backdrop opacity ({Math.round(presentation.backdrop.opacity * 100)}%)
            <input type="range" min={0} max={75} step={1} value={Math.round(presentation.backdrop.opacity * 100)}
              onChange={event => changeConfig({ guidancePresentation: { ...presentation, backdrop: { ...presentation.backdrop, opacity: Number(event.target.value) / 100 } } })} />
          </Label>}
          <h3 className="border-t pt-4 text-sm font-semibold">Chat behaviour</h3>
          <label className="flex items-center justify-between gap-3 text-sm">Collapse chat when guidance starts<Switch checked={guidance.collapseOnStart}
            onCheckedChange={value => changeConfig({ guidance: { ...guidance, collapseOnStart: value } })} /></label>
          <label className="flex items-center justify-between gap-3 text-sm">Reopen chat when guidance ends<Switch checked={guidance.reopenOnEnd}
            onCheckedChange={value => changeConfig({ guidance: { ...guidance, reopenOnEnd: value } })} /></label>
        </section>
      </fieldset>}
      {showsPreview && <section className={isDashboardOverview
        ? "min-w-0 space-y-2 rounded-lg border bg-card p-2 sm:p-2.5"
        : "min-w-0 space-y-4 rounded-lg border bg-card p-4 sm:p-5"} aria-label="Widget preview" id="geo-agent-preview">
        {!isDashboardOverview && <div className="min-w-0">
          <h2 className="text-base font-semibold">Live preview</h2>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">Preview and test your assistant privately.</p>
        </div>}
        <div className={isDashboardOverview ? "geo-agent-preview geo-agent-overview-stage rounded-xl" : "geo-agent-preview"}
          data-side={appearance.position} data-theme={appearance.theme} data-presentation={dockMode} style={{ ...previewStyle,
            ...(dockMode === "dock" ? { "--geo-preview-dock-width": `${dock.width}px`, "--geo-preview-dock-radius": `${dock.radius}px`, "--geo-preview-dock-offset": `${dock.offset}px`, "--geo-preview-dock-bg": dock.preset === "light" ? "#fff" : dock.preset === "glass" ? "#233149cc" : dock.preset === "gradient" ? "linear-gradient(115deg,#253044,#314a79)" : "#253044", "--geo-preview-dock-ink": dock.preset === "light" ? "#172033" : "#f5f7fc" } : {})
          } as CSSProperties}>
          {isDashboardOverview && dockMode === "side" && <span className="geo-overview-try-label">Test {appearance.name}</span>}
          <div id={previewPanelId} className="geo-agent-preview__panel" data-open={panelOpen} inert={dockMode === "side" && !panelOpen}
            onKeyDown={event => {
              if (event.key === "Escape" && launcherVisible && !event.defaultPrevented) {
                event.preventDefault();
                event.stopPropagation();
                togglePreview(false);
              }
            }}>
            <div className="geo-agent-preview__header" inert={dockMode === "dock" && !panelOpen}>
              {dockMode === "side" && avatar && <img className="size-[26px] shrink-0 rounded-full object-cover" alt="" referrerPolicy="no-referrer" src={avatar} />}
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{appearance.name}</span>
              <div className="geo-agent-preview__controls"><button type="button" className="geo-agent-preview__icon" aria-label="New preview chat" disabled={testing} onClick={() => {
                setQuestion("");
                setPreview(null);
                setTestError("");
                previewInput.current?.focus();
              }}><SquarePen size={16} aria-hidden="true" /></button>
              {launcherVisible && <button type="button" className="geo-agent-preview__icon" aria-label="Collapse chat preview" onClick={() => togglePreview(false)}><Minus size={16} aria-hidden="true" /></button>}</div>
            </div>
            <div className="geo-agent-preview__messages" inert={dockMode === "dock" && !panelOpen}>
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{appearance.welcome}</p>
              {appearance.suggestions.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{appearance.suggestions.map((suggestion, index) => <button key={index} type="button" className="geo-agent-preview__suggestion"
                onClick={() => { setQuestion(suggestion); previewInput.current?.focus(); }}>{suggestion}</button>)}</div>}
              {preview && <div className="mt-3 space-y-2 text-sm leading-relaxed">
                <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{preview.message}</p>
                {preview.reasoning?.fallbackReason === "configuration" &&
                  <p className="mt-2 text-sm text-muted-foreground">Check that AI is enabled on the backend and the configured provider and model are valid.</p>}
                {preview.citations.map(citation => <div key={citation.documentId}>{citation.url ? <a className="text-xs underline" href={citation.url} target="_blank" rel="noreferrer">{citation.title}</a> : <span className="text-xs">{citation.title}</span>}</div>)}
                <SkillPreviewDiagnostics result={preview} />
              </div>}
            </div>
            <div className="geo-agent-preview__footer">
              <form className="geo-agent-preview__composer" onSubmit={event => { if (dockMode === "dock" && !panelOpen) setPreviewOpen(true); void test(event); }}>
                {dockMode === "dock" && <img src="/geo/companion.webp" alt="" className="size-8 shrink-0 rounded-full object-cover" />}
                <input ref={previewInput} onClick={() => { if (dockMode === "dock") setPreviewOpen(true); }} aria-label="Preview question" maxLength={1000} value={question} onChange={event => setQuestion(event.target.value)} placeholder={dockMode === "dock" && appearance.placeholder === "Ask a question…" ? "What would you like to do?" : appearance.placeholder} />
                {dockMode === "dock" && <>{dock.showResources && <Compass size={16} aria-hidden="true" />}<MousePointer size={16} aria-hidden="true" /></>}
                <button type="submit" className="geo-agent-preview__icon" aria-label="Ask" disabled={!editable || !question.trim() || testing || (mode === "visitor" && !visitorUrl.trim())}><SendHorizontal size={20} aria-hidden="true" /></button>
              </form>
              {testing && <p role="status" className="mt-1 text-xs">Preparing a response…</p>}
              {testError && <ErrorNotice>{testError}</ErrorNotice>}
              <p className="geo-agent-preview__attribution">AI assistance powered by <a href="https://movcues.com/" target="_blank" rel="noopener noreferrer">Movcues</a>. Screen access may read approved page controls when you ask. Responses may be inaccurate.</p>
            </div>
          </div>
          {launcherVisible && dockMode === "side" && <button ref={previewLauncher} type="button" className={isDashboardOverview ? "geo-agent-preview__launcher geo-agent-overview-launcher" : "geo-agent-preview__launcher"} aria-label={launcherText ? `${launcherText} · ${launcherName}` : launcherName}
            aria-controls={previewPanelId} aria-expanded={panelOpen} inert={panelOpen && !isDashboardOverview} onClick={() => togglePreview(true)}>
            <MessageSquareMore size={24} aria-hidden="true" className="shrink-0" />
            {launcherText && <span>{launcherText}</span>}
          </button>}
          {isDashboardOverview && <Link to={geoAgentPages.find(page => page.id === "settings")!.path} className="geo-overview-edit">Edit</Link>}
        </div>
        {!launcherVisible && <p className="text-sm text-muted-foreground">The launcher is hidden.</p>}
        {editable && !isDashboardOverview && <details className="text-sm">
            <summary className="cursor-pointer font-medium">Test context</summary>
            <div className="mt-2 grid gap-2">
              <Label className="grid gap-1.5">Preview mode<select className={selectClass} value={mode} onChange={event => { setMode(event.target.value as typeof mode); setPreview(null); }}>
                <option value="admin">Admin diagnostics</option><option value="visitor">Simulated visitor</option>
              </select></Label>
              {mode === "visitor" && <>
                <Label className="grid gap-1.5">Visitor page URL<Input type="url" maxLength={2048} placeholder="https://your-app.example/settings" value={visitorUrl} onChange={event => setVisitorUrl(event.target.value)} /></Label>
                <Label className="grid gap-1.5">Signed visitor identity (optional)<Input type="password" autoComplete="off" maxLength={4000} value={identityToken} onChange={event => setIdentityToken(event.target.value)} /></Label>
              </>}
              <Label className="grid gap-1.5">Previous question (optional)<Input maxLength={1000} value={priorQuestion} onChange={event => setPriorQuestion(event.target.value)} /></Label>
            </div>
        </details>}
      </section>}
      {isDashboardOverview && <GeoAgentOverview definition={definition} editable={editable} hasOtherAgents={Boolean(dashboard?.hasOtherAgents)} />}
    </div>
    {section === "activity" && <Suspense fallback={<p role="status">Loading activity…</p>}>
      <GeoAgentActivity key={JSON.stringify([orgId, siteId, experience.id])} orgId={orgId} siteId={siteId} experienceId={experience.id} editable={editable} />
    </Suspense>}
    {review && <Dialog open onOpenChange={open => { if (!open && !busy) { setReview(null); setError(""); } }}><DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto">
      <DialogHeader className="border-b px-5 py-4 pr-12"><DialogTitle className="text-[17px] tracking-[-0.01em]">Publish {experience.name}?</DialogTitle><DialogDescription className="text-[13px] leading-5">{launcherVisible ? "Visitors who match your page and audience rules will see this launcher." : "The launcher is currently hidden by the widget settings."}</DialogDescription></DialogHeader>
      <div className="space-y-4 px-5 py-5">
        <dl className="divide-y rounded-lg border text-sm">
          {[["Sources", config.sourceIds.length], ["Skills", config.skillIds?.length ?? 0], ["Interactive guidance", guidance.enabled ? "Enabled" : "Disabled"], ["Pages", targeting.pageRules.length || "All"], ["Audience", identityNeeded ? "Verified segment" : "All visitors"]].map(([label, value]) => <div key={label} className="flex items-center justify-between gap-4 px-4 py-3"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}
        </dl>
        {launcherVisible && dashboard?.hasOtherPublishedAgent && <p className="text-sm text-muted-foreground">Another Geo Agent is published on this site. If both match a visitor, delivery priority and agent ID determine which launcher appears.</p>}
        {error && <ErrorNotice>{error}</ErrorNotice>}
      </div>
      <DialogFooter className="border-t px-5 py-3"><Button variant="ghost" disabled={busy} onClick={() => setReview(null)}>Cancel</Button><Button disabled={busy} onClick={() => void apply(async () => {
        setSaved(await experiences.publishExperience(orgId, siteId, saved.id, review));
        setReview(null);
        setNotice("Geo Agent published.");
      })}>Publish now</Button></DialogFooter>
    </DialogContent></Dialog>}
  </div>;
}
