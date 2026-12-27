import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label, Switch } from "@movcues/ui";
import { ErrorNotice } from "@/components/PageSurface";
import type { ExecutionPolicy, ExecutionPolicyState, ExecutionRule, InterfaceElement, InterfacePageDetails, interfaceKnowledgeApi } from "@/api/interfaceKnowledge";

type Api = ReturnType<typeof interfaceKnowledgeApi>;
type Entry = ExecutionPolicy["controls"][number];
const field = "rounded-md border bg-background px-3 py-2 text-sm";
const MAX_POLICY_CONTROLS = 500;
const risks: Entry["risk"][] = ["unknown", "low", "moderate", "high", "critical"];

function defaultRule(page: InterfacePageDetails, target: InterfaceElement): ExecutionRule | undefined {
  const base = { page: page.route, targetId: target.id, interfaceRevision: page.revision!, allowedValues: [] };
  if (target.role === "link" && target.destination) return { ...base, operation: "navigate" };
  if (target.role === "textbox") return { ...base, operation: "type", valuePolicy: "visitor_text", inputName: target.label };
  if (target.role === "checkbox") return { ...base, operation: "select", valuePolicy: "visitor_checkbox", inputName: target.label };
  if (["combobox", "option", "radio"].includes(target.role)) return { ...base, operation: "select", valuePolicy: "visitor_choice", inputName: target.label };
  if (["button", "tab", "menuitem"].includes(target.role)) return { ...base, operation: "click" };
}

export function ExecutionPolicySettings({ api, siteId, page }: { api: Api; siteId: string; page: InterfacePageDetails }) {
  const [state, setState] = useState<ExecutionPolicyState | null>(null);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<ExecutionPolicy | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (!api.executionPolicy) return;
    const controller = new AbortController();
    void api.executionPolicy(controller.signal).then(value => { if (!controller.signal.aborted) setState(value); }).catch(() => {});
    return () => controller.abort();
  }, [api]);

  if (!state?.available) return null;
  const targets = page.revision ? page.active?.elements.filter(target => target.readable && target.selectors.length && defaultRule(page, target)) ?? [] : [];
  const onPage = (entry: Entry) => entry.siteId === siteId && entry.pageId === page.id;
  const entries = draft?.controls.filter(onPage) ?? [];
  const added = new Set(entries.map(entry => entry.rule.targetId));
  const available = targets.filter(target => !added.has(target.id));
  const term = search.trim().toLowerCase();
  const visible = available.filter(target => [target.label, target.role, target.description, target.parentLabel, target.container].join(" ").toLowerCase().includes(term));
  const selectedTargets = available.filter(target => selected.includes(target.id));
  const selectedVisible = visible.filter(target => selected.includes(target.id)).length;
  const allVisibleSelected = visible.length > 0 && selectedVisible === visible.length;
  const remaining = MAX_POLICY_CONTROLS - (draft?.controls.length ?? 0);
  const update = (targetId: string, patch: Partial<Entry>) => setDraft(previous => previous && ({ ...previous,
    controls: previous.controls.map(entry => onPage(entry) && entry.rule.targetId === targetId ? { ...entry, ...patch } : entry) }));
  const remove = (targetId: string) => setDraft(previous => previous && ({ ...previous,
    controls: previous.controls.filter(entry => !(onPage(entry) && entry.rule.targetId === targetId)) }));
  const denyPage = draft?.denied.some(entry => entry.siteId === siteId && entry.pageId === page.id && !entry.controlId && !entry.routePrefix) ?? false;

  function toggleVisible(checked: boolean) {
    const ids = visible.map(target => target.id);
    setSelected(previous => checked ? [...new Set([...previous, ...ids])] : previous.filter(id => !ids.includes(id)));
  }

  function addSelected() {
    if (!draft || !page.revision || !selectedTargets.length || selectedTargets.length > remaining) return;
    const additions = selectedTargets.flatMap(target => {
      const rule = defaultRule(page, target);
      // Adding a control is not approval to execute it. Each risk still requires review.
      return rule ? [{ siteId, pageId: page.id, risk: "unknown" as const, rule }] : [];
    });
    setDraft(previous => previous && ({ ...previous, controls: [...previous.controls, ...additions] }));
    setSelected([]);
    setSearch("");
    setError("");
  }

  async function save() {
    if (!state || !draft || busy || selectedTargets.length) return;
    const policy = { ...draft, controls: draft.controls.map(entry => onPage(entry) && entry.rule.valuePolicy === "visitor_choice"
      ? { ...entry, rule: { ...entry.rule, allowedValues: entry.rule.allowedValues.map(value => value.trim()).filter(Boolean) } } : entry) };
    const invalidChoice = policy.controls.find(entry => onPage(entry) && entry.rule.valuePolicy === "visitor_choice" &&
      (!entry.rule.allowedValues.length || entry.rule.allowedValues.length > 12 || entry.rule.allowedValues.some(value => value.length > 160) ||
        new Set(entry.rule.allowedValues).size !== entry.rule.allowedValues.length));
    if (invalidChoice) {
      setError(`Enter 1–12 distinct approved choices for ${targets.find(target => target.id === invalidChoice.rule.targetId)?.label ?? "the selection control"} (up to 160 characters each).`);
      return;
    }
    setBusy(true); setError("");
    try {
      const next = await api.updateExecutionPolicy(state.revision, policy);
      setState(next); setOpen(false);
    } catch { setError("Could not save policy. Check values and refresh stale interface revisions."); }
    finally { setBusy(false); }
  }

  return <>
    <Button variant="outline" onClick={() => {
      setDraft(structuredClone(state.policy)); setError(""); setSelected([]); setSearch(""); setOpen(true);
    }}>Execution policy</Button>
    <Dialog open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg flex-col overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b px-5 py-4 pr-12">
          <DialogTitle className="text-[17px] tracking-[-0.01em]">Execution policy</DialogTitle>
          <DialogDescription className="text-[13px] leading-5">Review what Geo may execute on {page.name}. Unverified, high-risk and critical actions remain manual.</DialogDescription>
        </DialogHeader>
        {draft && <>
          <div className="grid min-h-0 gap-4 overflow-y-auto p-5">
            <div className="grid gap-3 rounded-md border p-3">
              <Label className="flex items-center justify-between gap-3 text-sm">Enable workspace execution <Switch checked={draft.enabled} disabled={busy} onCheckedChange={enabled => setDraft({ ...draft, enabled })} /></Label>
              <Label className="flex items-center justify-between gap-3 border-t pt-3 text-sm">Block execution on this page <Switch checked={denyPage} disabled={busy} onCheckedChange={blocked => setDraft({ ...draft, denied: blocked ? [...draft.denied, { siteId, pageId: page.id }] : draft.denied.filter(entry => !(entry.siteId === siteId && entry.pageId === page.id && !entry.controlId && !entry.routePrefix)) })} /></Label>
            </div>
            <section className="grid gap-2" aria-label="Add approved controls">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">Approved controls</h3>
                <span className="text-xs text-muted-foreground">{available.length} available</span>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" aria-hidden />
                <Input className="pl-9" aria-label="Search approved controls" placeholder="Search controls" value={search} disabled={busy} onChange={event => setSearch(event.target.value)} />
              </div>
              <div className="overflow-hidden rounded-md border">
                <Label className="flex items-center gap-2 border-b bg-muted/30 px-3 py-2 text-sm">
                  <Checkbox checked={allVisibleSelected ? true : selectedVisible ? "indeterminate" : false}
                    aria-label="Select all matching controls" disabled={busy || !visible.length} onCheckedChange={value => toggleVisible(value === true)} />
                  Select all matching controls
                </Label>
                <div className="max-h-56 overflow-y-auto">
                  {visible.map(target => <Label key={target.id} className="flex cursor-pointer items-start gap-3 border-b px-3 py-2.5 last:border-0 hover:bg-muted/40">
                    <Checkbox className="mt-0.5" checked={selected.includes(target.id)} disabled={busy}
                      aria-label={target.parentLabel ? `${target.label} in ${target.parentLabel}` : target.label}
                      onCheckedChange={checked => setSelected(previous => checked === true ? [...new Set([...previous, target.id])] : previous.filter(id => id !== target.id))} />
                    <span className="min-w-0">
                      <span className="block break-words text-sm font-medium">{target.label}</span>
                      <span className="block text-xs font-normal text-muted-foreground">{target.role}{target.parentLabel || target.container ? ` · ${target.parentLabel ?? target.container}` : ""}</span>
                    </span>
                  </Label>)}
                  {!visible.length && <p className="px-3 py-4 text-sm text-muted-foreground">{available.length ? "No matching controls." : "No additional approved controls on this page."}</p>}
                </div>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground" aria-live="polite">{selectedTargets.length} selected</span>
                <Button variant="outline" size="sm" disabled={busy || !selectedTargets.length || selectedTargets.length > remaining} onClick={addSelected}>
                  Add selected controls{selectedTargets.length ? ` (${selectedTargets.length})` : ""}
                </Button>
              </div>
              {selectedTargets.length > remaining && <p className="text-xs text-destructive">The workspace policy supports up to {MAX_POLICY_CONTROLS} controls. Deselect controls or remove existing entries.</p>}
            </section>
            {!!entries.length && <section className="grid gap-2" aria-label="Review execution controls">
              <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-semibold">Permitted interactions</h3><span className="text-xs text-muted-foreground">{entries.length} on this page</span></div>
              <p className="text-xs text-muted-foreground">Review the risk and input policy for each control. New controls start as unknown and cannot execute until reviewed.</p>
              {entries.map(entry => {
                const target = targets.find(item => item.id === entry.rule.targetId);
                const stale = entry.rule.interfaceRevision !== page.revision || !target;
                return <div key={entry.rule.targetId} className="grid gap-2 rounded-md border p-3">
                  <div className="flex items-center justify-between gap-2"><div className="min-w-0"><span className="break-words text-sm font-medium">{target?.label ?? "Removed control"}</span><span className="block text-xs text-muted-foreground">{entry.rule.operation}{target?.parentLabel ? ` · ${target.parentLabel}` : ""}</span></div><Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${target?.label ?? "control"}`} onClick={() => remove(entry.rule.targetId)}>Remove</Button></div>
                  {stale && <p className="text-xs text-destructive">Interface changed. Remove and review this control again.</p>}
                  <Label className="grid gap-1">Risk<select className={field} disabled={busy || stale} aria-label={`Risk for ${target?.label ?? "removed control"}`} value={entry.risk} onChange={event => update(entry.rule.targetId, { risk: event.target.value as Entry["risk"] })}>
                    {risks.map(value => <option key={value}>{value}</option>)}
                  </select></Label>
                  {entry.rule.operation === "type" && <Label className="grid gap-1">Input policy<select className={field} disabled={busy || stale} aria-label={`Input policy for ${target?.label ?? "removed control"}`} value={entry.rule.valuePolicy} onChange={event => update(entry.rule.targetId, { rule: { ...entry.rule, valuePolicy: event.target.value as ExecutionRule["valuePolicy"] } })}><option value="visitor_text">Visitor text</option><option value="visitor_number">Visitor number</option></select></Label>}
                  {entry.rule.valuePolicy === "visitor_choice" && <Label className="grid gap-1">Approved choices (comma separated)<Input disabled={busy || stale} aria-label={`Approved choices for ${target?.label ?? "removed control"}`} value={entry.rule.allowedValues.join(",")} onChange={event => update(entry.rule.targetId, { rule: { ...entry.rule, allowedValues: event.target.value.split(",") } })} /></Label>}
                </div>;
              })}
            </section>}
            {error && <ErrorNotice>{error}</ErrorNotice>}
          </div>
          <DialogFooter className="shrink-0 border-t px-5 py-3">
            <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={busy || selectedTargets.length > 0} onClick={() => void save()}>{busy ? "Saving…" : "Save policy"}</Button>
          </DialogFooter>
        </>}
      </DialogContent>
    </Dialog>
  </>;
}
