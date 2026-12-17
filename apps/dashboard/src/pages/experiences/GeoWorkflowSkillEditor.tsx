import { useState } from "react";
import { Button, Input, Label, Textarea } from "@movcues/ui";
import { agentSkills, type AgentSkill, type WorkflowScope, type WorkflowSkill } from "@/api/agentSkills";

const emptyWorkflow: WorkflowSkill = {
  metadata: { name: "", description: "", intentExamples: [], keywords: [], preconditions: [] },
  instructions: "", pages: [], mode: "guide", scope: [], requiredInputs: [], expectedOutcome: "",
  completionEvents: [], handoffConditions: [],
};
const lines = (value: string) => value.split("\n").map(line => line.trim()).filter(Boolean);
const fieldClass = "grid gap-1.5 text-sm";

function LineList({ label, values, onChange }: { label: string; values: string[]; onChange(values: string[]): void }) {
  const [text, setText] = useState(values.join("\n"));
  return <Label className={fieldClass}>{label}<Textarea value={text} rows={2} onChange={event => {
    setText(event.target.value);
    onChange(lines(event.target.value));
  }} /></Label>;
}

export function GeoWorkflowSkillEditor({ orgId, siteId, skill, onClose, onChanged }: {
  orgId: string; siteId: string; skill?: AgentSkill; onClose(): void; onChanged(): void;
}) {
  const initial = skill?.draft ?? emptyWorkflow;
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const change = <K extends keyof WorkflowSkill>(key: K, value: WorkflowSkill[K]) =>
    setDraft(current => ({ ...current, [key]: value }));
  const metadata = <K extends keyof WorkflowSkill["metadata"]>(key: K, value: WorkflowSkill["metadata"][K]) =>
    setDraft(current => ({ ...current, metadata: { ...current.metadata, [key]: value } }));
  const updateScope = (index: number, patch: Partial<WorkflowScope>) =>
    change("scope", draft.scope.map((entry, position) => position === index ? { ...entry, ...patch } : entry));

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
      if (skill?.draftRevision) await api.updateWorkflow(skill.id, skill.draftRevision, action, action === "save" ? draft : undefined);
      else await api.createWorkflow(draft);
      onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Couldn’t update the skill.");
    } finally {
      setBusy(false);
    }
  }

  return <fieldset className="grid gap-3 rounded-lg border p-4" disabled={busy}>
    <legend className="px-1 text-sm font-medium">{skill ? "Edit natural-language skill" : "New natural-language skill"}</legend>
    <Label className={fieldClass}>Name<Input value={draft.metadata.name} maxLength={100} onChange={event => metadata("name", event.target.value)} /></Label>
    <Label className={fieldClass}>Description<Textarea value={draft.metadata.description} maxLength={500} rows={2} onChange={event => metadata("description", event.target.value)} /></Label>
    <Label className={fieldClass}>Instructions<Textarea value={draft.instructions} maxLength={2400} rows={5} onChange={event => change("instructions", event.target.value)} /></Label>
    <Label className={fieldClass}>Expected outcome<Input value={draft.expectedOutcome} maxLength={300} onChange={event => change("expectedOutcome", event.target.value)} /></Label>
    <Label className={fieldClass}>Mode<select className="rounded-md border bg-background p-2" value={draft.mode}
      onChange={event => change("mode", event.target.value === "execute" ? "execute" : "guide")}>
      <option value="guide">Guide</option><option value="execute">Execute (draft only)</option>
    </select></Label>
    <LineList label="Example requests (one per line)" values={draft.metadata.intentExamples} onChange={value => metadata("intentExamples", value)} />
    <LineList label="Applicable page paths (one per line)" values={draft.pages} onChange={value => change("pages", value)} />
    <LineList label="Starting conditions (one per line)" values={draft.metadata.preconditions} onChange={value => metadata("preconditions", value)} />
    <LineList label="Required visitor inputs (one per line)" values={draft.requiredInputs} onChange={value => change("requiredInputs", value)} />
    <LineList label="Completion events (one per line)" values={draft.completionEvents} onChange={value => change("completionEvents", value)} />
    <LineList label="When to hand off to the visitor (one per line)" values={draft.handoffConditions} onChange={value => change("handoffConditions", value)} />
    {draft.mode === "execute" && <div className="grid gap-2 rounded-md border p-3">
      <h3 className="text-sm font-medium">Permitted interactions</h3>
      <p className="text-xs text-muted-foreground">Execute drafts can be saved. Publishing Execute skills is unavailable.</p>
      {draft.scope.map((entry, index) => <div key={index} className="grid gap-2 rounded border p-2">
        <Label className={fieldClass}>Page path<Input value={entry.page} onChange={event => updateScope(index, { page: event.target.value })} /></Label>
        <Label className={fieldClass}>Approved interface target ID<Input value={entry.targetId} onChange={event => updateScope(index, { targetId: event.target.value })} /></Label>
        <Label className={fieldClass}>Operation<select className="rounded-md border bg-background p-2" value={entry.operation}
          onChange={event => updateScope(index, { operation: event.target.value as WorkflowScope["operation"], allowedValues: [] })}>
          {(["click", "type", "select", "navigate"] as const).map(operation => <option key={operation}>{operation}</option>)}
        </select></Label>
        {(entry.operation === "type" || entry.operation === "select") &&
          <LineList label="Allowed values (one per line)" values={entry.allowedValues} onChange={allowedValues => updateScope(index, { allowedValues })} />}
        <Button type="button" size="sm" variant="outline" onClick={() => change("scope", draft.scope.filter((_, position) => position !== index))}>Remove interaction</Button>
      </div>)}
      <Button type="button" size="sm" variant="outline" disabled={draft.scope.length >= 16}
        onClick={() => change("scope", [...draft.scope, { page: "", targetId: "", operation: "click", allowedValues: [] }])}>Add interaction</Button>
    </div>}
    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={!dirty} onClick={() => void submit("save")}>Save skill draft</Button>
      {skill && <Button type="button" size="sm" variant="outline" disabled={dirty || draft.mode === "execute"} onClick={() => void submit("publish")}>Publish saved draft</Button>}
      {skill?.enabled && <Button type="button" size="sm" variant="outline" onClick={() => void submit("disable")}>Disable published skill</Button>}
      {skill && <Button type="button" size="sm" variant="ghost" onClick={() => void submit("delete")}>Delete skill</Button>}
      <Button type="button" size="sm" variant="ghost" onClick={onClose}>Cancel</Button>
    </div>
  </fieldset>;
}
