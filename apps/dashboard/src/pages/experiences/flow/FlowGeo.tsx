import { useEffect, useRef, useState } from "react";
import { Button } from "@movcues/ui";
import { ArrowUp, Paperclip, Redo2, Square, Undo2, X } from "lucide-react";
import type { ThemeReference } from "../../../types/themes";
import type { ExperienceDefinition } from "../../../types/experiences";
import { GeoAvatar } from "../../ai/GeoAvatar";
import type { FlowAiScope } from "./flowAuthoring";

const imageTypes = ["image/png", "image/jpeg", "image/webp"] as const;

function readReference(file: File): Promise<{ name: string; image: ThemeReference }> {
  const mimeType = imageTypes.find(type => type === file.type);
  if (!mimeType || file.size > 450_000) return Promise.reject(new Error("Attach a PNG, JPEG, or WebP image up to 450 KB."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("This image couldn’t be read."));
    reader.onload = () => resolve({ name: file.name, image: { mimeType, data: String(reader.result).split(",")[1] } });
    reader.readAsDataURL(file);
  });
}

export type FlowProposal = { base: ExperienceDefinition; candidate: ExperienceDefinition; revision: number; summary: string; verification?: "passed" | "unavailable" };
type Turn = { scope: string; request: string; reply?: string; attachment?: string };
type Props = {
  definition: ExperienceDefinition;
  revision?: number;
  scope?: FlowAiScope;
  scopeLabel: string;
  entireFlow: boolean;
  canEditFlow: boolean;
  setEntireFlow: (value: boolean) => void;
  onClose: () => void;
  onPreview: (definition?: ExperienceDefinition) => void;
  onApply: (proposal: FlowProposal) => Promise<string | null> | string | null;
  undo?: () => void;
  redo?: () => void;
  onRequest: (prompt: string, scope: FlowAiScope, conversationId: string | undefined, image: ThemeReference | undefined, signal: AbortSignal, onProgress: (detail: string) => void) =>
    Promise<{ conversationId: string; markdown: string; proposal?: FlowProposal }>;
};

export function FlowGeo({ definition, revision, scope, scopeLabel, entireFlow, canEditFlow, setEntireFlow,
  onClose, onPreview, onApply, undo, redo, onRequest }: Props) {
  const [prompt, setPrompt] = useState("");
  const [reference, attach] = useState<{ name: string; image: ThemeReference }>();
  const [history, setHistory] = useState<Turn[]>([]);
  const [proposal, setProposal] = useState<{ value: FlowProposal; scope: string }>();
  const [comparing, setComparing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const conversationIds = useRef(new Map<string, string>());
  const upload = useRef<HTMLInputElement>(null);
  const latest = useRef<HTMLLIElement>(null);
  const scopeKey = scope?.kind === "step" ? `step:${scope.stepId}` : scope?.kind ?? "";
  const stale = !!proposal && (proposal.value.base !== definition || proposal.value.revision !== revision || proposal.scope !== scopeKey);
  const visibleHistory = history.filter(turn => turn.scope === scopeKey);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { latest.current?.scrollIntoView?.({ block: "nearest" }); }, [history, scopeKey]);
  useEffect(() => {
    if (controller.current) {
      controller.current.abort();
      controller.current = null;
      setWorking(false);
    }
    setError("");
  }, [scopeKey]);
  useEffect(() => {
    if (stale && comparing) { onPreview(undefined); setComparing(false); }
  }, [stale, comparing, onPreview]);

  function dismiss() {
    onPreview(undefined);
    setComparing(false);
    setProposal(undefined);
  }

  async function request() {
    const submitted = prompt.trim();
    if (!submitted || !scope || controller.current) return;
    const pending = new AbortController();
    controller.current = pending;
    setWorking(true);
    setProgress("Preparing the design request…");
    setError("");
    dismiss();
    const turn = { scope: scopeKey, request: submitted, attachment: reference?.name };
    setHistory(items => [...items, turn]);
    setPrompt("");
    try {
      const result = await onRequest(submitted, scope, conversationIds.current.get(scopeKey), reference?.image, pending.signal, detail => { if (!pending.signal.aborted) setProgress(detail); });
      if (pending.signal.aborted) return;
      conversationIds.current.set(scopeKey, result.conversationId);
      setHistory(items => items.map(item => item === turn ? { ...item, reply: result.markdown } : item));
      if (result.proposal) setProposal({ value: result.proposal, scope: scopeKey });
      attach(undefined);
    } catch (cause) {
      if (pending.signal.aborted) return;
      setError(cause instanceof Error ? cause.message : "Geo could not complete the request.");
      setPrompt(submitted);
    } finally {
      if (controller.current === pending) { controller.current = null; setWorking(false); }
    }
  }

  return <section className="flex min-h-0 flex-1 flex-col" aria-label="Geo experience designer">
    <div className="flex items-center gap-2.5 border-b px-3 py-2 text-sm font-semibold">
      <GeoAvatar state={working ? "thinking" : proposal && !stale ? "replying" : "idle"}/>Design with Geo
      <div className="ml-auto flex items-center">
        <Button size="icon" type="button" variant="ghost" aria-label="Undo Geo edit" disabled={!undo} onClick={undo}><Undo2/></Button>
        <Button size="icon" type="button" variant="ghost" aria-label="Redo Geo edit" disabled={!redo} onClick={redo}><Redo2/></Button>
        <Button size="icon" type="button" variant="ghost" aria-label="Hide Geo" onClick={onClose}><X/></Button>
      </div>
    </div>
    <div className="min-h-24 flex-1 overflow-y-auto px-4 py-3">
      {!visibleHistory.length && <p className="text-sm text-muted-foreground">{scope ? "Describe a change to this design." : "Select a widget or step to edit."}</p>}
      <ol className="space-y-4 text-sm" aria-live="polite">
        {visibleHistory.map((entry, index) => <li key={index} ref={index === visibleHistory.length - 1 ? latest : undefined} className="space-y-2">
          <div className="ml-auto max-w-[94%] whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 [overflow-wrap:anywhere]">
            {entry.request}{entry.attachment && <p className="mt-1 text-xs text-muted-foreground">{entry.attachment}</p>}
          </div>
          {entry.reply && <p className="whitespace-pre-wrap px-1 text-muted-foreground">{entry.reply}</p>}
        </li>)}
      </ol>
      {working && <p role="status" className="mt-3 text-sm text-muted-foreground">{progress}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      {proposal && <div className="mt-3 rounded-xl border bg-muted/40 p-3 text-sm">
        <p className="font-medium">{stale ? "The draft or selection changed. Ask Geo again." : "Design proposal"}</p>
        {!stale && <p className="mt-1 text-xs text-muted-foreground">{proposal.value.summary}</p>}
        {!stale && proposal.value.verification && <p className="mt-1 text-xs text-muted-foreground">
          {proposal.value.verification === "passed" ? "Desktop and mobile preview checked" : "Desktop and mobile preview verification unavailable"}
        </p>}
        <div className="mt-2 flex flex-wrap gap-1">
          {!stale && <>
            <Button size="sm" variant="outline" aria-pressed={comparing} onClick={() => {
              onPreview(comparing ? undefined : proposal.value.candidate);
              setComparing(!comparing);
            }}>{comparing ? "Show current" : "Preview"}</Button>
            <Button size="sm" disabled={applying} onClick={async () => {
              setApplying(true);
              try {
                const failure = await onApply(proposal.value);
                setError(failure ?? "");
                if (!failure) dismiss();
              } finally { setApplying(false); }
            }}>Apply</Button>
          </>}
          <Button size="sm" variant="ghost" onClick={dismiss}>Reject</Button>
        </div>
      </div>}
    </div>
    <form className="mx-3 mb-3 rounded-xl border bg-background p-2 shadow-sm" onSubmit={event => { event.preventDefault(); void request(); }}>
      <div className="flex items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
        <span className="truncate" title={scopeLabel}>{scopeLabel}</span>
        {canEditFlow && <select value={entireFlow ? "flow" : "selection"} aria-label="Editing scope" className="rounded border bg-background p-1"
          onChange={event => setEntireFlow(event.target.value === "flow")}>
          <option value="selection">Selected step</option><option value="flow">Entire flow</option>
        </select>}
      </div>
      <textarea aria-label="Design request" className="min-h-16 w-full resize-y bg-transparent px-1 py-2 text-sm outline-none" value={prompt}
        maxLength={1200} onChange={event => setPrompt(event.target.value)} placeholder="Describe your design…"/>
      {reference && <div className="flex items-center gap-1 text-xs text-muted-foreground">
        <span className="truncate">{reference.name}</span><button type="button" aria-label="Remove image" onClick={() => attach(undefined)}><X className="size-3"/></button>
      </div>}
      <div className="flex items-center justify-between">
        <input ref={upload} type="file" accept={imageTypes.join(",")} className="hidden" onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void readReference(file).then(value => { attach(value); setError(""); }).catch(error => setError(error.message));
        }}/>
        <Button size="sm" variant="ghost" type="button" disabled={working} aria-label="Attach reference image" onClick={() => upload.current?.click()}><Paperclip/></Button>
        {working ? <Button size="sm" variant="outline" type="button" aria-label="Stop generation" onClick={() => {
          controller.current?.abort();
          controller.current = null;
          setWorking(false);
          setPrompt(visibleHistory.at(-1)?.request ?? "");
        }}><Square/></Button>
          : <Button size="sm" type="submit" aria-label="Ask Geo" disabled={!scope || !prompt.trim()}><ArrowUp/></Button>}
      </div>
    </form>
  </section>;
}
