import { useEffect, useState } from "react";
import { Button, Input, Label, Switch } from "@movcues/ui";
import type { ExecutionPolicy, ExecutionPolicyState, WebsiteDefaults, ExecutionRule, InterfaceElement, InterfacePage, InterfacePageDetails, interfaceKnowledgeApi } from "@/api/interfaceKnowledge";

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
  const [defaultsEdit, setDefaultsEdit] = useState<WebsiteDefaults>();
  const [inheritEdit, setInheritEdit] = useState<boolean>();
  const [exceptions, setExceptions] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!api.executionPolicy) return;
    const controller = new AbortController();
    setLoading(true);
    void api.executionPolicy(controller.signal).then(value => {
      if (!controller.signal.aborted) {
        setState(value); setEdits({}); setEnabledEdit(undefined); setBlockedEdit(undefined); setDefaultsEdit(undefined); setInheritEdit(undefined); setExceptions({});
      }
    }).catch(() => { if (!controller.signal.aborted) setState(null); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [api, epoch]);

  const onPage = (entry: Entry) => entry.siteId === siteId && entry.pageId === page?.id;
  const pageRestriction = (entry: ExecutionPolicy["denied"][number]) => entry.siteId === siteId && entry.pageId === page?.id && !entry.controlId && !entry.routePrefix;
  const enabled = enabledEdit ?? state?.policy.enabled ?? false;
  const originalBlocked = state?.policy.denied.some(pageRestriction) ?? false;
  const blocked = blockedEdit ?? originalBlocked;
  const defaults = defaultsEdit ?? state?.policy.websites?.find(item => item.siteId === siteId) ?? { siteId, autoApprove: false, navigation: false, inputs: false };
  const pageOverride = state?.policy.pages?.find(item => item.siteId === siteId && item.pageId === page?.id);
  const inherit = inheritEdit ?? !(pageOverride?.autoApprove === false && pageOverride.navigation === false && pageOverride.inputs === false);
  const dirty = inheritEdit !== undefined || !!defaultsEdit || Object.keys(exceptions).length > 0 || Object.keys(edits).length > 0 || enabled !== (state?.policy.enabled ?? false) || blocked !== originalBlocked;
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
  const explicitlyRestricted = (element: InterfaceElement) => exceptions[element.id] ?? !!state?.policy.denied.some(item => item.siteId === siteId && item.pageId === page?.id && item.controlId === element.id);
  const inherited = (element: InterfaceElement, ignoreException = false) => {
    if (!inherit || !element.readable || !eligible(element) || !enabled || blocked || (!ignoreException && explicitlyRestricted(element))) return false;
    const override = state?.policy.pages?.find(item => item.siteId === siteId && item.pageId === page?.id);
    return defaults.navigation && override?.navigation !== false && canNavigate(element) ||
      defaults.inputs && override?.inputs !== false && element.selectors.length > 0 &&
      (element.role === "tab" || element.role === "textbox" && /^(search|filter)(?:\s[\p{L}\p{N} ]{1,50})?$/iu.test(element.label));
  };
  function toggle(element: InterfaceElement, allow: boolean) {
    if (!page || !state?.available) return;
    if (!allow) {
      if (entryFor(element.id)) queue(element, null);
      if (inherited(element)) setExceptions(current => ({ ...current, [element.id]: true }));
      return;
    }
    if (explicitlyRestricted(element)) {
      setExceptions(current => ({ ...current, [element.id]: false }));
      if (inherited(element, true)) {
        if (entryFor(element.id)) queue(element, null);
        return;
      }
    }
    if (!eligible(element)) return;
    const rule = defaultRule(page, element)!;
    const suggestion = element.semantic?.suggestedRisk;
    const risk = suggestion === "high" || suggestion === "critical" ? suggestion
      : rule.operation === "navigate" && !suggestion ? "low" : "unknown";
    queue(element, { siteId, pageId: page.id, risk, rule });
  }
  function markReadable(element: InterfaceElement, readable: boolean) {
    if (!state?.available) return;
    if (!readable) toggle(element, false);
    // Read approval for verified navigation is also explicit navigation
    // authorization. Data entry and mutations still require separate review.
    else if (!defaults.navigation && canNavigate(element) && !entryFor(element.id)) toggle({ ...element, readable: true }, true);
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
    if (!entry) {
      if (staged(element.id) || explicitlyRestricted(element)) return "Restricted";
      // Only the server confirms final execution eligibility; inherited candidates
      // are conditional on live authorization, revision and outcome checks.
      return inherited(element) ? "Conditional" : "Restricted";
    }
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
  const suggestedInputs = (page?.draft.elements ?? []).filter(element => {
    const entry = entryFor(element.id);
    const semantic = element.semantic;
    return entry?.risk === "unknown" && entry.rule.operation === "type" && eligible(element) &&
      !needsReview(element) && !explicitlyRestricted(element) && semantic?.suggestedRisk === "low" &&
      semantic.evidence.kind === "documentation" && page?.active?.elements.some(active =>
        active.id === element.id && active.semantic?.basis === semantic.basis && active.semantic.suggestedRisk === "low");
  });
  function applySuggestedInputs() {
    for (const element of suggestedInputs) update(element, { risk: "low" });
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
    const denied = [...state.policy.denied.filter(entry => !pageRestriction(entry) && !(entry.siteId === siteId && entry.pageId === approved.id && entry.controlId && entry.controlId in exceptions)),
      ...(blocked ? [{ siteId, pageId: approved.id }] : []),
      ...Object.keys(exceptions).filter(id => exceptions[id]).map(controlId => ({ siteId, pageId: approved.id, controlId }))];
    const saved = await api.updateExecutionPolicy(state.revision, { ...state.policy, enabled, controls: next, denied,
      ...(inheritEdit !== undefined && { pages: [...(state.policy.pages ?? []).filter(item => item.siteId !== siteId || item.pageId !== approved.id),
        ...(!inherit ? [{ siteId, pageId: approved.id, autoApprove: false, navigation: false, inputs: false }] : [])] }),
      ...(defaultsEdit && { websites: [...(state.policy.websites ?? []).filter(item => item.siteId !== siteId), defaultsEdit] }) });
    setState(saved); setEdits({}); setEnabledEdit(undefined); setBlockedEdit(undefined); setDefaultsEdit(undefined); setInheritEdit(undefined); setExceptions({});
  }
  return { available: !!state?.available, loading, enabled, blocked, dirty, suggestedInputs, applySuggestedInputs, setEnabled: setEnabledEdit, setBlocked: setBlockedEdit,
    defaults, setDefaults: setDefaultsEdit, inherit, setInherit: setInheritEdit, inherited, explicitlyRestricted, entryFor, eligible, ineligibleReason, toggle, markReadable, update, status, staged, save, canNavigate, needsReview };
}

type Policy = ReturnType<typeof useExecutionPolicy>;
export function ExecutionPageSettings({ policy }: { policy: Policy }) {
  if (!policy.available) return null;
  return <div className="grid gap-2 rounded-lg border bg-card p-3">
    {policy.suggestedInputs.length > 0 && <div className="flex flex-wrap items-center gap-2 text-sm">
      <span>{policy.suggestedInputs.map(element => element.label).join(", ")}</span>
      <Button variant="outline" size="sm" onClick={policy.applySuggestedInputs}>Apply suggested Low risk to these fields</Button>
    </div>}
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Label className="flex items-center gap-2 text-sm font-medium"><Switch checked={policy.enabled} onCheckedChange={policy.setEnabled} />Enable workspace execution</Label>
      <Label className="flex items-center gap-2 text-sm"><Switch checked={policy.blocked} onCheckedChange={policy.setBlocked} />Block execution on this page</Label>
    </div>
    <Label className="flex items-center justify-between gap-3">Use website defaults<Switch checked={policy.inherit} onCheckedChange={policy.setInherit} /></Label>
    <div className="mt-2 grid gap-3 border-t pt-3">
      <h4 className="text-sm font-medium">Website defaults</h4>
      <Label className="flex items-center justify-between gap-3">Automatically approve scans<Switch checked={policy.defaults.autoApprove} onCheckedChange={autoApprove => policy.setDefaults({ ...policy.defaults, autoApprove })} /></Label>
      <Label className="flex items-center justify-between gap-3">Verified navigation<Switch checked={policy.defaults.navigation} onCheckedChange={navigation => policy.setDefaults({ ...policy.defaults, navigation })} /></Label>
      <Label className="flex items-center justify-between gap-3">Search fields and tabs<Switch checked={policy.defaults.inputs} onCheckedChange={inputs => policy.setDefaults({ ...policy.defaults, inputs })} /></Label>
    </div>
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
