import { useCallback, useEffect, useRef, useState } from "react";
import { useOutletContext } from "react-router-dom";
import { Alert, Button, Input } from "@movcues/ui";
import { Ellipsis, Redo2, Undo2 } from "lucide-react";
import * as api from "../../api/themes";
import { deleteSavedTemplate, listSavedTemplates, type ExperienceTemplateSummary } from "../../api/experiences";
import { useWorkspace } from "../../auth/WorkspaceContext";
import { NoSiteMessage } from "../../components/settings/SettingsShared";
import type { SettingsSection } from "../../components/settings/SettingsModal";
import { isValidThemeTokens, themeComponentNames } from "../../components/settings/ThemesSettings";
import { themeElementLabels, themeSharedLabels } from "../../types/themes";
import type { ImportedDesign, SavedTheme, SiteThemeResponse, SiteThemeTokens, ThemeComponent, ThemeControl, ThemeEditScope, ThemeElement, ThemePresetId, ThemeProposal, ThemeSelection } from "../../types/themes";
import { ThemeGeo } from "./ThemeGeo";
import { ThemeImport } from "./ThemeImport";
import { ThemePreviewGallery } from "./ThemePreviewGallery";

type Selection = ThemeSelection | { source: "active" };
type Draft = {
  key: number;
  name: string;
  tokens: SiteThemeTokens;
  undo: SiteThemeTokens[];
  redo: SiteThemeTokens[];
  revision: number;
  saved?: SavedTheme;
  importId?: string;
  sourcePresetId?: string;
  sourceFallback?: boolean;
  imported?: ImportedDesign;
};
const builtInNames: Record<ThemePresetId, string> = { minimal: "Editorial", modern: "Glacier", soft: "Botanical", dark: "Midnight" };
export function ThemeStudioPage() {
  const { currentOrg, currentSite } = useWorkspace();
  const openSettings = useOutletContext<(section: SettingsSection) => void>();
  return <div className="min-w-0">
    {currentOrg && currentSite ? <Studio key={`${currentOrg.orgId}:${currentSite.id}`} orgId={currentOrg.orgId} siteId={currentSite.id}
      siteName={currentSite.name} domain={currentSite.domain} canManage={currentOrg.role === "ADMIN" || currentOrg.role === "OWNER"}
      openSites={() => openSettings("sites")}/> : <NoSiteMessage/>}
  </div>;
}

function Studio({ orgId, siteId, siteName, domain, canManage, openSites }: {
  orgId: string; siteId: string; siteName: string; domain: string | null; canManage: boolean; openSites: () => void;
}) {
  const [data, setData] = useState<SiteThemeResponse | null>(null);
  const [saved, setSaved] = useState<SavedTheme[]>([]);
  const [layouts, setLayouts] = useState<ExperienceTemplateSummary[]>([]);
  const [layoutToDelete, setLayoutToDelete] = useState<string | null>(null);
  const [selection, select] = useState<Selection>({ source: "active" });
  const [draft, setDraft] = useState<Draft | null>(null);
  const draftKey = useRef(0);
  const [focus, setFocus] = useState<ThemeComponent[]>([]);
  const [element, selectElement] = useState<ThemeElement>();
  const [shared, selectShared] = useState<ThemeControl>();
  const [mobile, setMobile] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const menu = useRef<HTMLDetailsElement>(null);
  const [chatVersion, resetChat] = useState(0);
  const [proposal, setProposal] = useState<ThemeProposal | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let current = true;
    void Promise.all([api.getSiteTheme(orgId, siteId), api.listSavedThemes(orgId, siteId), listSavedTemplates(orgId, siteId)]).then(([themes, library, templates]) => {
      if (!current) return;
      setData(themes);
      setSaved(library.presets);
      setLayouts(templates.templates);
    }).catch(() => { if (current) setError("Themes couldn’t be loaded for this site."); });
    return () => { current = false; };
  }, [orgId, siteId]);

  const savedTheme = selection.source === "saved" ? saved.find(theme => theme.id === selection.presetId) : undefined;
  const tokens = draft?.tokens ?? (selection.source === "preset" ? data?.builtIn[selection.preset] : savedTheme?.tokens ?? data?.active?.tokens ?? data?.builtIn.modern);
  const selectionValue = selection.source === "active" ? "active" : selection.source === "preset" ? `preset:${selection.preset}` : `saved:${selection.presetId}`;
  const valid = !!draft && isValidThemeTokens(draft.tokens);
  const comparison = proposal?.revision === draft?.revision ? proposal?.tokens : undefined;
  const scope: ThemeEditScope = element && focus[0] ? { widget: focus[0], element }
    : focus.length > 1 ? { widgets: focus } : focus[0] ?? shared ?? "theme";
  const scopeKey = JSON.stringify(scope);
  const changeFocus = useCallback((value: ThemeComponent[]) => {
    setFocus(value);
    selectElement(undefined);
    selectShared(undefined);
    setProposal(null);
  }, []);
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented) changeFocus([]);
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [changeFocus]);

  async function change(work: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try { await work(); setNotice(message); }
    catch (caught) {
      const code = caught instanceof Error ? caught.message : "";
      setError(code === "style_preset_name_exists" ? "A saved theme already uses this name."
        : code === "style_preset_conflict" ? "Someone saved a newer version of this theme. Save your draft as a new theme to keep your edits."
          : "The change couldn’t be saved. Try again.");
    } finally { setBusy(false); }
  }

  function choose(value: string) {
    setConfirmDelete(false);
    setNotice("");
    resetChat(value => value + 1);
    changeFocus([]);
    if (value.startsWith("preset:")) select({ source: "preset", preset: value.slice(7) as ThemePresetId });
    else if (value.startsWith("saved:")) select({ source: "saved", presetId: value.slice(6) });
    else select({ source: "active" });
  }

  function begin(tokens: SiteThemeTokens, name: string, saved?: SavedTheme, importId?: string, imported?: ImportedDesign, sourcePresetId?: string, sourceFallback?: boolean) {
    const key = ++draftKey.current;
    setProposal(null);
    setDraft({ key, name, tokens, saved, importId, imported, sourcePresetId, sourceFallback, undo: [], redo: [], revision: key });
    if (importId && !imported) {
      void api.getImportedDesign(orgId, siteId, importId).then(design => {
        const original = design.status === "ready" ? design.proposal : design.status === "failed"
          ? { tokens: design.fallback, explanation: "Component defaults adapted to the captured styles.", assumptions: [] } : undefined;
        setDraft(current => current?.key === key ? { ...current, imported: original } : current);
      }).catch(() => {});
    }
    return key;
  }

  function startEditing(value: SiteThemeTokens, duplicate = false) {
    if (draft) return draft.revision;
    const name = savedTheme ? duplicate ? `${savedTheme.name.slice(0, 75)} copy` : savedTheme.name
      : selection.source === "preset" ? `${builtInNames[selection.preset]} copy` : "New theme";
    return begin(value, name, !duplicate ? savedTheme : undefined, savedTheme?.sourceCaptureId ?? undefined, savedTheme?.sourceDesign ?? undefined, savedTheme?.id);
  }

  function updateDraft(value: SiteThemeTokens, expectedRevision?: number) {
    setDraft(current => {
      if (!current || expectedRevision !== undefined && current.revision !== expectedRevision) return current;
      return { ...current, tokens: value, undo: [...current.undo.slice(-39), current.tokens], redo: [], revision: current.revision + 1 };
    });
  }

  function moveHistory(direction: "undo" | "redo") {
    setDraft(current => {
      if (!current) return null;
      const tokens = current[direction].at(-1);
      if (!tokens) return current;
      const inverse = direction === "undo" ? "redo" : "undo";
      return { ...current, tokens, [direction]: current[direction].slice(0, -1), [inverse]: [...current[inverse], current.tokens], revision: current.revision + 1 };
    });
  }

  function save(asCopy = false) {
    if (!draft || !valid || !draft.name.trim()) return;
    const existing = asCopy ? undefined : draft.saved;
    const name = asCopy && draft.saved?.name === draft.name.trim() ? `${draft.name.trim().slice(0, 75)} copy` : draft.name.trim();
    void change(async () => {
      const origin = draft.sourcePresetId ? { sourcePresetId: draft.sourcePresetId }
        : { sourceCaptureId: draft.importId, sourceFallback: draft.sourceFallback };
      const { preset } = await api.saveTheme(orgId, siteId, {
        name, tokens: draft.tokens,
        ...(existing ? { expectedUpdatedAt: existing.updatedAt } : origin),
      }, existing?.id);
      setSaved(list => [preset, ...list.filter(theme => theme.id !== preset.id)]);
      select({ source: "saved", presetId: preset.id });
      setDraft(null);
      setProposal(null);
    }, "Theme saved.");
  }

  function activate(source: ThemeSelection | { source: "none" }) {
    void change(async () => {
      const { active } = await api.setDefaultTheme(orgId, siteId, source);
      setData(current => current && { ...current, active });
      select({ source: "active" });
    }, source.source === "none" ? "Site default cleared." : "Site default set for new experiences.");
  }

  function remove() {
    if (!savedTheme) return;
    void change(async () => {
      await api.deleteTheme(orgId, siteId, savedTheme.id);
      setSaved(list => list.filter(theme => theme.id !== savedTheme.id));
      select({ source: "active" });
      setConfirmDelete(false);
    }, "Saved theme deleted.");
  }



  function resetWidget() {
    if (!draft || !focus.length) return;
    const next = { ...draft.tokens, components: { ...draft.tokens.components }, presentations: { ...draft.tokens.presentations } };
    for (const widget of focus) {
      delete next.components[widget];
      delete next.presentations[widget];
    }
    updateDraft(next);
  }

  return <section className="flex min-h-[34rem] flex-col overflow-hidden rounded-2xl border bg-card lg:h-[calc(100dvh-7.5rem)]" aria-label="Theme Studio">
    <header className="flex min-w-0 flex-wrap items-center gap-2 border-b px-3 py-2.5 sm:px-4">
      <h1 className="mr-2 whitespace-nowrap text-sm font-semibold">Theme Studio</h1>
      {data && tokens && <>
        <select aria-label="Theme" className="h-8 max-w-40 rounded-md border bg-background px-2 text-sm" value={selectionValue} disabled={busy || !!draft} onChange={event => choose(event.target.value)}>
          <option value="active">Site default</option>
          <optgroup label="Built-in">{Object.entries(builtInNames).map(([id, name]) => <option key={id} value={`preset:${id}`}>{name}</option>)}</optgroup>
          {!!saved.length && <optgroup label="Saved themes">{saved.map(theme => <option key={theme.id} value={`saved:${theme.id}`}>{theme.name}</option>)}</optgroup>}
        </select>
        {draft && <Input aria-label="Theme name" className="h-8 max-w-40" maxLength={80} value={draft.name} onChange={event => {
          const name = event.target.value;
          setDraft(current => current && { ...current, name });
        }}/>}
        {canManage && <Button size="sm" variant="ghost" aria-expanded={importOpen} onClick={() => setImportOpen(value => !value)}>Import theme</Button>}
        <div className="ml-auto flex flex-wrap items-center gap-1">
          {canManage && <>
            <Button size="sm" variant="ghost" disabled={busy || !draft?.undo.length} onClick={() => moveHistory("undo")} aria-label="Undo"><Undo2/></Button>
            <Button size="sm" variant="ghost" disabled={busy || !draft?.redo.length} onClick={() => moveHistory("redo")} aria-label="Redo"><Redo2/></Button>
          </>}
          <select className="mr-1 h-8 rounded-md border bg-background px-2 text-xs" aria-label="Preview device" value={mobile ? "mobile" : "desktop"} onChange={event => setMobile(event.target.value === "mobile")}>
            <option value="desktop">Desktop</option><option value="mobile">Mobile</option>
          </select>
          {canManage && <>
            <Button size="sm" disabled={busy || !valid || !draft?.name.trim()} onClick={() => save()}>Save theme</Button>
            <details ref={menu} className="relative">
              <summary className="grid size-8 cursor-pointer list-none place-items-center rounded-md hover:bg-muted" aria-label="Theme actions"><Ellipsis className="size-4"/></summary>
              <div className="absolute right-0 z-20 mt-1 grid w-48 rounded-lg border bg-card p-1 shadow-lg" onClick={event => {
                if (event.target instanceof HTMLButtonElement && menu.current) menu.current.open = false;
              }}>
                {!draft && <Button variant="ghost" size="sm" className="justify-start" onClick={() => startEditing(tokens)}>{savedTheme ? "Rename theme" : "New theme"}</Button>}
                {!draft && <Button variant="ghost" size="sm" className="justify-start" onClick={() => startEditing(tokens, true)}>Duplicate theme</Button>}
                {!draft && selection.source !== "active" && <Button variant="ghost" size="sm" className="justify-start" disabled={busy} onClick={() => activate(selection)}>Set as default</Button>}
                {!draft && selection.source === "active" && data.active && <Button variant="ghost" size="sm" className="justify-start" disabled={busy} onClick={() => activate({ source: "none" })}>Clear default</Button>}
                {!draft && savedTheme && <Button variant="ghost" size="sm" className="justify-start text-destructive" onClick={() => setConfirmDelete(true)}>Delete theme</Button>}
                {draft?.saved && <Button variant="ghost" size="sm" className="justify-start" disabled={busy || !valid || !draft.name.trim()} onClick={() => save(true)}>Save as new</Button>}
                {draft?.imported && <Button variant="ghost" size="sm" className="justify-start" disabled={busy} onClick={() => updateDraft(draft.imported!.tokens)}>Restore imported design</Button>}
                {draft && focus.length > 0 && <Button variant="ghost" size="sm" className="justify-start" disabled={busy} onClick={resetWidget}>Reset selected widgets</Button>}
                {draft && <Button variant="ghost" size="sm" className="justify-start" disabled={busy} onClick={() => updateDraft(data.builtIn.modern)}>Reset theme</Button>}
                {draft && <Button variant="ghost" size="sm" className="justify-start" disabled={busy} onClick={() => {
                  setDraft(null); setProposal(null); resetChat(value => value + 1);
                }}>Discard draft</Button>}
              </div>
            </details>
          </>}
        </div>
      </>}
    </header>

    {error && <Alert role="alert" className="border-destructive/25 text-destructive">{error}</Alert>}
    {notice && <p role="status" className="border-b px-4 py-2 text-xs text-muted-foreground">{notice}</p>}
    {!data && !error && <p role="status" className="p-4 text-sm text-muted-foreground">Loading themes…</p>}
    {confirmDelete && !draft && <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm">
      <p>Delete {savedTheme?.name}? Experiences using it keep their saved styles.</p>
      <Button size="sm" variant="destructive" disabled={busy} onClick={remove}>Delete theme</Button>
      <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
    </div>}
    {data && tokens && <div className={`relative grid min-h-0 flex-1 ${canManage ? "lg:grid-cols-[minmax(230px,30%)_minmax(0,1fr)]" : ""}`}>
      {canManage && <>
        <div className="flex min-h-80 min-w-0 flex-col border-b lg:min-h-0 lg:border-r lg:border-b-0">
          <ThemeGeo key={chatVersion} orgId={orgId} siteId={siteId} tokens={tokens} scope={scope} scopeKey={scopeKey}
            scopeLabel={focus.length ? `${focus.map(value => themeComponentNames[value]).join(", ")}${element ? ` · ${themeElementLabels[element]}` : ""}` : shared ? themeSharedLabels[shared] : "Entire theme"}
            clearScope={focus.length || shared ? () => changeFocus([]) : undefined}
            selectShared={!focus.length && !shared ? value => { selectShared(value); setProposal(null); } : undefined}
            revision={draft?.revision} startDraft={() => startEditing(tokens)} disabled={busy || !isValidThemeTokens(tokens)}
            onApply={value => updateDraft(value.tokens, value.revision)} onCompare={setProposal}/>
        </div>
        <div hidden={!importOpen} className="absolute inset-x-2 top-2 z-10 max-w-md rounded-xl border bg-card shadow-lg sm:left-3">
          <ThemeImport orgId={orgId} siteId={siteId} domain={domain} resumableId={data.candidate?.captureId} hasDraft={!!draft} openSites={openSites}
            onReview={(captureId, imported, replaceDraft, fallback) => {
              if (busy || draft && !replaceDraft) return false;
              begin(imported.tokens, `${siteName.slice(0, 65)} theme`, undefined, captureId, imported, undefined, fallback);
              changeFocus([]);
              setImportOpen(false);
              resetChat(value => value + 1);
              setNotice(imported.explanation);
              return true;
            }}/>
        </div>
      </>}
      <ThemePreviewGallery orgId={orgId} siteId={siteId} tokens={comparison ?? tokens} focus={focus} setFocus={changeFocus} selectElement={value => { selectElement(value); setProposal(null); }} mobile={mobile} comparing={!!comparison}/>
    </div>}
    {data && <details className="max-h-48 overflow-auto border-t bg-card px-4 py-2">
      <summary className="cursor-pointer text-xs text-muted-foreground">Saved experience templates</summary>
      {layouts.length ? <ul className="mt-2 divide-y">{layouts.map(layout => <li key={layout.id} className="flex items-center justify-between gap-2 py-2 text-sm">
        <span>{layout.name}</span>
        {canManage && (layoutToDelete === layout.id ? <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={() => setLayoutToDelete(null)}>Cancel</Button>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void change(async () => {
            await deleteSavedTemplate(orgId, siteId, layout.id);
            setLayouts(items => items.filter(item => item.id !== layout.id));
            setLayoutToDelete(null);
          }, "Template deleted.")}>Delete template</Button>
        </div> : <Button size="sm" variant="ghost" onClick={() => setLayoutToDelete(layout.id)} aria-label={`Delete template ${layout.name}`}>Delete</Button>)}
      </li>)}</ul> : <p className="py-2 text-xs text-muted-foreground">Save an experience as a template to reuse its layout.</p>}
    </details>}
  </section>;
}
