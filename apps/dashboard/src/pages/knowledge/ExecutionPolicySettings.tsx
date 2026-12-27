import { useEffect, useState } from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input, Label, Switch } from "@movcues/ui";
import type { ExecutionPolicy, ExecutionPolicyState, ExecutionRule, InterfaceElement, InterfacePageDetails, interfaceKnowledgeApi } from "@/api/interfaceKnowledge";

type Api = ReturnType<typeof interfaceKnowledgeApi>;
type Entry = ExecutionPolicy["controls"][number];
const field = "rounded-md border bg-background px-3 py-2 text-sm";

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
  const [selected, setSelected] = useState("");
  useEffect(() => {
    if (!api.executionPolicy) return;
    const controller = new AbortController();
    void api.executionPolicy(controller.signal).then(value => { if (!controller.signal.aborted) setState(value); }).catch(() => {});
    return () => controller.abort();
  }, [api]);
  if (!state?.available) return null;
  const targets = page.active?.elements.filter(target => target.readable && target.selectors.length && defaultRule(page, target)) ?? [];
  const entries = draft?.controls.filter(entry => entry.siteId === siteId && entry.pageId === page.id) ?? [];
  const update = (targetId: string, patch: Partial<Entry>) => setDraft(previous => previous && ({ ...previous,
    controls: previous.controls.map(entry => entry.siteId === siteId && entry.pageId === page.id && entry.rule.targetId === targetId ? { ...entry, ...patch } : entry) }));
  const remove = (targetId: string) => setDraft(previous => previous && ({ ...previous,
    controls: previous.controls.filter(entry => !(entry.siteId === siteId && entry.pageId === page.id && entry.rule.targetId === targetId)) }));
  const denyPage = draft?.denied.some(entry => entry.siteId === siteId && entry.pageId === page.id && !entry.controlId && !entry.routePrefix) ?? false;
  async function save() {
    if (!state || !draft) return;
    setBusy(true); setError("");
    try {
      const next = await api.updateExecutionPolicy(state.revision, draft);
      setState(next); setOpen(false);
    } catch { setError("Could not save policy. Check values and refresh stale interface revisions."); }
    finally { setBusy(false); }
  }
  return <>
    <Button variant="outline" onClick={() => { setDraft(structuredClone(state.policy)); setError(""); setOpen(true); }}>Execution policy</Button>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Execution policy</DialogTitle><DialogDescription>Workspace-wide execution authorization. Review each control independently of Skills. Unverified, high-risk and critical actions remain manual.</DialogDescription></DialogHeader>
      {draft && <>
        <Label className="flex items-center justify-between">Enable workspace execution <Switch checked={draft.enabled} onCheckedChange={enabled => setDraft({ ...draft, enabled })} /></Label>
        <Label className="flex items-center justify-between">Block execution on this page <Switch checked={denyPage} onCheckedChange={blocked => setDraft({ ...draft, denied: blocked ? [...draft.denied, { siteId, pageId: page.id }] : draft.denied.filter(entry => !(entry.siteId === siteId && entry.pageId === page.id && !entry.controlId && !entry.routePrefix)) })} /></Label>
        <div className="flex gap-2"><select className={field + " flex-1"} aria-label="Approved control" value={selected} onChange={event => setSelected(event.target.value)}>
          <option value="">Choose approved control</option>{targets.filter(target => !entries.some(entry => entry.rule.targetId === target.id)).map(target => <option key={target.id} value={target.id}>{target.label}</option>)}
        </select><Button variant="outline" disabled={!selected || !page.revision} onClick={() => {
          const target = targets.find(target => target.id === selected);
          const rule = target && defaultRule(page, target);
          if (!rule) return;
          setDraft({ ...draft, controls: [...draft.controls, { siteId, pageId: page.id, risk: "unknown", rule }] }); setSelected("");
        }}>Add control</Button></div>
        {entries.map(entry => {
          const target = targets.find(item => item.id === entry.rule.targetId);
          const stale = entry.rule.interfaceRevision !== page.revision || !target;
          return <div key={entry.rule.targetId} className="grid gap-2 rounded-md border p-3">
            <div className="flex items-center justify-between"><span className="text-sm font-medium">{target?.label ?? "Removed control"} · {entry.rule.operation}</span><Button variant="ghost" size="sm" onClick={() => remove(entry.rule.targetId)}>Remove</Button></div>
            {stale && <p className="text-xs text-destructive">Interface changed. Remove and review this control again.</p>}
            <Label className="grid gap-1">Risk<select className={field} value={entry.risk} onChange={event => update(entry.rule.targetId, { risk: event.target.value as Entry["risk"] })}>
              {["unknown", "low", "moderate", "high", "critical"].map(value => <option key={value}>{value}</option>)}
            </select></Label>
            {entry.rule.operation === "type" && <Label className="grid gap-1">Input policy<select className={field} value={entry.rule.valuePolicy} onChange={event => update(entry.rule.targetId, { rule: { ...entry.rule, valuePolicy: event.target.value as ExecutionRule["valuePolicy"] } })}><option value="visitor_text">Visitor text</option><option value="visitor_number">Visitor number</option></select></Label>}
            {entry.rule.valuePolicy === "visitor_choice" && <Label className="grid gap-1">Approved choices (comma separated)<Input value={entry.rule.allowedValues.join(",")} onChange={event => update(entry.rule.targetId, { rule: { ...entry.rule, allowedValues: event.target.value.split(",") } })} /></Label>}
          </div>;
        })}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button disabled={busy} onClick={() => void save()}>Save policy</Button>
      </>}
    </DialogContent></Dialog>
  </>;
}
