import { useEffect, useState } from "react";
import { Button, Input, Label, Switch } from "@movcues/ui";
import type { ExecutionPolicy, ExecutionPolicyState, ExecutionRule, InterfaceElement, InterfacePage, InterfacePageDetails, interfaceKnowledgeApi } from "@/api/interfaceKnowledge";

type Api = ReturnType<typeof interfaceKnowledgeApi>;
type Entry = ExecutionPolicy["controls"][number];
type Edit = { entry: Entry | null; basis?: string };
const field = "rounded-md border bg-background px-3 py-2 text-sm";
const risks: Entry["risk"][] = ["unknown", "low", "moderate", "high", "critical"];

function defaultRule(page: InterfacePageDetails, target: InterfaceElement): ExecutionRule | undefined {
  if (!target.readable || !target.selectors.length || !target.label.trim()) return;
  const base = { page: page.route, targetId: target.id, interfaceRevision: page.revision ?? "", allowedValues: [] };
  if (target.role === "link" && target.destination) return { ...base, operation: "navigate" };
  if (target.role === "textbox") return { ...base, operation: "type", valuePolicy: "visitor_text", inputName: target.label };
  if (target.role === "checkbox") return { ...base, operation: "select", valuePolicy: "visitor_checkbox", inputName: target.label };
  if (["combobox", "option", "radio"].includes(target.role)) return { ...base, operation: "select", valuePolicy: "visitor_choice", inputName: target.label };
  if (["button", "tab", "menuitem"].includes(target.role)) return { ...base, operation: "click" };
}

// Authorization must be bound to the actual element reviewed in this edit session.
const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/g, " ").trim();
const basis = (element: InterfaceElement) => JSON.stringify([element.id, normalize(element.label), element.role, normalize(element.description),
  element.selectors, element.destination, normalize(element.parentLabel ?? ""), normalize(element.container ?? ""), normalize(element.region ?? ""), element.readable]);

export function useExecutionPolicy(api: Api, siteId: string, page: InterfacePageDetails | null, destinations: InterfacePage[], epoch: number) {
  const [state, setState] = useState<ExecutionPolicyState | null>(null);
  const [loading, setLoading] = useState(!!api.executionPolicy);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [enabledEdit, setEnabledEdit] = useState<boolean | undefined>();
  const [blockedEdit, setBlockedEdit] = useState<boolean | undefined>();
  useEffect(() => {
    if (!api.executionPolicy) return;
    const controller = new AbortController();
    setLoading(true);
    void api.executionPolicy(controller.signal).then(value => {
      if (!controller.signal.aborted) {
        setState(value); setEdits({}); setEnabledEdit(undefined); setBlockedEdit(undefined);
      }
    }).catch(() => { if (!controller.signal.aborted) setState(null); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, epoch]);

  const onPage = (entry: Entry) => entry.siteId === siteId && entry.pageId === page?.id;
  const pageRestriction = (entry: ExecutionPolicy["denied"][number]) => entry.siteId === siteId && entry.pageId === page?.id && !entry.controlId && !entry.routePrefix;
  const enabled = enabledEdit ?? state?.policy.enabled ?? false;
  const originalBlocked = state?.policy.denied.some(pageRestriction) ?? false;
  const blocked = blockedEdit ?? originalBlocked;
  const dirty = Object.keys(edits).length > 0 || enabled !== (state?.policy.enabled ?? false) || blocked !== originalBlocked;
  const existing = (id: string) => state?.policy.controls.find(entry => onPage(entry) && entry.rule.targetId === id);
  const entryFor = (id: string) => id in edits ? edits[id].entry ?? undefined : existing(id);
  const staged = (id: string) => id in edits;
  const canNavigate = (element: InterfaceElement) => element.role === "link" && !!element.destination &&
    !!destinations.find(destination => destination.route === element.destination && destination.id !== page?.id && destination.enabled && !destination.archived && destination.revision && destination.liveEnabled);
  const eligible = (element: InterfaceElement) => !!page && !!defaultRule(page, element) &&
    (element.role !== "link" || canNavigate(element));
  function ineligibleReason(element: InterfaceElement) {
    if (!element.label.trim()) return "Missing label";
    if (!element.selectors.length) return "Target not resolved";
    if (element.role === "link" && !canNavigate(element)) return "Verified destination required";
    if (!eligible(element)) return "Not an executable control";
    return "";
  }
  const queue = (element: InterfaceElement, entry: Entry | null) => {
    if (!state?.available) return;
    setEdits(previous => {
      const next = { ...previous };
      if (!entry && !existing(element.id)) delete next[element.id];
      else next[element.id] = { entry, ...(entry && { basis: basis(element) }) };
      return next;
    });
  };
  function toggle(element: InterfaceElement, allow: boolean) {
    if (!page || !state?.available) return;
    if (!allow) { if (entryFor(element.id)) queue(element, null); return; }
    if (!eligible(element)) return;
    const rule = defaultRule(page, element)!;
    queue(element, { siteId, pageId: page.id, risk: rule.operation === "navigate" ? "low" : "unknown", rule });
  }
  function markReadable(element: InterfaceElement, readable: boolean) {
    if (!state?.available) return;
    if (!readable) toggle(element, false);
    // Read approval for verified navigation is also explicit navigation
    // authorization. Data entry and mutations still require separate review.
    else if (canNavigate(element) && !entryFor(element.id)) toggle({ ...element, readable: true }, true);
  }
  const needsReview = (element: InterfaceElement) => {
    const entry = entryFor(element.id);
    return !!entry && (staged(element.id) ? edits[element.id].basis !== basis(element) : entry.rule.interfaceRevision !== page?.revision || !page?.active?.elements.some(target => target.id === element.id && basis(target) === basis(element)));
  };
  function update(element: InterfaceElement, patch: Partial<Entry>) {
    const entry = entryFor(element.id);
    if (entry && !needsReview(element)) queue(element, { ...entry, ...patch });
  }
  function status(element: InterfaceElement) {
    const entry = entryFor(element.id);
    if (!entry) return staged(element.id) ? "Permission removal pending" : "Not permitted";
    const restricted = state?.policy.denied.some(item => !pageRestriction(item) &&
      (!item.siteId || item.siteId === siteId) && (!item.pageId || item.pageId === page?.id) &&
      (!item.controlId || item.controlId === element.id) &&
      (!item.routePrefix || item.routePrefix === "/" || page?.route === item.routePrefix || page?.route.startsWith(item.routePrefix + "/")));
    if (!enabled || blocked || restricted) return "Execution disabled";
    if (needsReview(element)) return "Review changed control";
    if (!eligible(element) || !page?.draft.liveEnabled) return "Unavailable";
    if (!["low", "moderate"].includes(entry.risk)) return "Manual only";
    return staged(element.id) ? "Pending approval" : page?.status === "ready" ? "Permitted" : "Unavailable";
  }
  async function save(approved: InterfacePageDetails) {
    if (!state?.available || !dirty) return;
    const next = state.policy.controls.filter(entry => !onPage(entry) || !(entry.rule.targetId in edits));
    for (const [id, edit] of Object.entries(edits)) {
      if (!edit.entry) continue;
      const target = approved.active?.elements.find(element => element.id === id);
      if (!target || !approved.revision || !approved.enabled || !eligible(target) || edit.basis !== basis(target)) {
        throw new Error("Review changed or unapproved controls before saving execution permissions.");
      }
      const rule = { ...edit.entry.rule, page: approved.route, interfaceRevision: approved.revision };
      if (rule.valuePolicy === "visitor_choice") {
        rule.allowedValues = rule.allowedValues.map(value => value.trim()).filter(Boolean);
        if (!rule.allowedValues.length || rule.allowedValues.length > 12 || rule.allowedValues.some(value => value.length > 160) ||
          new Set(rule.allowedValues).size !== rule.allowedValues.length) throw new Error(`Enter 1–12 distinct approved choices for ${target.label}.`);
      }
      next.push({ ...edit.entry, rule });
    }
    if (next.length > 500) throw new Error("The workspace policy supports up to 500 controls.");
    const denied = [...state.policy.denied.filter(entry => !pageRestriction(entry)), ...(blocked ? [{ siteId, pageId: approved.id }] : [])];
    const saved = await api.updateExecutionPolicy(state.revision, { enabled, controls: next, denied });
    setState(saved); setEdits({}); setEnabledEdit(undefined); setBlockedEdit(undefined);
  }
  return { available: !!state?.available, loading, enabled, blocked, dirty, setEnabled: setEnabledEdit, setBlocked: setBlockedEdit,
    entryFor, eligible, ineligibleReason, toggle, markReadable, update, status, staged, save, canNavigate, needsReview };
}

type Policy = ReturnType<typeof useExecutionPolicy>;
export function ExecutionPageSettings({ policy }: { policy: Policy }) {
  if (!policy.available) return null;
  return <div className="grid gap-2 rounded-lg border bg-card p-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Label className="flex items-center gap-2 text-sm font-medium"><Switch checked={policy.enabled} onCheckedChange={policy.setEnabled} />Enable workspace execution</Label>
      <Label className="flex items-center gap-2 text-sm"><Switch checked={policy.blocked} onCheckedChange={policy.setBlocked} />Block execution on this page</Label>
    </div>
    <p className="text-xs text-muted-foreground">Workspace execution applies to all eligible pages. Blocking this page overrides its control permissions.</p>
  </div>;
}

export function ExecutionElementSettings({ policy, element }: { policy: Policy; element: InterfaceElement }) {
  if (!policy.available || !policy.entryFor(element.id)) return null;
  const entry = policy.entryFor(element.id);
  return <section className="grid gap-3 border-t pt-4 sm:col-span-2" aria-label="Execution permissions">
    <h4 className="text-sm font-medium">Execution review</h4>
    <p className="text-xs text-muted-foreground">{policy.status(element)}. High-risk, critical and unknown actions remain manual.</p>
    {entry && policy.needsReview(element) && <Button variant="outline" size="sm" className="w-fit" disabled={!policy.eligible(element)} onClick={() => policy.toggle(element, true)}>Review changed control</Button>}
    {entry && !policy.needsReview(element) && <>
      <Label className="grid gap-1">Risk<select className={field} value={entry.risk} onChange={event => policy.update(element, { risk: event.target.value as Entry["risk"] })}>{risks.map(risk => <option key={risk}>{risk}</option>)}</select></Label>
      {entry.rule.operation === "type" && <Label className="grid gap-1">Input policy<select className={field} value={entry.rule.valuePolicy} onChange={event => policy.update(element, { rule: { ...entry.rule, valuePolicy: event.target.value as ExecutionRule["valuePolicy"] } })}><option value="visitor_text">Visitor text</option><option value="visitor_number">Visitor number</option></select></Label>}
      {entry.rule.valuePolicy === "visitor_choice" && <Label className="grid gap-1">Approved choices (comma separated)<Input value={entry.rule.allowedValues.join(",")} onChange={event => policy.update(element, { rule: { ...entry.rule, allowedValues: event.target.value.split(",") } })} /></Label>}
    </>}
  </section>;
}
