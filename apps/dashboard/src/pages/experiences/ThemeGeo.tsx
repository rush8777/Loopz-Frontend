import { useEffect, useRef, useState } from "react";
import { Button } from "@movcues/ui";
import { ArrowUp, Paperclip, Square, X } from "lucide-react";
import { proposeThemeEdit, reportThemeInspection } from "../../api/themes";
import { themeSharedLabels } from "../../types/themes";
import type { SiteThemeTokens, ThemeCandidate, ThemeControl, ThemeEditScope, ThemeProgress, ThemeProposal, ThemeReference } from "../../types/themes";
import { ThemePreviewInspector } from "./ThemePreviewGallery";
import { GeoAvatar } from "../ai/GeoAvatar";

const progressLabels: Record<ThemeProgress, string> = {
  generating: "Geo is generating a design…",
  validating: "Geo is validating the design…",
  repairing: "Geo is repairing the design using validation feedback…",
  inspecting: "Geo is checking desktop and mobile previews…",
};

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

export function ThemeGeo({ orgId, siteId, revision, scope, scopeKey, scopeLabel, clearScope, selectShared, startDraft, disabled, comparing, onApply, onCompare }: {
  orgId: string; siteId: string; revision?: number; scope: ThemeEditScope; scopeKey: string; scopeLabel: string;
  clearScope?: () => void; selectShared?: (value: ThemeControl) => void; startDraft: () => { revision: number; tokens: SiteThemeTokens }; disabled: boolean; comparing: boolean;
  onApply: (proposal: ThemeProposal, scope: string) => string | null;
  onCompare: (proposal: ThemeProposal | null, scope: string) => string | null;
}) {
  const [prompt, setPrompt] = useState("");
  const [reference, attach] = useState<{ name: string; image: ThemeReference }>();
  const [history, setHistory] = useState<Array<{ request: string; reply?: string; scope: string; attachment?: string }>>([]);
  const [proposal, setProposal] = useState<{ result: ThemeProposal; scope: string }>();
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState<ThemeProgress>("generating");
  const [candidate, setCandidate] = useState<ThemeCandidate>();
  const [error, setError] = useState("");
  const [failedScope, setFailedScope] = useState<string>();
  const controller = useRef<AbortController | null>(null);
  const activeRequest = useRef<{ revision: number; scope: string; prompt: string }>(null);
  const upload = useRef<HTMLInputElement>(null);
  const latest = useRef<HTMLLIElement>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => { latest.current?.scrollIntoView({ block: "nearest" }); }, [history]);
  const stale = !!proposal && (proposal.result.revision !== revision || proposal.scope !== scopeKey);
  useEffect(() => {
    const active = activeRequest.current;
    if (!active || (active.revision === revision && active.scope === scopeKey)) return;
    controller.current?.abort();
    controller.current = null;
    activeRequest.current = null;
    setCandidate(undefined);
    setWorking(false);
    setPrompt(active.prompt);
    setError("The draft or selection changed while Geo was working.");
  }, [revision, scopeKey]);

  function dismiss() {
    onCompare(null, scopeKey);
    setProposal(undefined);
  }

  function request() {
    const submitted = prompt.trim();
    if (!submitted || disabled || controller.current) return;
    const pending = new AbortController();
    controller.current = pending;
    const workingDraft = startDraft();
    const draftRevision = workingDraft.revision;
    activeRequest.current = { revision: draftRevision, scope: scopeKey, prompt: submitted };
    setProgress("generating");
    setWorking(true);
    setError("");
    setFailedScope(undefined);
    dismiss();
    setHistory(items => [...items, { request: submitted, scope: scopeKey, attachment: reference?.name }]);
    setPrompt("");
    const context = history.flatMap(entry => entry.reply && entry.scope === scopeKey ? [{ request: entry.request, reply: entry.reply }] : []).slice(-4);
    void proposeThemeEdit(orgId, siteId, { request: submitted, scope, tokens: workingDraft.tokens, revision: draftRevision, history: context, image: reference?.image }, pending.signal, event => {
      if (pending.signal.aborted) return;
      if (event.type === "progress") { setProgress(event.stage); setCandidate(undefined); }
      if (event.type === "candidate" && event.revision === draftRevision) setCandidate(event);
    }).then(result => {
      if (pending.signal.aborted) return;
      setHistory(items => items.map((item, index) => index === items.length - 1 ? { ...item, reply: result.explanation } : item));
      if (result.revision !== draftRevision) {
        setError("This proposal is out of date. Ask Geo to update the current draft.");
        setPrompt(submitted);
        return;
      }
      if (!result.noChange && JSON.stringify(result.tokens) !== JSON.stringify(workingDraft.tokens)) setProposal({ result, scope: scopeKey });
      attach(undefined);
    }).catch((cause: unknown) => {
      if (!pending.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "Geo could not complete the request.");
        setFailedScope(scopeKey);
        setPrompt(submitted);
      }
    }).finally(() => {
      if (controller.current === pending) { controller.current = null; activeRequest.current = null; setCandidate(undefined); setWorking(false); }
    });
  }

  const suggestions = clearScope ? ["Give it a more editorial layout", "Make this feel like frosted glass"] : ["Create a warm, editorial theme", "Make our primary buttons rounder"];
  return <section className="flex min-h-0 flex-1 flex-col" aria-label="Geo theme assistant">
    {candidate && candidate.revision === revision && <ThemePreviewInspector key={candidate.id} orgId={orgId} siteId={siteId}
      candidate={candidate} onReports={reports => {
        const signal = controller.current?.signal;
        if (signal && !signal.aborted) void reportThemeInspection(orgId, siteId, candidate, reports, signal).catch(() => {});
      }}/>}
    <div className="flex items-center gap-2.5 border-b px-4 py-3 text-sm font-semibold">
      <GeoAvatar state={working ? "thinking" : proposal ? "replying" : "idle"}/>Design with Geo
    </div>
    <div className="min-h-36 flex-1 overflow-y-auto px-4 py-4">
      {!history.length && <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Describe a design or select a widget to refine it.</p>
        {suggestions.map(suggestion => <button key={suggestion} type="button" onClick={() => setPrompt(suggestion)}
          className="block rounded-lg border px-2.5 py-1.5 text-left text-xs hover:bg-muted">{suggestion}</button>)}
      </div>}
      <ol className="space-y-4 text-sm" aria-live="polite">
        {history.map((entry, index) => <li key={index} ref={index === history.length - 1 ? latest : undefined} className="space-y-2">
          <div className="ml-auto max-w-[94%] whitespace-pre-wrap rounded-xl bg-muted px-3 py-2 [overflow-wrap:anywhere]">
            {entry.request}
            {entry.attachment && <p className="mt-1 text-xs text-muted-foreground">{entry.attachment}</p>}
          </div>
          {entry.reply && <p className="px-1 text-muted-foreground">{entry.reply}</p>}
        </li>)}
      </ol>
      {working && <p role="status" className="mt-3 text-sm text-muted-foreground">{progressLabels[progress]}</p>}
      {error && <div className="mt-3 space-y-1">
        <p role="alert" className="text-sm text-destructive">{error}</p>
        {failedScope === scopeKey && <Button size="sm" variant="ghost" disabled={disabled || !prompt.trim()} onClick={request}>Retry</Button>}
      </div>}
      {proposal && <div className="mt-3 rounded-xl border bg-muted/40 p-3 text-sm">
        <p className="font-medium">{stale ? "The draft or selection changed." : "Design proposal"}</p>
        {!stale && proposal.result.verification && <div className="mt-1 space-y-1 text-xs text-muted-foreground">
          <p>{proposal.result.verification.preview === "passed" ? "Desktop and mobile layout checks passed." : "Design rules validated. Preview checks unavailable."}</p>
          {proposal.result.verification.requirements.map(requirement => <p key={requirement}>{requirement}</p>)}
        </div>}
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {!stale && <>
            <Button size="sm" variant="outline" aria-pressed={comparing} onClick={() => {
              setError(onCompare(comparing ? null : proposal.result, proposal.scope) ?? "");
            }}>{comparing ? "Show current" : "Preview"}</Button>
            <Button size="sm" disabled={disabled} onClick={() => {
              const failure = onApply(proposal.result, proposal.scope);
              setError(failure ?? "");
              if (!failure) dismiss();
            }}>Apply</Button>
          </>}
          <Button size="sm" variant="ghost" onClick={dismiss}>Reject</Button>
        </div>
      </div>}
    </div>
    <form className="mx-3 mb-3 rounded-xl border bg-background p-2 shadow-sm sm:mx-4" onSubmit={event => { event.preventDefault(); request(); }}>
      <div className="flex items-center gap-1 px-1 text-xs text-muted-foreground">
        <span className="truncate" title={scopeLabel}>Editing · {scopeLabel}</span>
        {selectShared && <select value="" aria-label="Edit a shared control" className="ml-auto max-w-28 rounded bg-transparent text-xs"
          onChange={event => selectShared(event.target.value as ThemeControl)}>
          <option value="" disabled>Shared controls</option>
          {Object.entries(themeSharedLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>}
        {clearScope && <button type="button" className="shrink-0 rounded p-1 hover:bg-muted" aria-label="Clear selection" onClick={clearScope}><X className="size-3"/></button>}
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
          controller.current?.abort(); controller.current = null; activeRequest.current = null; setCandidate(undefined); setWorking(false); setPrompt(history.at(-1)?.request ?? "");
        }}><Square/></Button>
          : <Button size="sm" type="submit" aria-label="Ask Geo" disabled={disabled || !prompt.trim()}><ArrowUp/></Button>}
      </div>
    </form>
  </section>;
}
