import { createEditorSession, createExperience, deleteExperience } from "@/api/experiences";
import { openLiveEditorPopup, trackLiveEditorPopup } from "./liveEditorPopup";
import { interfaceKnowledgeApi, type InterfaceElement, type InterfacePage } from "@/api/interfaceKnowledge";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, MoreHorizontal, MousePointer2, Plus, Route, Sparkles, Trash2, Video } from "lucide-react";
import { Button, Checkbox, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Input, Label, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from "@movcues/ui";
import { agentSkills, type AgentSkill, type WorkflowScope, type WorkflowSkill, type SkillProposal } from "@/api/agentSkills";

const emptyWorkflow: WorkflowSkill = {
  metadata: { name: "", description: "", intentExamples: [], keywords: [], preconditions: [] },
  instructions: "", pages: [], mode: "guide", scope: [], requiredInputs: [], expectedOutcome: "",
  completionEvents: [], handoffConditions: [],
};
const lines = (value: string) => value.split("\n").map(line => line.trim()).filter(Boolean);
const fieldClass = "grid gap-1.5 text-sm";
const wizardSteps = ["Goal", "Mode", "Source", "Review"] as const;
type WizardStep = typeof wizardSteps[number];

type ComposerState = {
  record?: AgentSkill; draft: WorkflowSkill; step: WizardStep; reviewReady: boolean; manualReview: boolean;
  objective: string; outcome: string; source: "knowledge" | "recording"; question: string; answer: string;
  clarificationHistory: { question: string; answer: string }[]; captureId?: string; recordingSetup: boolean;
  launchPage: string; manualLaunchUrl: string; proposals: SkillProposal[];
};
export const composerStorageKey = (administrator: string, org: string, site: string, article?: string) =>
  `movcues:skill-composer:v1:${administrator}:${org}:${site}:${article ?? "all"}`;
export function loadComposer(key?: string): ComposerState | undefined {
  if (!key) return;
  try {
    const state = JSON.parse(sessionStorage.getItem(key) ?? "null") as ComposerState | null;
    if (state && wizardSteps.includes(state.step) && state.draft?.metadata && Array.isArray(state.proposals)) return state;
  } catch { /* Browser storage may be unavailable. */ }
}
function storeComposer(key: string | undefined, state?: ComposerState) {
  if (!key) return;
  try {
    if (state) sessionStorage.setItem(key, JSON.stringify(state));
    else sessionStorage.removeItem(key);
  } catch { /* The server still validates every saved permission and revision. */ }
}


function WizardProgress({ step }: { step: WizardStep }) {
  const position = wizardSteps.indexOf(step);
  return <ol aria-label="Skill creation progress" className="grid grid-cols-4 gap-1.5 sm:gap-3">
    {wizardSteps.map((item, index) => <li key={item} aria-current={item === step ? "step" : undefined}
      className={`flex flex-col items-center gap-1.5 rounded-md border px-1 py-2 text-xs sm:flex-row sm:px-3 sm:text-sm ${item === step ? "border-primary/40 bg-primary/10 font-medium text-foreground" : "border-transparent text-muted-foreground"}`}>
      <span aria-hidden="true" className={`grid size-6 shrink-0 place-items-center rounded-full text-xs ${index <= position ? "bg-primary text-primary-foreground" : "bg-muted"}`}>
        {index < position ? <Check className="size-3.5" /> : index + 1}
      </span>
      {item}
    </li>)}
  </ol>;
}

const choiceClass = "flex min-w-0 cursor-pointer gap-3 rounded-lg border p-3 text-sm hover:bg-muted/50 has-[:checked]:border-primary/50 has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring";


function LineList({ label, values, onChange }: { label: string; values: string[]; onChange(values: string[]): void }) {
  const [text, setText] = useState(values.join("\n"));
  return <Label className={fieldClass}>{label}<Textarea value={text} rows={2} onChange={event => {
    setText(event.target.value);
    onChange(lines(event.target.value));
  }} /></Label>;
}

function TargetPicker({ orgId, siteId, pages, entry, onChange }: {
  orgId: string; siteId: string; pages: InterfacePage[]; entry: WorkflowScope; onChange(patch: Partial<WorkflowScope>): void;
}) {
  const [controls, setControls] = useState<InterfaceElement[]>([]);
  const [search, setSearch] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const pageId = pages.find(page => page.route === entry.page)?.id;
  useEffect(() => {
    setControls([]);
    setUnavailable(false);
    if (!pageId) return;
    const controller = new AbortController();
    void interfaceKnowledgeApi(orgId, siteId).load(pageId, controller.signal).then(page => {
      if (!controller.signal.aborted) setControls(page.active?.elements.filter(target => target.readable && target.selectors.length) ?? []);
    }).catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
    return () => controller.abort();
  }, [orgId, siteId, pageId]);
  const visible = controls.filter(control => control.id === entry.targetId ||
    [control.label, control.role].some(text => text.toLowerCase().includes(search.trim().toLowerCase())));
  return <>
    <Label className={fieldClass}>Approved page<select className="rounded-md border bg-background p-2" value={entry.page}
      onChange={event => { setSearch(""); onChange({ page: event.target.value, targetId: "", reviewed: undefined, interfaceRevision: undefined }); }}>
      <option value="">Choose a page</option>
      {pages.map(page => <option value={page.route} key={page.id}>{page.name} ({page.route})</option>)}
    </select></Label>
    <Label className={fieldClass}>Search approved targets<Input value={search} onChange={event => setSearch(event.target.value)} disabled={!pageId} /></Label>
    <Label className={fieldClass}>Approved interface target<select className="rounded-md border bg-background p-2" value={entry.targetId}
      disabled={!pageId || unavailable} onChange={event => onChange({ targetId: event.target.value, reviewed: undefined, interfaceRevision: undefined })}>
      <option value="">Choose a target</option>
      {visible.map(control => <option value={control.id} key={control.id}>{control.label} ({control.role})</option>)}
    </select></Label>
    {unavailable && <p role="alert" className="text-sm">Couldn’t load approved targets for this page.</p>}
  </>;
}

export function GeoWorkflowSkillEditor({ orgId, siteId, executionEnabled, recordingEnabled, documentId, storageKey, skill, startFresh, inDialog, onClose, onChanged, onSelect }: {
  orgId: string; siteId: string; executionEnabled: boolean; recordingEnabled?: boolean; documentId?: string; storageKey?: string; skill?: AgentSkill; startFresh?: boolean; inDialog?: boolean; onClose(): void; onChanged(): void; onSelect(id: string): void;
}) {
  const [restored] = useState(() => skill || startFresh ? undefined : loadComposer(storageKey));
  const [record, setRecord] = useState(restored?.record ?? skill);
  const initial = record?.draft ?? emptyWorkflow;
  const [draft, setDraft] = useState(restored?.draft ?? initial);
  const [step, setStep] = useState<WizardStep>(restored?.step ?? (skill ? "Review" : "Goal"));
  const [reviewReady, setReviewReady] = useState(restored?.reviewReady ?? false);
  const [manualReview, setManualReview] = useState(restored?.manualReview ?? false);
  const wizardHeading = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current !== step) wizardHeading.current?.focus();
    lastStep.current = step;
  }, [step]);
  const [objective, setObjective] = useState(restored?.objective ?? "");
  const [outcome, setOutcome] = useState(restored?.outcome ?? "");
  const [source, setSource] = useState<"knowledge" | "recording">(restored?.source ?? (initial.evidence?.recording ? "recording" : "knowledge"));
  const [answer, setAnswer] = useState(restored?.answer ?? "");
  const [question, setQuestion] = useState(restored?.question ?? "");
  const [captureId, setCaptureId] = useState<string | undefined>(restored?.captureId ?? initial.evidence?.recording?.id);
  const [clarificationHistory, setClarificationHistory] = useState(restored?.clarificationHistory ?? []);
  const [recordingSetup, setRecordingSetup] = useState(restored?.recordingSetup ?? false);
  const [launchPage, setLaunchPage] = useState(restored?.launchPage ?? "");
  const [manualLaunchUrl, setManualLaunchUrl] = useState(restored?.manualLaunchUrl ?? "");
  const [proposals, setProposals] = useState<SkillProposal[]>(restored?.proposals ?? initial.evidence?.proposals ?? []);
  const [status, setStatus] = useState("");
  const [pages, setPages] = useState<InterfacePage[]>([]);
  const [pagesUnavailable, setPagesUnavailable] = useState(false);
  useEffect(() => {
    if (!recordingSetup && (draft.mode !== "execute" || step !== "Review")) return;
    setPagesUnavailable(false);
    const controller = new AbortController();
    void interfaceKnowledgeApi(orgId, siteId).list(controller.signal).then(rows => {
      if (!controller.signal.aborted) setPages(rows.filter(page => page.status === "ready" && page.liveEnabled && !page.route.includes(":")));
    }).catch(() => { if (!controller.signal.aborted) setPagesUnavailable(true); });
    return () => controller.abort();
  }, [orgId, siteId, draft.mode, recordingSetup, step]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recoveryId, setRecoveryId] = useState("");
  const [recoveryQuestion, setRecoveryQuestion] = useState("");
  const [recoveryAnswer, setRecoveryAnswer] = useState("");
  useEffect(() => {
    if (!restored?.record) return;
    const controller = new AbortController();
    void agentSkills(orgId, siteId).list(controller.signal).then(result => {
      if (controller.signal.aborted) return;
      const current = result.skills.find(item => item.id === restored.record!.id);
      if (current?.draftRevision === restored.record!.draftRevision) setRecord(current);
      else setError("The saved Skill changed elsewhere. Reopen it from the Skill list to review the current revision.");
    }).catch(() => { /* The next save still uses the stored revision. */ });
    return () => controller.abort();
  }, [orgId, siteId, restored]);
  const snapshot: ComposerState = { record, draft, step, reviewReady, manualReview, objective, outcome, source, question, answer,
    clarificationHistory, captureId, recordingSetup, launchPage, manualLaunchUrl, proposals };
  useEffect(() => { storeComposer(storageKey, snapshot); }, [storageKey, record, draft, step, reviewReady, manualReview, objective, outcome,
    source, question, answer, clarificationHistory, captureId, recordingSetup, launchPage, manualLaunchUrl, proposals]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const policyReady = (entry: WorkflowScope) => {
    switch (entry.valuePolicy) {
      case "visitor_text": case "visitor_number": return entry.operation === "type" && !entry.allowedValues.length;
      case "visitor_checkbox": return entry.operation === "select" && !entry.allowedValues.length;
      case "visitor_choice": return entry.operation === "select" && entry.allowedValues.length > 0 && new Set(entry.allowedValues).size === entry.allowedValues.length;
      case "checkbox_state": return !entry.inputName && entry.operation === "select" && entry.allowedValues.length === 1 && ["true", "false"].includes(entry.allowedValues[0]);
      default: return !entry.inputName && (["type", "select"].includes(entry.operation) ? entry.allowedValues.length === 1 : !entry.allowedValues.length);
    }
  };
  const unboundInputs = draft.requiredInputs.filter(name => !draft.scope.some(entry => entry.valuePolicy?.startsWith("visitor_") &&
    policyReady(entry) && entry.inputName?.trim().toLowerCase() === name.trim().toLowerCase()));
  const executeInvalid = draft.mode === "execute" && (!executionEnabled || !draft.scope.length ||
    !!unboundInputs.length || !!draft.metadata.preconditions.length || draft.scope.some(entry => {
      const revision = pages.find(page => page.route === entry.page)?.revision;
      return !entry.reviewed || !revision || entry.interfaceRevision !== revision ||
        !policyReady(entry);
    }));
  const change = <K extends keyof WorkflowSkill>(key: K, value: WorkflowSkill[K]) =>
    setDraft(current => ({ ...current, [key]: value }));
  const metadata = <K extends keyof WorkflowSkill["metadata"]>(key: K, value: WorkflowSkill["metadata"][K]) =>
    setDraft(current => ({ ...current, metadata: { ...current.metadata, [key]: value } }));
  const updateScope = (index: number, patch: Partial<WorkflowScope>) =>
    change("scope", draft.scope.map((entry, position) => position === index ? { ...entry, ...(patch.targetId !== undefined && patch.targetId !== entry.targetId || patch.page !== undefined && patch.page !== entry.page ? { reviewed: undefined, valuePolicy: undefined, inputName: undefined, allowedValues: [] } : {}), ...patch } : entry));

  function goTo(next: WizardStep) {
    setError("");
    setStatus("");
    setStep(next);
  }

  function resetGeneration() {
    setReviewReady(false);
    setQuestion("");
    setAnswer("");
    setClarificationHistory([]);
  }

  function enterManually() {
    setManualReview(true);
    setReviewReady(true);
    setDraft(current => ({ ...current, instructions: current.instructions || objective.trim(),
      expectedOutcome: current.expectedOutcome || outcome.trim() }));
    goTo("Review");
  }

  async function startRecording() {
    const buildUrl = pages.find(item => item.id === launchPage)?.launchUrl ?? manualLaunchUrl.trim();
    if (busy) return;
    if (!captureId && !/^https?:\/\//i.test(buildUrl)) {
      setError("Enter a full page URL for the connected website.");
      return;
    }
    const popup = openLiveEditorPopup();
    if (!popup) { setError("Allow popups to open the Guided Capture recorder."); return; }
    setBusy(true);
    setError("");
    try {
      const capture = captureId ?? (await createExperience(orgId, siteId, {
        kind: "guide", builderMode: "onsite", guideCreation: "skill_demonstration",
        name: `Skill recording ${crypto.randomUUID()}`, buildUrl, template: "blank", useBuildPageAsTarget: false,
      })).id;
      storeComposer(storageKey, { ...snapshot, captureId: capture, recordingSetup: false });
      setCaptureId(capture);
      const session = await createEditorSession(orgId, siteId, capture);
      popup.location.replace(session.launchUrl);
      trackLiveEditorPopup(capture, popup);
      popup.focus();
      setRecordingSetup(false);
      if (!captureId) resetGeneration();
    } catch (failure) {
      popup.close();
      setError(failure instanceof Error ? failure.message : "Couldn’t start recording.");
    } finally { setBusy(false); }
  }

  async function discardRecording(restart: boolean) {
    if (busy || !captureId || !window.confirm("Discard this recording and its captured controls?")) return;
    setBusy(true);
    setError("");
    try {
      await deleteExperience(orgId, siteId, captureId);
      setCaptureId(undefined);
      setRecordingSetup(restart);
      resetGeneration();
      setProposals([]);
      change("evidence", undefined);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not discard the recording."); }
    finally { setBusy(false); }
  }

  async function generate(useRecording: boolean) {
    if (!objective.trim() || busy || useRecording && !captureId || question && !answer.trim()) return;
    setBusy(true);
    setError("");
    setStatus("Preparing your Skill…");
    const api = agentSkills(orgId, siteId);
    try {
      let evidence: { captureId?: string; captureRevision?: number } = {};
      if (useRecording && captureId) {
        const recording = await api.recording(captureId);
        if (!recording.finished) { setError("Finish the demonstration in Guided Capture before generating."); return; }
        if (!recording.targets) { setError("Select at least one control in Guided Capture before generating."); return; }
        evidence = { captureId, captureRevision: recording.revision };
      }
      const goal = outcome.trim() ? `${objective.trim()}\nExpected outcome: ${outcome.trim()}` : objective.trim();
      const clarifications = question && answer.trim() ? [...clarificationHistory, { question, answer: answer.trim() }] : clarificationHistory;
      const response = clarifications.map(item => `${item.question} ${item.answer}`).join("\n").slice(-1500);
      const result = await api.generate({ objective: goal, mode: draft.mode, ...evidence,
        ...(documentId && { documentId }), ...(response && { answer: response }) });
      setClarificationHistory(clarifications);
      if (result.question) { setQuestion(result.question); setAnswer(""); return; }
      if (!result.draft) throw new Error("Geo could not generate a Skill draft.");
      setDraft(result.draft);
      setProposals(result.proposals ?? []);
      setQuestion("");
      setManualReview(false);
      setReviewReady(true);
      setStep("Review");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t generate the Skill.");
    } finally { setBusy(false); setStatus(""); }
  }

  // A legacy draft without evidence cannot identify its original recording. Require
  // the administrator to choose the exact checkpoint; the existing API verifies
  // its owner, site, purpose and revision before composition or saving.
  async function recoverRecording() {
    const id = recoveryId.trim();
    if (busy || !record || !id || draft.evidence?.recording || recoveryQuestion && !recoveryAnswer.trim()) return;
    setBusy(true);
    setError("");
    setStatus("Recovering recording…");
    try {
      const api = agentSkills(orgId, siteId);
      const recording = await api.recording(id);
      if (!recording.finished || !recording.targets) throw new Error("Choose a finished Skill recording with captured controls.");
      const goal = [draft.instructions, draft.expectedOutcome && "Expected outcome: " + draft.expectedOutcome].filter(Boolean).join("\n").slice(0, 1500);
      const result = await api.generate({ objective: goal, mode: draft.mode, captureId: id, captureRevision: recording.revision,
        ...(recoveryQuestion && { answer: (recoveryQuestion + " " + recoveryAnswer.trim()).slice(0, 1500) }) });
      if (result.question) { setRecoveryQuestion(result.question); setRecoveryAnswer(""); setStatus(""); return; }
      const evidence = result.draft?.evidence?.recording;
      if (!result.draft || evidence?.id !== id || evidence.revision !== recording.revision || evidence.targets !== recording.targets)
        throw new Error("Geo could not recover verified recording evidence.");
      // Replace the unsaved review draft only. The published revision and saved
      // draft stay unchanged until the administrator explicitly saves/publishes.
      setDraft(result.draft);
      setProposals(result.proposals ?? result.draft.evidence?.proposals ?? []);
      setCaptureId(id);
      setSource("recording");
      setRecoveryQuestion("");
      setRecoveryAnswer("");
      setStatus("Recording recovered. Review the regenerated draft before saving.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not recover the recording.");
      setStatus("");
    } finally { setBusy(false); }
  }

  async function submit(action: "save" | "publish" | "disable" | "delete") {
    if (busy) return;
    if (action === "save" && (!draft.metadata.name.trim() || !draft.metadata.description.trim()
      || !draft.instructions.trim() || !draft.expectedOutcome.trim() || !draft.metadata.intentExamples.length)) {
      setError("Enter a name, description, example request, instructions and expected outcome.");
      return;
    }
    if (action === "delete" && !window.confirm("Delete this skill and remove it from Geo?")) return;
    setError("");
    setBusy(true);
    const api = agentSkills(orgId, siteId);
    try {
      const result = record?.draftRevision ? await api.updateWorkflow(record.id, record.draftRevision, action, action === "save" ? draft : undefined)
        : await api.createWorkflow(draft);
      if (action === "delete") { storeComposer(storageKey); onChanged(); onClose(); return; }
      const saved = (await api.list()).skills.find(item => item.id === result.id);
      if (!saved) throw new Error("The Skill changed. Refresh the Skill list to reopen it.");
      storeComposer(storageKey, { ...snapshot, record: saved, draft: saved.draft ?? draft });
      setRecord(saved);
      if (saved.draft) setDraft(saved.draft);
      setStatus(action === "publish" ? "Skill published." : action === "disable" ? "Published Skill disabled." : "Draft saved.");
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t update the skill.");
    } finally {
      setBusy(false);
    }
  }

  function closeComposer() {
    if (record?.enabled && !dirty) storeComposer(storageKey);
    onClose();
  }

  return <section className={inDialog ? "grid gap-3 p-5" : "grid gap-3 rounded-xl border bg-background p-4 sm:p-5"}>
    {!skill && <WizardProgress step={step} />}
    <h3 ref={wizardHeading} tabIndex={-1} className="text-base font-semibold outline-none">
      {step === "Goal" ? "Describe your Skill" : step === "Mode" ? "Choose how Geo helps" : step === "Source" ? "Give Geo context" : record ? "Edit natural-language skill" : "Review Skill"}
    </h3>

    {step !== "Review" ? <fieldset className="grid gap-4" disabled={busy}>
      {step === "Goal" && <>
        <Label className={fieldClass}>What should Geo help users accomplish?
          <Textarea rows={3} maxLength={1200} value={objective} placeholder="Help visitors find and download their most recent invoice."
            onChange={event => { setObjective(event.target.value); resetGeneration(); }} />
        </Label>
        <Label className={fieldClass}>What should happen at the end? <span className="text-xs text-muted-foreground">Optional</span>
          <Input maxLength={250} value={outcome} placeholder="The visitor has a copy of their latest invoice."
            onChange={event => { setOutcome(event.target.value); resetGeneration(); }} />
        </Label>
      </>}

      {step === "Mode" && <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend className="mb-2 text-sm text-muted-foreground">Choose what Geo is allowed to do.</legend>
        {([
          ["guide", "Guide the visitor", "Geo shows the visitor where to go and what to do. The visitor takes each action.", Route],
          ["execute", "Perform approved steps", executionEnabled ? "Geo can perform eligible steps after you approve each one." : "You can draft this Skill now. Execution is unavailable for this site.", MousePointer2],
        ] as const).map(([mode, title, description, Icon]) => <label className={choiceClass} key={mode}>
          <input type="radio" name="compose-mode" className="mt-0.5 shrink-0 accent-primary" checked={draft.mode === mode}
            onChange={() => { change("mode", mode); resetGeneration(); }} />
          <span className="grid gap-1"><strong className="flex items-center gap-2 font-medium"><Icon className="size-4" aria-hidden />{title}</strong>
            <span className="text-muted-foreground">{description}</span></span>
        </label>)}
      </fieldset>}

      {step === "Source" && <>
        <fieldset className="grid gap-2 sm:grid-cols-2">
          <legend className="mb-2 text-sm text-muted-foreground">Choose how Geo should learn this workflow.</legend>
          <label className={choiceClass}>
            <input type="radio" name="compose-source" className="mt-0.5 shrink-0 accent-primary" checked={source === "knowledge"}
              onChange={() => { setSource("knowledge"); resetGeneration(); }} />
            <span className="grid gap-1"><strong className="flex items-center gap-2 font-medium"><BookOpen className="size-4" aria-hidden />Use existing knowledge</strong>
              <span className="text-muted-foreground">{documentId ? "Use the selected knowledge article and approved controls." : "Use published knowledge and approved interface controls."}</span></span>
          </label>
          {recordingEnabled && <label className={choiceClass}>
            <input type="radio" name="compose-source" className="mt-0.5 shrink-0 accent-primary" checked={source === "recording"}
              onChange={() => { setSource("recording"); resetGeneration(); }} />
            <span className="grid gap-1"><strong className="flex items-center gap-2 font-medium"><Video className="size-4" aria-hidden />Demonstrate the workflow</strong>
              <span className="text-muted-foreground">Show Geo the controls on your website using Guided Capture.</span></span>
          </label>}
        </fieldset>
        {source === "recording" && <div className="grid gap-2 rounded-lg border p-3">
          {!recordingSetup ? <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={() => captureId ? void startRecording() : setRecordingSetup(true)}>{captureId ? "Resume recording" : "Start recording"}</Button>
            {captureId && <>
              <Button type="button" variant="outline" onClick={() => void discardRecording(true)}>Restart recording</Button>
              <Button type="button" variant="ghost" onClick={() => void discardRecording(false)}>Discard recording</Button>
              <p className="text-sm text-muted-foreground">Finish recording in Guided Capture, then generate your draft here.</p>
            </>}
          </div> : <>
            <Label className={fieldClass}>Recording start page<select className="rounded-md border bg-background p-2" value={launchPage}
              onChange={event => setLaunchPage(event.target.value)}>
              <option value="">Enter a page URL</option>
              {pages.map(page => <option key={page.id} value={page.id}>{page.name}</option>)}
            </select></Label>
            {!launchPage && <Label className={fieldClass}>Page URL<Input value={manualLaunchUrl} type="url" maxLength={500}
              onChange={event => setManualLaunchUrl(event.target.value)} /></Label>}
            <Button type="button" className="w-fit" disabled={!launchPage && !manualLaunchUrl.trim()} onClick={() => void startRecording()}>Open Guided Capture</Button>
            {unboundInputs.length > 0 && <p className="text-xs text-muted-foreground">Unbound visitor inputs: {unboundInputs.join(", ")}</p>}
      {pagesUnavailable && <p className="text-sm text-muted-foreground">Couldn’t load approved pages. You can enter a page URL above.</p>}
          </>}
        </div>}
        {question && <Label className={`${fieldClass} rounded-lg border bg-muted/40 p-3`}>{question}
          <Input maxLength={500} value={answer} onChange={event => setAnswer(event.target.value)} />
        </Label>}
      </>}
      {status && <p role="status" className="text-sm">{status}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        {step !== "Goal" && <Button type="button" variant="outline" onClick={() => goTo(step === "Mode" ? "Goal" : "Mode")}><ArrowLeft className="size-4" aria-hidden />Back</Button>}
        {step === "Goal" && <Button type="button" disabled={!objective.trim()} onClick={() => goTo("Mode")}>Next<ArrowRight className="size-4" aria-hidden /></Button>}
        {step === "Mode" && <Button type="button" onClick={() => goTo("Source")}>Next<ArrowRight className="size-4" aria-hidden /></Button>}
        {step === "Source" && (reviewReady ?
          <Button type="button" onClick={() => goTo("Review")}>Return to review<ArrowRight className="size-4" aria-hidden /></Button> :
          <Button type="button" disabled={source === "recording" && !captureId || !!question && !answer.trim()} onClick={() => void generate(source === "recording")}>
            <Sparkles className="size-4" aria-hidden />{busy && status ? "Generating draft…" : question ? "Continue with answer" : source === "recording" ? "Generate from recording" : "Generate from existing knowledge"}
          </Button>)}
        {step === "Goal" && <Button type="button" variant="ghost" onClick={enterManually}>Enter details manually</Button>}
        <Button type="button" variant="ghost" className="ml-auto" onClick={closeComposer}>Close composer</Button>
      </div>
    </fieldset> : <fieldset aria-label={record ? "Edit natural-language skill" : "Review Skill"} className="grid gap-3" disabled={busy}>
    <Tabs defaultValue="details">
    <TabsList className="grid h-auto w-full grid-cols-2 gap-1 sm:grid-cols-4" aria-label="Skill editor sections">
      <TabsTrigger value="details">Details</TabsTrigger><TabsTrigger value="workflow">Workflow</TabsTrigger><TabsTrigger value="requests">Requests</TabsTrigger><TabsTrigger value="settings">Settings</TabsTrigger>
    </TabsList>
    <TabsContent value="details" forceMount className="data-[state=inactive]:hidden">
    <section className="grid gap-3 py-3" aria-labelledby="skill-details-heading">
    <div><h4 id="skill-details-heading" className="text-sm font-semibold">Skill details</h4><p className="mt-1 text-xs text-muted-foreground">Give this skill a clear name and description.</p></div>
    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(8rem,auto)]">
      <Label className={fieldClass}>Name<Input value={draft.metadata.name} maxLength={100} onChange={event => metadata("name", event.target.value)} /></Label>
      <Label className={fieldClass}>Mode<select className="rounded-md border bg-background p-2" value={draft.mode}
        onChange={event => change("mode", event.target.value === "execute" ? "execute" : "guide")}>
        <option value="guide">Guide</option><option value="execute">{executionEnabled ? "Execute" : "Execute (draft only)"}</option>
      </select></Label>
    </div>
      <Label className={fieldClass}>Description<Textarea value={draft.metadata.description} maxLength={500} rows={2} onChange={event => metadata("description", event.target.value)} /></Label>
    </section>
    </TabsContent>
    <TabsContent value="workflow" forceMount className="grid gap-3 data-[state=inactive]:hidden">
    <section className="grid gap-3 py-3" aria-labelledby="skill-workflow-heading">
      <div><h4 id="skill-workflow-heading" className="text-sm font-semibold">Workflow</h4><p className="mt-1 text-xs text-muted-foreground">Describe what Geo should do and the result you expect.</p></div>
      <Label className={fieldClass}>Instructions<Textarea value={draft.instructions} maxLength={2400} rows={3} onChange={event => change("instructions", event.target.value)} /></Label>
      <Label className={fieldClass}>Expected outcome<Textarea value={draft.expectedOutcome} maxLength={300} rows={2} onChange={event => change("expectedOutcome", event.target.value)} /></Label>
    </section>
    {draft.evidence?.recording && <p className="text-sm text-muted-foreground">Recording saved · {draft.evidence.recording.targets} captured controls</p>}
    {record && recordingEnabled && !draft.evidence?.recording && <details className="grid gap-2 rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Recover an existing recording</summary>
      <p className="mt-2 text-xs text-muted-foreground">If this draft lost its recording reference, enter the original Skill recording ID. Geo will regenerate the review draft; your saved and published versions stay unchanged until you save or publish.</p>
      <Label className={fieldClass}>Original recording ID<Input maxLength={100} value={recoveryId} onChange={event => {
        setRecoveryId(event.target.value); setRecoveryQuestion(""); setRecoveryAnswer("");
      }} /></Label>
      {recoveryQuestion && <Label className={fieldClass}>{recoveryQuestion}<Input maxLength={500} value={recoveryAnswer} onChange={event => setRecoveryAnswer(event.target.value)} /></Label>}
      <Button type="button" size="sm" variant="outline" className="mt-2 w-fit" disabled={!recoveryId.trim() || !!recoveryQuestion && !recoveryAnswer.trim()} onClick={() => void recoverRecording()}>
        {recoveryQuestion ? "Continue recovery" : "Regenerate from recording"}
      </Button>
    </details>}
    {proposals.length > 0 && <ul className="grid gap-2 rounded-md border p-3">
      {proposals.map((item, index) => <li key={index} className="text-sm">
        {item.operation && <span className="capitalize">{item.operation} </span>}{item.label} <span className="text-xs text-muted-foreground">· {item.page}</span>
        {item.status && <span className="ml-2 text-xs text-muted-foreground">{item.status === "unavailable" ? "Unavailable" : item.status === "semantic_review_required" ? "Semantic review required" : "Proposed"}</span>}
        {item.issue && <p className="text-xs text-muted-foreground">{item.issue}</p>}
        {draft.mode === "execute" && item.status !== "unavailable" && item.targetId && pages.some(page => page.route === item.page) && item.operation && ["click", "type", "select", "navigate"].includes(item.operation) &&
          !draft.scope.some(entry => entry.targetId === item.targetId && entry.page === item.page) &&
          <Button type="button" size="sm" variant="ghost" disabled={draft.scope.length >= 16} onClick={() =>
            change("scope", [...draft.scope, { page: item.page, targetId: item.targetId!, operation: item.operation as WorkflowScope["operation"], allowedValues: [] }])
          }>Add for review</Button>}
      </li>)}
    </ul>}
    {draft.mode === "execute" && <div className="grid gap-3 py-2">
      <div><h3 className="text-sm font-semibold">Permitted interactions</h3>
      <p className="mt-1 text-xs text-muted-foreground">Review each action and approve it only if it has no consequential effects.</p></div>
      {(draft.requiredInputs.length > 0 || draft.metadata.preconditions.length > 0) && <p className="text-xs text-muted-foreground">
        Bind each required input to an approved visitor-value interaction. Unverified starting conditions still require Guide mode.
      </p>}
      {pagesUnavailable && <p role="alert" className="text-sm">Couldn’t load approved interface pages.</p>}
      {!executionEnabled && <p className="text-xs text-muted-foreground">Execution is unavailable for this site. You can save an Execute draft.</p>}
      {draft.scope.map((entry, index) => <div key={index} className="rounded-lg border bg-muted/20">
        <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1"><span className="block text-sm font-medium capitalize">{entry.operation} · {proposals.find(item => item.targetId === entry.targetId && item.page === entry.page)?.label ?? (entry.targetId ? "Approved control" : "Choose a control")}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">{entry.page || "Choose a page"}</span></span>
          <span className="rounded-full bg-muted px-2 py-1 text-xs text-muted-foreground">{record?.workflow?.scope.some(rule => rule.targetId === entry.targetId && rule.page === entry.page && rule.operation === entry.operation && rule.interfaceRevision === entry.interfaceRevision && JSON.stringify(rule.allowedValues) === JSON.stringify(entry.allowedValues) && rule.valuePolicy === entry.valuePolicy && rule.inputName === entry.inputName) && !dirty ? "Authorized" : entry.reviewed && entry.interfaceRevision === pages.find(page => page.route === entry.page)?.revision ? "Reviewed" : "Needs review"}</span>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-3 px-3 pb-3">
        <TargetPicker orgId={orgId} siteId={siteId} pages={pages} entry={entry} onChange={patch => updateScope(index, patch)} />
        <Label className={fieldClass}>Operation<select className="rounded-md border bg-background p-2" value={entry.operation}
          onChange={event => updateScope(index, { operation: event.target.value as WorkflowScope["operation"], allowedValues: [], valuePolicy: undefined, inputName: undefined, reviewed: undefined })}>
          {(["click", "type", "select", "navigate"] as const).map(operation => <option key={operation}>{operation}</option>)}
        </select></Label>
        {(entry.operation === "type" || entry.operation === "select") && <>
          <Label className={fieldClass}>Value source<select className="rounded-md border bg-background p-2" value={entry.valuePolicy ?? "fixed"}
            onChange={event => updateScope(index, { valuePolicy: event.target.value === "fixed" ? undefined : event.target.value as WorkflowScope["valuePolicy"], allowedValues: [], inputName: undefined, reviewed: undefined })}>
            <option value="fixed">Fixed approved value</option>
            {entry.operation === "type" ? <><option value="visitor_text">Ask visitor for text</option><option value="visitor_number">Ask visitor for number</option></> :
              <><option value="visitor_choice">Ask visitor to choose an approved option</option><option value="visitor_checkbox">Ask visitor to check or uncheck</option><option value="checkbox_state">Fixed checkbox state</option></>}
          </select></Label>
          {entry.valuePolicy === "visitor_choice" ? <LineList label="Approved option values (one per line)" values={entry.allowedValues} onChange={allowedValues => updateScope(index, { allowedValues, reviewed: undefined })} /> :
            entry.valuePolicy === "checkbox_state" ? <Label className={fieldClass}>Approved state<select className="rounded-md border bg-background p-2" value={entry.allowedValues[0] ?? ""} onChange={event => updateScope(index, { allowedValues: event.target.value ? [event.target.value] : [], reviewed: undefined })}><option value="">Choose state</option><option value="true">Checked</option><option value="false">Unchecked</option></select></Label> :
            !entry.valuePolicy ? <Label className={fieldClass}>Approved value<Input maxLength={160} value={entry.allowedValues[0] ?? ""} onChange={event => updateScope(index, { allowedValues: event.target.value ? [event.target.value] : [], reviewed: undefined })} /></Label> : null}
          {entry.valuePolicy?.startsWith("visitor_") && draft.requiredInputs.length > 0 && <Label className={fieldClass}>Required input<select className="rounded-md border bg-background p-2" value={entry.inputName ?? ""} onChange={event => updateScope(index, { inputName: event.target.value || undefined, reviewed: undefined })}><option value="">No binding</option>{draft.requiredInputs.map(name => <option key={name} value={name}>{name}</option>)}</select></Label>}
        </>}
        <Button type="button" size="sm" variant="ghost" className="w-fit text-destructive" onClick={() => change("scope", draft.scope.filter((_, position) => position !== index))}><Trash2 className="size-4" aria-hidden />Remove interaction</Button>
        </div></details>
        <label className="flex items-start gap-2 px-3 pb-3 text-xs text-muted-foreground">
          <Checkbox checked={entry.reviewed === true && entry.interfaceRevision === pages.find(page => page.route === entry.page)?.revision} disabled={!entry.targetId || !pages.find(page => page.route === entry.page)?.revision}
            onCheckedChange={checked => updateScope(index, { reviewed: checked === true ? true : undefined, interfaceRevision: pages.find(page => page.route === entry.page)?.revision ?? undefined })} />
          I verified this interaction has no consequential effects.
        </label>
      </div>)}
      <Button type="button" size="sm" variant="outline" className="w-fit" disabled={draft.scope.length >= 16}
        onClick={() => change("scope", [...draft.scope, { page: "", targetId: "", operation: "click", allowedValues: [] }])}><Plus className="size-4" aria-hidden />Add interaction</Button>
    </div>}
    </TabsContent>
    <TabsContent value="requests" forceMount className="data-[state=inactive]:hidden">
    <section className="grid gap-3 py-3" aria-labelledby="skill-requests-heading">
      <div><h4 id="skill-requests-heading" className="text-sm font-semibold">Example requests</h4><p className="mt-1 text-xs text-muted-foreground">Help Geo recognize when a visitor needs this skill.</p></div>
      <LineList label="Example requests (one per line)" values={draft.metadata.intentExamples} onChange={value => metadata("intentExamples", value)} />
    </section>
    </TabsContent>
    <TabsContent value="settings" forceMount className="grid gap-3 data-[state=inactive]:hidden">
    <section className="grid gap-3 py-3" aria-labelledby="skill-handoff-heading">
      <h4 id="skill-handoff-heading" className="text-sm font-semibold">Visitor inputs and handoff</h4>
      <LineList label="Required visitor inputs (one per line)" values={draft.requiredInputs} onChange={value => change("requiredInputs", value)} />
      <LineList label="When to hand off to the visitor (one per line)" values={draft.handoffConditions} onChange={value => change("handoffConditions", value)} />
    </section>
    <section className="grid gap-3 py-3" aria-labelledby="skill-advanced-heading">
      <h4 id="skill-advanced-heading" className="text-sm font-semibold">Advanced settings</h4>
      <LineList label="Applicable page paths (one per line)" values={draft.pages} onChange={value => change("pages", value)} />
      <LineList label="Starting conditions (one per line)" values={draft.metadata.preconditions} onChange={value => metadata("preconditions", value)} />
      <LineList label="Completion events (one per line)" values={draft.completionEvents} onChange={value => change("completionEvents", value)} />
    </section>
    </TabsContent>
    </Tabs>
    {status && <p role="status" className="text-sm">{status}</p>}
    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    <div className="flex flex-wrap items-center gap-2 pt-2">
      {record && <DropdownMenu>
        <DropdownMenuTrigger asChild><Button type="button" size="icon" variant="ghost" aria-label="More skill actions"><MoreHorizontal className="size-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {record.enabled && <DropdownMenuItem onSelect={() => { onSelect(record.id); setStatus("Added to the Geo Agent draft. Publish the agent configuration to make the Skill available."); }}>Add to Geo Agent</DropdownMenuItem>}
          {record.enabled && <DropdownMenuItem onSelect={() => void submit("disable")}>Disable published skill</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => void submit("delete")}>Delete skill</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>}
      {!record && <Button type="button" size="sm" variant="ghost" onClick={() => goTo(manualReview ? "Goal" : "Source")}>Back</Button>}
      <div className="ml-auto flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={!dirty} onClick={() => void submit("save")}>Save skill draft</Button>
      {record && <Button type="button" size="sm" variant="outline" disabled={dirty || executeInvalid} onClick={() => void submit("publish")}>Publish saved draft</Button>}
      {!inDialog && <Button type="button" size="sm" variant="ghost" onClick={closeComposer}>Close</Button>}
      </div>
    </div>
    </fieldset>}
  </section>;
}
