import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MoreHorizontal, Pencil, Plus, RefreshCw } from "lucide-react";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Input, Switch } from "@movcues/ui";
import { agentSkills, skillStatus, type AgentSkill } from "@/api/agentSkills";
import { GeoWorkflowSkillEditor, composerStorageKey } from "./GeoWorkflowSkillEditor";
import type { GeoActionOutcome, GeoAgentPreviewResult, GeoReasoningFlag } from "@/types/geoAgent";

export function GeoAgentSkills({ orgId, siteId, administratorId, selected, onChange, editable }: {
  orgId: string; siteId: string; administratorId?: string; selected: string[]; onChange(ids: string[]): void; editable: boolean;
}) {
  const [skills, setSkills] = useState<AgentSkill[] | null>(null);
  const [search, setSearch] = useState("");
  const [error, setError] = useState(false);
  const [executionEnabled, setExecutionEnabled] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [queryParams] = useSearchParams();
  const article = queryParams.get("article") ?? undefined;
  const storageKey = administratorId ? composerStorageKey(administratorId, orgId, siteId, article) : undefined;
  const [editing, setEditing] = useState<AgentSkill | "new" | null>(() => article ? "new" : null);
  const [startFresh, setStartFresh] = useState(false);
  const [recordingEnabled, setRecordingEnabled] = useState(false);
  const reload = () => { setSkills(null); setError(false); setRefresh(n => n + 1); };
  useEffect(() => {
    if (!editable) return;
    const controller = new AbortController();
    void agentSkills(orgId, siteId).list(controller.signal).then(result => {
      if (!controller.signal.aborted) { setSkills(result.skills); setExecutionEnabled(result.executionEnabled === true); setRecordingEnabled(result.recordingEnabled === true); }
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [orgId, siteId, editable, refresh]);
  if (!editable) return <p className="text-sm text-muted-foreground">Administrators manage the skills available to this widget.</p>;
  const query = search.trim().toLowerCase();
  const visible = skills?.filter(({ metadata }) => [metadata.name, metadata.description, ...metadata.keywords].some(text => text.toLowerCase().includes(query)));
  return <section className="grid gap-3">
    <div className="flex justify-end">
      <div className="flex items-center gap-1"><Button type="button" size="sm" onClick={() => { setStartFresh(true); setEditing("new"); }}><Plus className="size-4" aria-hidden />New skill</Button>
        <DropdownMenu><DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="More skill options"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end"><DropdownMenuItem asChild><Link to="/experiences/guides">Manage guides</Link></DropdownMenuItem></DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
    {editing && <Dialog open onOpenChange={open => { if (!open) setEditing(null); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-2xl overflow-y-auto p-0">
        <DialogHeader className="px-5 pt-5 pr-12"><DialogTitle className="text-[17px] tracking-[-0.01em]">{editing === "new" ? "New natural-language skill" : "Edit skill"}</DialogTitle><DialogDescription className="text-[13px] leading-5">{editing === "new" ? "Create a workflow for Geo to help visitors." : `Review and update ${editing.metadata.name}.`}</DialogDescription></DialogHeader>
        <GeoWorkflowSkillEditor key={editing === "new" ? "new" : editing.id} orgId={orgId} siteId={siteId} executionEnabled={executionEnabled} recordingEnabled={recordingEnabled} documentId={editing === "new" ? article : undefined} storageKey={editing === "new" ? storageKey : undefined} skill={editing === "new" ? undefined : editing} startFresh={editing === "new" && startFresh} inDialog
          onClose={() => setEditing(null)} onChanged={reload} onSelect={id => onChange(selected.includes(id) || selected.length >= 500 ? selected : [...selected, id])} />
      </DialogContent>
    </Dialog>}
    <div className="flex items-center gap-2">
      <Input aria-label="Search skills" placeholder="Search skills" value={search} onChange={event => setSearch(event.target.value)} />
      <Button type="button" variant="ghost" size="icon" aria-label="Refresh skills" title="Refresh skills" onClick={reload}><RefreshCw className="size-4" /></Button>
    </div>
    {error ? <p role="alert" className="text-sm text-destructive">Couldn’t load skills.</p> : !skills ? <p role="status" className="text-sm">Loading skills…</p> : !visible?.length && <p className="text-sm text-muted-foreground">{query ? "No skills match this search." : "Create a natural-language skill or enable Geo on a published guide."}</p>}
    {visible?.map(skill => {
      const checked = selected.includes(skill.id);
      return <div className="flex items-start gap-3 rounded-md px-2 py-2 hover:bg-muted/40" key={skill.id}>
        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 text-sm"><Switch aria-label={`Use ${skill.metadata.name} with Geo`} className="mt-0.5" checked={checked} disabled={!checked && (!skill.enabled || selected.length >= 500)} onCheckedChange={value => onChange(value ? [...selected, skill.id] : selected.filter(id => id !== skill.id))} />
          <span className="min-w-0"><span className="font-medium">{skill.metadata.name}</span> <span className="ml-1 text-xs text-muted-foreground">{skillStatus[skill.status]}</span><span className="mt-1 block text-xs text-muted-foreground">{skill.metadata.description}</span></span>
        </label>
        {skill.guideId ? <Button asChild type="button" variant="ghost" size="icon"><Link aria-label={`Edit guide for ${skill.metadata.name}`} title="Edit guide" to={`/experiences/${encodeURIComponent(skill.guideId)}/edit`}><Pencil className="size-4" /></Link></Button> : <Button type="button" variant="ghost" size="icon" aria-label={`Edit skill ${skill.metadata.name}`} title="Edit skill" onClick={() => setEditing(skill)}><Pencil className="size-4" /></Button>}
      </div>;
    })}
    {skills && selected.filter(id => !skills.some(skill => skill.id === id)).map(id =>
      <Button key={id} className="w-fit" type="button" variant="outline" size="sm" onClick={() => onChange(selected.filter(value => value !== id))}>Remove unavailable skill</Button>)}
  </section>;
}

const explanations: Record<string, string> = {
  guide_unavailable: "Guide is unavailable", disabled: "Skill is disabled", pending: "Indexing pending", failed: "Indexing failed",
  audience: "Verified audience requirement", precondition: "Workflow requirement cannot be verified", origin: "Site origin restricted",
  schedule: "Outside the active schedule", low_relevance: "Low relevance", widget_ineligible: "Geo Agent is unavailable to the simulated visitor",
  verified_identity_required: "Verified visitor identity required", audience_restricted: "Outside the guide audience",
  origin_restricted: "Restricted site origin", outside_schedule: "Outside the guide schedule",
  unverified_preconditions: "Workflow requirements cannot be verified", widget_targeting: "Outside the widget targeting rules",
  index_pending: "Indexing pending", index_failed: "Indexing failed",
  invalid_guide: "Guide configuration unavailable", skill_unavailable: "Skill is unavailable",
};
const decisions = { answer_only: "Answer only", clarify: "Clarification needed", insufficient_evidence: "Insufficient evidence" };

const guidanceOutcomes: Record<GeoActionOutcome, string> = {
  interactive: "Interactive guidance offered", text_only: "Text reply", clarification: "Clarification needed",
  continuation: "Existing guidance", guidance_unavailable: "Guidance unavailable", fallback: "Fallback reply",
};

const reasoningFlags: Record<GeoReasoningFlag, string> = {
  no_documents: "No relevant documentation",
  no_eligible_skills: "No eligible skills",
  low_relevance: "No strong skill match",
  ambiguous_intent: "Multiple workflows match",
  invalid_provider_output: "Invalid provider response format",
  invalid_attribution: "Invalid evidence reference",
  invalid_action_proposal: "Ineligible action discarded",
  guidance_decision_mismatch: "Guidance decision failed validation",
  corrected_decision: "Correction requested",
  budget_exhausted: "Reasoning limit reached",
  unsupported_claim: "Unsupported claim discarded",
  provider_failure: "Answer provider unavailable",
  embedding_failure: "Vector search unavailable",
  missing_context: "Conversation context missing or expired",
  grounded: "Answer supported by evidence",
  reasoning_timeout: "Reasoning deadline reached",
};

export function SkillPreviewDiagnostics({ result }: { result: GeoAgentPreviewResult }) {
  const [open, setOpen] = useState(false);
  const { decision } = result;
  const recommendation = decision?.decision === "recommend_skill" ? decision : null;
  const recommendedName = result.candidates?.find(candidate => candidate.id === recommendation?.skillId)?.name;
  return <details className="mt-3 border-t pt-2" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-medium">Retrieval diagnostics</summary>
    {open && <div className="mt-2 grid gap-2 text-xs">
      {result.permitted === false && <p role="status">The simulated visitor is ineligible for this Geo Agent.</p>}
      <p>{recommendation ? `Recommend ${recommendedName ?? "the selected skill"}` : decision ? decisions[decision.decision as keyof typeof decisions] : "Answer only"}</p>
      {recommendation && <p>{recommendation.reason}</p>}
      {result.actionDecision && <section className="grid gap-1" aria-label="Action decision">
        <h3 className="font-medium">Action decision</h3>
        <p>{result.actionDecision.outcome ? guidanceOutcomes[result.actionDecision.outcome] : result.actionDecision.intent.replaceAll("_", " ")}</p>
        <p>{result.actionDecision.capability?.replaceAll("_", " ") ?? "No new action"}</p>
        {result.actionDecision.candidate && <p>Candidate {result.actionDecision.candidate}</p>}
        {result.actionDecision.evidenceRef && <p>Supporting evidence {result.actionDecision.evidenceRef}</p>}
        {result.actionDecision.reason && <p>{result.actionDecision.reason.replaceAll("_", " ")}</p>}
      </section>}
      <p>Retrieval {result.retrievalMs ?? 0} ms</p>
      {result.adaptiveTask && <p>{result.adaptiveTask.source === "document" ? "Adaptive guidance from approved documentation" : "Adaptive guidance from a verified route"}</p>}
      {result.adaptiveTask?.instruction && <p>{result.adaptiveTask.instruction}</p>}
      {result.reasoning && <>
        {result.reasoning.path && <p>Reasoning path {result.reasoning.path} · Retrieval rounds {result.reasoning.retrievalRounds ?? 0}</p>}
        {result.reasoning.firstDeltaMs !== null && <p>First grounded response {result.reasoning.firstDeltaMs} ms</p>}
        {result.reasoning.firstActionMs != null && <p>First validated action {result.reasoning.firstActionMs} ms</p>}
        {result.reasoning.fallbackReason && <p>Fallback {result.reasoning.fallbackReason.replaceAll("_", " ")}</p>}
        <ul className="grid gap-1" aria-label="Reasoning results">
          {result.reasoning.flags.map(flag => <li key={flag}>{reasoningFlags[flag] ?? flag.replaceAll("_", " ")}</li>)}
        </ul>
        <p>Answer calls {result.reasoning.providerCalls} · Embedding calls {result.reasoning.embeddingCalls} · {result.reasoning.totalMs} ms total</p>
        {!!result.reasoning.interfaceFacts && <p>Approved interface facts {result.reasoning.interfaceFacts}</p>}
        <p>Input {result.reasoning.inputTokens} · Output {result.reasoning.outputTokens} · Embedding {result.reasoning.embeddingTokens} tokens</p>
      </>}
      {result.guidance?.available ? <div className="grid gap-1">
        <Button type="button" size="sm" variant="outline" className="w-fit" disabled>{result.guidance.label}</Button>
        <p>{result.guidance.entry.mode === "navigate" ? `Approved entry page ${result.guidance.entry.path}` : "Starts on the current page."}</p>
      </div> : result.guidance && <p>{result.guidance.reason === "guidance_disabled" ? "Interactive guidance is disabled."
        : result.guidance.reason === "guidance_entry_unavailable" ? "The guide has no approved entry from this page."
        : "No eligible guide action."}</p>}
      {result.highlight && <p>{result.highlight.available
        ? `Highlight target ${result.highlight.label} · Requires visitor screen access` : result.highlight.reason}</p>}
      {result.navigation && (result.navigation.kind === "planned" ? <div className="grid gap-1">
        <h3 className="font-medium">Route to {result.navigation.destination}</h3>
        <ol className="grid gap-1">
          {result.navigation.steps.map((step, index) => <li key={index}>{step.from} · {step.control} · {step.to}</li>)}
        </ol>
      </div> : <p>{result.navigation.message}</p>)}
      <h3 className="font-medium">Skill candidates</h3>
      {result.candidates?.length ? <ol className="grid gap-1">
        {result.candidates.map(candidate => <li key={candidate.id}><strong>{candidate.name}</strong> · {candidate.score.toFixed(3)} · {candidate.eligible ? "Eligible" : "Excluded"}{candidate.reason ? ` · ${explanations[candidate.reason] ?? candidate.reason.replaceAll("_", " ")}` : ""}</li>)}
      </ol> : <p>No skill candidates.</p>}
      <h3 className="font-medium">Retrieved documentation</h3>
      {result.documentation?.length ? <ul className="grid gap-2">{result.documentation.map((reference, index) => <li className="break-words" key={index}><strong>{reference.title}</strong><p>{reference.excerpt}</p></li>)}</ul> : <p>No matching documentation.</p>}
    </div>}
  </details>;
}
