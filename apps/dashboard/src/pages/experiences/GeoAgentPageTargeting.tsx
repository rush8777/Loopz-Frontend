import { useEffect, useState } from "react";
import { Button, Input, Label } from "@movcues/ui";
import { interfaceKnowledgeApi, type InterfacePage } from "@/api/interfaceKnowledge";
import { listPages } from "@/api/pages";
import type { PageDefinition, PageRule, PageRuleKind, PageRuleOperator } from "@/types/api";

const field = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const newRule = (): PageRule => ({ id: crypto.randomUUID(), kind: "include", operator: "starts_with", value: "" });
// The runtime matches pathname, query and hash together. Match the URL suffix
// explicitly so a page choice doesn't include neighboring paths.
function interfacePageRules(page: InterfacePage): Omit<PageRule, "id">[] {
  const path = new URL(page.launchUrl).pathname.replace(/\/$/, "") || "/";
  const paths = path === "/" ? [path] : [path, path + "/"];
  return paths.flatMap(value => [
    { kind: "include", operator: "equals", value },
    { kind: "include", operator: "starts_with", value: value + "?" },
    { kind: "include", operator: "starts_with", value: value + "#" },
  ]);
}

const matchesChoice = (rules: PageRule[], choice: Omit<PageRule, "id">[]) =>
  rules.length === choice.length && rules.every((rule, index) => {
    const other = choice[index];
    return rule.kind === other.kind && rule.operator === other.operator && rule.value === other.value;
  });

export function GeoAgentPageTargeting({ orgId, siteId, rules, onChange, editable }: {
  orgId: string; siteId: string; rules: PageRule[]; onChange: (rules: PageRule[]) => void; editable: boolean;
}) {
  const [pages, setPages] = useState<PageDefinition[]>([]);
  const [registeredPages, setRegisteredPages] = useState<InterfacePage[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!editable) return;
    let active = true;
    const controller = new AbortController();
    setFailed(false);
    void listPages(orgId, siteId).then(result => { if (active) setPages(result.pages); }).catch(() => { if (active) setFailed(true); });
    void interfaceKnowledgeApi(orgId, siteId).list(controller.signal)
      .then(result => { if (active) setRegisteredPages(result.filter(page => !page.archived)); })
      .catch(() => {});
    return () => { active = false; controller.abort(); };
  }, [orgId, siteId, editable]);
  const taggedPage = rules.length ? pages.find(page => matchesChoice(rules, page.rules)) : undefined;
  const interfacePage = rules.length ? registeredPages.find(page => matchesChoice(rules, interfacePageRules(page))) : undefined;
  const matched = interfacePage ? "interface:" + interfacePage.id : taggedPage?.id;
  const update = (id: string, patch: Partial<PageRule>) => onChange(rules.map(rule => rule.id === id ? { ...rule, ...patch } : rule));
  return <section className="grid gap-3 border-t pt-4">
    <div><h3 className="text-sm font-semibold">Where should Geo appear?</h3><p className="text-xs text-muted-foreground">Choose a product page or define custom rules.</p></div>
    <Label className="grid gap-1.5">Product page<select className={field} value={rules.length ? matched ?? "custom" : "all"}
      disabled={!editable} onChange={event => {
        const value = event.target.value;
        if (value === "all") onChange([]);
        else if (value === "custom") { if (!rules.length) onChange([newRule()]); }
        else if (value.startsWith("interface:")) {
          const page = registeredPages.find(item => "interface:" + item.id === value);
          if (page) onChange(interfacePageRules(page).map(rule => ({ ...rule, id: crypto.randomUUID() })));
        } else {
          const page = pages.find(item => item.id === value);
          if (page?.rules.length) onChange(page.rules.map(rule => ({ ...rule })));
        }
      }}>
      <option value="all">All pages</option><option value="custom">Custom rules</option>
      {registeredPages.length > 0 && <optgroup label="Interface pages">
        {registeredPages.map(page => <option key={page.id} value={"interface:" + page.id}>
          {page.name} ({new URL(page.launchUrl).pathname}{page.route.includes(":") ? ", sample URL" : ""})
        </option>)}
      </optgroup>}
      {pages.some(page => page.rules.length && page.rules.length <= 30) && <optgroup label="Tagged pages">
        {pages.filter(page => page.rules.length && page.rules.length <= 30).map(page => <option key={page.id} value={page.id}>{page.name}</option>)}
      </optgroup>}
    </select></Label>
    {failed && <p className="text-xs text-muted-foreground">Tagged pages are unavailable. You can still edit custom rules.</p>}
    {rules.length > 0 && <details className="rounded-md border p-3" open={!matched || undefined}><summary className="cursor-pointer text-sm">Page rules ({rules.length})</summary>
      <div className="mt-3 grid gap-3">
        {rules.map((rule, index) => <div key={rule.id} className="grid gap-2 rounded-md border p-2 sm:grid-cols-2">
          <Label className="grid gap-1">Rule {index + 1} type<select className={field} value={rule.kind} onChange={event => update(rule.id, { kind: event.target.value as PageRuleKind })}><option value="include">Include</option><option value="exclude">Exclude</option></select></Label>
          <Label className="grid gap-1">Rule {index + 1} match<select className={field} value={rule.operator} onChange={event => update(rule.id, { operator: event.target.value as PageRuleOperator })}>{(["equals", "starts_with", "ends_with", "contains", "matches_pattern"] as const).map(operator => <option key={operator} value={operator}>{operator.replaceAll("_", " ")}</option>)}</select></Label>
          <Label className="grid gap-1 sm:col-span-2">Page rule {index + 1} path<Input required value={rule.value} onChange={event => update(rule.id, { value: event.target.value })} /></Label>
          <Button className="w-fit" type="button" size="sm" variant="ghost" disabled={rules.length === 1} onClick={() => onChange(rules.filter(item => item.id !== rule.id))}>Remove rule</Button>
        </div>)}
        <Button className="w-fit" type="button" variant="outline" size="sm" disabled={rules.length >= 30} onClick={() => onChange([...rules, newRule()])}>Add custom rule</Button>
      </div>
    </details>}
    {!rules.length && <p className="text-xs text-muted-foreground">Geo can appear across the site, subject to the audience rules below.</p>}
  </section>;
}
