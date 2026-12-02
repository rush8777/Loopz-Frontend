import { useEffect, useState } from "react";
import { Button, Input, Label } from "@movcues/ui";
import { listPages } from "@/api/pages";
import type { PageDefinition, PageRule, PageRuleKind, PageRuleOperator } from "@/types/api";

const field = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";
const newRule = (): PageRule => ({ id: crypto.randomUUID(), kind: "include", operator: "starts_with", value: "" });
export function GeoAgentPageTargeting({ orgId, siteId, rules, onChange, editable }: {
  orgId: string; siteId: string; rules: PageRule[]; onChange: (rules: PageRule[]) => void; editable: boolean;
}) {
  const [pages, setPages] = useState<PageDefinition[]>([]);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!editable) return;
    let active = true;
    setFailed(false);
    void listPages(orgId, siteId).then(result => { if (active) setPages(result.pages); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [orgId, siteId, editable]);
  const matched = rules.length ? pages.find(page => JSON.stringify(page.rules) === JSON.stringify(rules)) : undefined;
  const update = (id: string, patch: Partial<PageRule>) => onChange(rules.map(rule => rule.id === id ? { ...rule, ...patch } : rule));
  return <section className="grid gap-3 border-t pt-4">
    <div><h3 className="text-sm font-semibold">Where should Geo appear?</h3><p className="text-xs text-muted-foreground">Select a tagged page, or configure your own matching rules.</p></div>
    <Label className="grid gap-1.5">Product page<select className={field} value={rules.length ? (matched ? matched.id : "custom") : "all"}
      disabled={!editable} onChange={event => {
        const value = event.target.value;
        if (value === "all") onChange([]);
        else if (value === "custom") { if (!rules.length) onChange([newRule()]); }
        else { const page = pages.find(item => item.id === value); if (page?.rules.length) onChange(page.rules.map(rule => ({ ...rule }))); }
      }}>
      <option value="all">All pages</option><option value="custom">Custom rules</option>
      {pages.filter(page => page.rules.length && page.rules.length <= 30).map(page => <option key={page.id} value={page.id}>{page.name}</option>)}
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
