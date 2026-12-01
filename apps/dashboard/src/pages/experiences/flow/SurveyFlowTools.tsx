import { Link } from "react-router-dom";
import { useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from "@movcues/ui";
import { isWidgetDefinition, type Experience, type ExperienceDefinition, type SurveyConfig } from "../../../types/experiences";
import { SurveyPreview } from "./FlowPreview";

type Props = {
  experience: Experience;
  definition: ExperienceDefinition;
  survey: SurveyConfig;
  editable: boolean;
  stepId?: string;
  propose?: (prompt: string) => Promise<SurveyConfig>;
  onChange: (definition: ExperienceDefinition) => void;
};

type SurveyEdit = { before: SurveyConfig; after: SurveyConfig };

export function SurveyFlowTools({ experience, definition, survey, editable, stepId, propose, onChange }: Props) {
  const [panel, setPanel] = useState<"preview" | "settings" | "ai" | null>(null);
  const [prompt, setPrompt] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [candidate, setCandidate] = useState<SurveyEdit | null>(null);
  const [history, setHistory] = useState<{ past: SurveyEdit[]; future: SurveyEdit[] }>({ past: [], future: [] });
  if (!isWidgetDefinition(definition)) return null;
  const change = (next: SurveyConfig) => onChange({ ...definition, survey: next });
  const matches = (value: SurveyConfig) => JSON.stringify(survey) === JSON.stringify(value);
  const stale = Boolean(candidate && !matches(candidate.before));
  const undo = history.past.at(-1);
  const redo = history.future.at(-1);
  async function generate() {
    if (!propose || busy || !prompt.trim()) return;
    setProblem("");
    setCandidate(null);
    setBusy(true);
    try { setCandidate({ before: survey, after: await propose(prompt.trim()) }); }
    catch (error) { setProblem(error instanceof Error ? error.message : "Survey proposal failed."); }
    finally { setBusy(false); }
  }
  return <>
    <Button size="sm" variant="outline" onClick={() => setPanel("preview")}>Preview</Button>
    {editable && <Button size="sm" variant="outline" onClick={() => setPanel("settings")}>Survey settings</Button>}
    {editable && propose && <Button size="sm" variant="outline" onClick={() => setPanel("ai")}>Draft with AI</Button>}
    {editable && undo && matches(undo.after) && <Button size="sm" variant="outline" onClick={() => {
      change(undo.before);
      setHistory({ past: history.past.slice(0, -1), future: [...history.future, undo] });
    }}>Undo AI</Button>}
    {editable && redo && matches(redo.before) && <Button size="sm" variant="outline" onClick={() => {
      change(redo.after);
      setHistory({ past: [...history.past, redo], future: history.future.slice(0, -1) });
    }}>Redo AI</Button>}
    <Dialog open={panel !== null} onOpenChange={open => { if (!open) setPanel(null); }}>
      <DialogContent className="max-h-[90dvh] overflow-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{panel === "ai" ? "Draft survey with AI" : panel === "settings" ? "Survey settings" : "Survey preview"}</DialogTitle>
          <DialogDescription>{panel === "ai" ? "Review the full proposal before applying it." : panel === "settings" ? "These settings apply to every step." : "Preview answers are kept in this preview."}</DialogDescription>
        </DialogHeader>
        {panel === "preview" && <SurveyPreview experience={experience} definition={definition} stepId={stepId}/>}
        {panel === "settings" && <>
          <label className="grid gap-1 text-sm">Instructions
            <textarea className="rounded-md border bg-background p-2" value={survey.instructions ?? ""} maxLength={2000}
              onChange={event => change({ ...survey, instructions: event.target.value })}/>
          </label>
          <label className="grid gap-1 text-sm">Submit button label<Input key={survey.submitLabel} defaultValue={survey.submitLabel} maxLength={80}
            onBlur={event => { const label = event.target.value.trim(); if (label) change({ ...survey, submitLabel: label }); else event.target.value = survey.submitLabel; }}/></label>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={survey.allowBack} onChange={event => change({ ...survey, allowBack: event.target.checked })}/> Allow Back</label>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={survey.showProgress} onChange={event => change({ ...survey, showProgress: event.target.checked })}/> Show progress</label>
          <label className="grid gap-1 text-sm">Placement
            <select className="rounded-md border bg-background p-2" value={definition.behavior.modalLayout ?? "center"}
              onChange={event => onChange({ ...definition, behavior: { ...definition.behavior, modalLayout: event.target.value === "fullscreen" ? "fullscreen" : "center" } })}>
              <option value="center">Center</option><option value="fullscreen">Full screen</option>
            </select>
          </label>
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={definition.behavior.backdrop !== false}
            onChange={event => onChange({ ...definition, behavior: { ...definition.behavior, backdrop: event.target.checked } })}/> Show backdrop</label>
          <Link to="/experiences/themes" className="text-sm text-primary underline">Open Theme Studio</Link>
          {definition.visualTheme && <fieldset className="grid grid-cols-2 gap-2 text-sm">
            <legend className="mb-2 font-medium">Theme overrides</legend>
            {(["background", "primary"] as const).map(key => {
              const theme = definition.visualTheme!;
              const value = theme.overrides[key];
              const update = (color?: string) => onChange({ ...definition, visualTheme: { ...theme, overrides: { ...theme.overrides, [key]: color } } });
              return <label key={key} className="grid gap-1">{key === "background" ? "Background" : "Primary color"}
                <Input key={value} defaultValue={value} placeholder={theme.baseTokens.colors[key]} onBlur={event => {
                  const color = event.target.value.trim();
                  if (!color || /^#[0-9a-f]{6}$/i.test(color)) update(color || undefined);
                  else event.target.value = value ?? "";
                }}/>
              </label>;
            })}
          </fieldset>}
        </>}
        {panel === "ai" && <>
          <label className="grid gap-1 text-sm">Survey request<textarea className="rounded-md border bg-background p-2" maxLength={4000}
            value={prompt} onChange={event => setPrompt(event.target.value)}/></label>
          <Button onClick={() => void generate()} disabled={busy || !prompt.trim()}>{busy ? "Generating…" : "Generate proposal"}</Button>
          {problem && <p role="alert">{problem}</p>}
          {stale && <p role="alert">The draft changed. Generate a fresh proposal.</p>}
          {candidate && !stale && <>
            <SurveyPreview experience={experience} definition={{ ...definition, survey: candidate.after }}/>
            <div className="flex gap-2">
              <Button onClick={() => {
                change(candidate.after);
                const prior = undo && matches(undo.after) ? history.past : [];
                setHistory({ past: [...prior.slice(-19), candidate], future: [] });
                setCandidate(null);
                setPanel(null);
              }}>Apply proposal</Button>
              <Button variant="outline" onClick={() => setCandidate(null)}>Discard proposal</Button>
            </div>
          </>}
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
