import { useEffect, useMemo, useState } from "react";
import { Button, Label, Switch } from "@movcues/ui";
import { interfaceKnowledgeApi, type ExecutionPolicy, type ExecutionPolicyState, type WebsiteDefaults, type ExecutionRule, type InterfaceElement, type InterfacePage, type InterfacePageDetails } from "@/api/interfaceKnowledge";

type PageAccess = "exclude" | "read" | "execute";
type Api = ReturnType<typeof interfaceKnowledgeApi>;
type Entry = ExecutionPolicy["controls"][number];
type Edit = { entry: Entry | null; basis?: string };
function defaultRule(page: InterfacePageDetails, target: InterfaceElement): ExecutionRule | undefined {
  if (!target.readable || !target.label.trim()) return;
  const input = target.role === "textbox" || target.role === "checkbox" || target.role === "combobox" || target.role === "button";
  if (!target.selectors.length && (!input || target.semantic?.suggestedRisk !== "low")) return;
  if (input && target.semantic?.suggestedRisk !== "low" && !(
    target.role === "textbox" && !target.semantic?.suggestedRisk && /^(search|filter)(?:\s[\p{L}\p{N} ]{1,50})?$/iu.test(target.label)
  )) return;
  const base = { page: page.route, targetId: target.id, interfaceRevision: page.revision ?? "", allowedValues: [] };
  if (target.role === "link" && target.destination && (!target.semantic?.suggestedRisk || target.semantic.suggestedRisk === "low")) return { ...base, operation: "navigate" };
  if (target.role === "textbox") return { ...base, operation: "type", valuePolicy: "visitor_text", inputName: target.label };
  if (target.role === "checkbox") return { ...base, operation: "select", valuePolicy: "visitor_checkbox", inputName: target.label };
  if (target.role === "button" && page.draft.elements.filter(item => item.role === "button" && item.label === target.label).length === 1 &&
    page.draft.elements.some(item => item.readable && item.parentLabel === target.label && item.id !== target.id)) {
    return { ...base, operation: "click" };
  }
  if (target.role === "combobox") {
    const elements = page.draft.elements;
    if (elements.filter(item => item.role === "combobox" && item.label === target.label).length !== 1) return;
    const allowedValues = elements.filter(item => item.role === "option" && item.parentLabel === target.label &&
      item.readable && item.semantic?.suggestedRisk === "low").map(item => item.label);
    if (!allowedValues.length || allowedValues.length > 12 || new Set(allowedValues.map(value => value.toLowerCase())).size !== allowedValues.length) return;
    return { ...base, operation: "select", valuePolicy: "visitor_choice", inputName: target.label, allowedValues };
  }
}

// Authorization must be bound to the actual element reviewed in this edit session.
const normalize = (value: string) => value.normalize("NFKC").replace(/\s+/g, " ").trim();
const basis = (element: InterfaceElement) => JSON.stringify([element.id, normalize(element.label), element.role, normalize(element.description),
  element.selectors, element.destination, normalize(element.parentLabel ?? ""), normalize(element.container ?? ""), normalize(element.region ?? ""), element.readable, element.semantic?.basis, element.semantic?.suggestedRisk]);

export function useExecutionPolicy(api: Api, siteId: string, page: InterfacePageDetails | null, destinations: InterfacePage[], epoch: number) {
  const [state, setState] = useState<ExecutionPolicyState | null>(null);
  const [loading, setLoading] = useState(!!api.executionPolicy);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [enabledEdit, setEnabledEdit] = useState<boolean | undefined>();
  const [blockedEdit, setBlockedEdit] = useState<boolean | undefined>();
  const [defaultsEdit, setDefaultsEdit] = useState<WebsiteDefaults>();
  const [accessEdit, setAccessEdit] = useState<PageAccess>();
  const [exceptions, setExceptions] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!api.executionPolicy) return;
    const controller = new AbortController();
    setLoading(true);
    void api.executionPolicy(controller.signal).then(value => {
      if (!controller.signal.aborted) {
        setState(value); setEdits({}); setEnabledEdit(undefined); setBlockedEdit(undefined); setDefaultsEdit(undefined); setAccessEdit(undefined); setExceptions({});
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
  const websiteExecution = defaults.navigation && pageOverride?.navigation !== false || defaults.inputs && pageOverride?.inputs !== false;
  const pageAccess = accessEdit ?? (page?.enabled === false ? "exclude" : blocked || !enabled ? "read" :
    pageOverride?.access ?? (websiteExecution ? "execute" : "read"));
  const explicitDefault = accessEdit ?? pageOverride?.access;
  const scope = page?.route.slice(0, page.route.lastIndexOf("/") + 1) ?? "";
  const canExplore = scope !== "/" && /^\/(?:[a-z][a-z-]{0,29}\/)+$/i.test(scope);
  const navigationMode = defaults.navigationMode ?? "verified";
  const setPageAccess = (value: PageAccess) => {
    setAccessEdit(value);
    if (value === "execute") setBlockedEdit(false);
  };
  const dirty = accessEdit !== undefined || !!defaultsEdit || Object.keys(exceptions).length > 0 || Object.keys(edits).length > 0 || enabled !== (state?.policy.enabled ?? false) || blocked !== originalBlocked;
  const existing = (id: string) => state?.policy.controls.find(entry => onPage(entry) && entry.rule.targetId === id);
  const entryFor = (id: string) => id in edits ? edits[id].entry ?? undefined : existing(id);
  const staged = (id: string) => id in edits;
  const canExploreLink = (element: InterfaceElement) => (explicitDefault === "execute" || !explicitDefault && defaults.navigation && pageOverride?.navigation !== false) && canExplore && navigationMode !== "verified" &&
    element.role === "link" && !element.destination && !!element.selectors.length && !!element.description.trim() &&
    (!element.semantic || element.semantic.suggestedRisk === "low");
  const canNavigate = (element: InterfaceElement) => canExploreLink(element) || element.role === "link" && !!element.destination &&
    !!destinations.find(destination => destination.route === element.destination && destination.id !== page?.id && destination.enabled && !destination.archived && destination.revision && destination.liveEnabled);
  const eligible = (element: InterfaceElement) => !!page && (canExploreLink(element) || !!defaultRule(page, element)) &&
    (element.role !== "link" || canNavigate(element));
  function ineligibleReason(element: InterfaceElement) {
    if (!element.label.trim()) return "Missing label";
    if (!element.selectors.length && !eligible(element)) return "Target not resolved";
    if (element.role === "link" && !canNavigate(element)) return "Verified destination required";
    if (!eligible(element)) return "Manual interaction only";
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
    if (pageAccess === "exclude" || !element.readable || (element.role !== "tab" && !eligible(element)) || !enabled || blocked || (!ignoreException && explicitlyRestricted(element))) return false;
    if (explicitDefault) return explicitDefault === "execute" &&
      (element.role === "tab" ? !!element.selectors.length && (!element.semantic?.suggestedRisk || element.semantic.suggestedRisk === "low") : eligible(element));
    const override = pageOverride;
    return defaults.navigation && override?.navigation !== false && canNavigate(element) ||
      defaults.inputs && override?.inputs !== false && element.selectors.length > 0 &&
      (element.role === "tab" || element.role === "textbox" && /^(search|filter)(?:\s[\p{L}\p{N} ]{1,50})?$/iu.test(element.label));
  };
  function toggle(element: InterfaceElement, allow: boolean) {
    if (!page || !state?.available) return;
    if (!allow) {
      if (entryFor(element.id)) queue(element, null);
      if (inherited(element, true) || existing(element.id) && eligible(element)) setExceptions(current => ({ ...current, [element.id]: true }));
      return;
    }
    if (explicitlyRestricted(element) || inherited(element, true)) {
      setExceptions(current => ({ ...current, [element.id]: false }));
    }
    if (inherited(element, true)) {
      if (entryFor(element.id)) queue(element, null);
      return;
    }
    if (!eligible(element)) return;
    const rule = defaultRule(page, element)!;
    queue(element, { siteId, pageId: page.id, risk: "low", rule,
      ...((!element.selectors.length || element.role === "combobox" || element.role === "button") && { liveMatch: true as const }) });
  }
  function markReadable(element: InterfaceElement, readable: boolean) {
    if (!state?.available) return;
    if (!readable) {
      if (entryFor(element.id)) queue(element, null);
      return;
    }
    toggle({ ...element, readable: true }, false);
  }
  const needsReview = (element: InterfaceElement) => {
    const entry = entryFor(element.id);
    return !!entry && (staged(element.id) ? edits[element.id].basis !== basis(element) : entry.rule.interfaceRevision !== page?.revision || !page?.active?.elements.some(target => target.id === element.id && basis(target) === basis(element)));
  };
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
    if (!enabled || blocked || restricted || pageAccess === "exclude") return "Execution disabled";
    if (needsReview(element)) return "Review changed control";
    if (!page?.draft.liveEnabled) return "Unavailable";
    if (!["low", "moderate"].includes(entry.risk)) return "Manual only";
    return staged(element.id) ? "Pending approval" : page?.status === "ready" ? "Permitted" : "Unavailable";
  }
  async function saveWebsite() {
    if (!state?.available || !defaultsEdit) return;
    const saved = await api.updateExecutionPolicy(state.revision, { ...state.policy,
      websites: [...(state.policy.websites ?? []).filter(item => item.siteId !== siteId),
        { ...defaultsEdit, navigationMode: defaultsEdit.navigationMode ?? "verified" }] });
    setState(saved);
    setDefaultsEdit(undefined);
  }
  async function save(approved: InterfacePageDetails) {
    if (!state?.available || accessEdit === "exclude") return;
    const next = state.policy.controls.filter(entry => !onPage(entry) || !(entry.rule.targetId in edits)).map(entry => {
      if (!onPage(entry) || !approved.revision || entry.rule.interfaceRevision !== page?.revision ||
        approved.revision === page.revision || approved.route !== page.route) return entry;
      const before = page.active?.elements.find(item => item.id === entry.rule.targetId);
      const after = approved.active?.elements.find(item => item.id === entry.rule.targetId);
      if (!before || !after?.readable || basis(before) !== basis(after)) return entry;
      return { ...entry, rule: { ...entry.rule, interfaceRevision: approved.revision } };
    });
    if (!dirty && next.every((entry, index) => entry === state.policy.controls[index])) return;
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
      ...(accessEdit && { pages: [...(state.policy.pages ?? []).filter(item => item.siteId !== siteId || item.pageId !== approved.id),
        { ...pageOverride, siteId, pageId: approved.id, access: accessEdit }] }),
    });
    setState(saved); setEdits({}); setEnabledEdit(undefined); setBlockedEdit(undefined); setDefaultsEdit(undefined); setAccessEdit(undefined); setExceptions({});
  }
  return { available: !!state?.available, loading, enabled, blocked, dirty, setEnabled: setEnabledEdit, setBlocked: setBlockedEdit,
    defaults, setDefaults: setDefaultsEdit, saveWebsite, pageAccess, setPageAccess, usingWebsiteDefaults: !explicitDefault && websiteExecution,

    excluding: accessEdit === "exclude", changingAccess: !!accessEdit, inherited, explicitlyRestricted, entryFor, eligible, ineligibleReason, toggle, markReadable, status, staged, save, canNavigate, needsReview };
}

type Policy = ReturnType<typeof useExecutionPolicy>;
export function ExecutionPageSettings({ policy }: { policy: Policy }) {
  if (!policy.available) return null;
  return <div className="grid gap-2 rounded-lg border bg-card p-3">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Label className="flex items-center gap-2 text-sm font-medium"><Switch checked={policy.enabled} onCheckedChange={policy.setEnabled} />Enable workspace execution</Label>
      <Label className="flex items-center gap-2 text-sm"><Switch checked={policy.blocked} onCheckedChange={policy.setBlocked} />Block execution on this page</Label>
    </div>
  </div>;
}

export function WebsiteExecutionSettings({ orgId, siteId }: { orgId: string; siteId: string }) {
  const api = useMemo(() => interfaceKnowledgeApi(orgId, siteId), [orgId, siteId]);
  const policy = useExecutionPolicy(api, siteId, null, [], 0);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  if (policy.loading) return <p role="status">Loading website defaults…</p>;
  if (!policy.available) return null;
  return <fieldset disabled={saving} className="grid gap-3 border-t pt-4">
      <h4 className="text-sm font-medium">Website defaults</h4>
      <Label className="flex items-center justify-between gap-3">Automatically approve scans<Switch checked={policy.defaults.autoApprove} onCheckedChange={autoApprove => policy.setDefaults({ ...policy.defaults, autoApprove })} /></Label>
      <Label className="flex items-center justify-between gap-3">Verified navigation<Switch checked={policy.defaults.navigation} onCheckedChange={navigation => policy.setDefaults({ ...policy.defaults, navigation })} /></Label>
      <Label className="flex items-center justify-between gap-3">Search fields and tabs<Switch checked={policy.defaults.inputs} onCheckedChange={inputs => policy.setDefaults({ ...policy.defaults, inputs })} /></Label>
      <Label className="grid gap-1.5">Unregistered links
        <select className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          value={policy.defaults.navigationMode ?? "verified"}
          onChange={event => policy.setDefaults({ ...policy.defaults, navigationMode: event.target.value as WebsiteDefaults["navigationMode"] })}>
          <option value="verified">Verified only</option><option value="explore">Explore safely</option><option value="ask">Ask first</option>
        </select>
      </Label>
      <p className="text-xs text-muted-foreground">Applies to approved links on eligible pages within the same section. Geo stops at the unregistered page.</p>
      <div className="flex items-center gap-3">
        <Button type="button" disabled={!policy.dirty} onClick={async () => {
          setSaving(true);
          setNotice("");
          try { await policy.saveWebsite(); setNotice("Website defaults saved."); }
          catch { setNotice("Could not save website defaults. Reload the settings and try again."); }
          finally { setSaving(false); }
        }}>Save website defaults</Button>
        {notice && (!policy.dirty || notice.startsWith("Could not")) && <span role="status">{notice}</span>}
      </div>
    </fieldset>;
}
