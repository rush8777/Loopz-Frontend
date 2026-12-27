import { Checkbox, Switch } from "@movcues/ui";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useMatch, useSearchParams } from "react-router-dom";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Input, Label, Textarea } from "@movcues/ui";
import { ArrowLeft, Check, ChevronDown, ExternalLink, LayoutTemplate, MoreHorizontal, Plus, ScanLine, Search } from "lucide-react";
import { agentSkills, type AgentSkill } from "@/api/agentSkills";
import { elementCategories, elementRoles, interfaceKnowledgeApi, type InterfaceDefinition, type InterfaceElement, type InterfacePage, type InterfacePageDetails, type TaggedInterfacePage } from "@/api/interfaceKnowledge";
import { useWorkspace } from "@/auth/WorkspaceContext";
import { EmptyState } from "@/components/EmptyState";
import { PageHeader } from "@/components/PageHeader";
import { ErrorNotice } from "@/components/PageSurface";
import { ExecutionElementSettings, ExecutionPolicyInline, useExecutionPolicy } from "./ExecutionPolicySettings";
import { KnowledgeTabs } from "./KnowledgeTabs";

const root = "/knowledge/interface";
const labels = { ready: "Ready", draft: "Draft", outdated: "Rescan suggested", disabled: "Disabled", archived: "Archived" };
const field = "rounded-md border bg-background px-3 py-2 text-sm";
const message = (error: unknown) => error instanceof Error && error.message === "interface_conflict" ? "This page was updated elsewhere. Reload before editing." :
  error instanceof Error && error.message === "invalid_interface_page_url" ? "Use a URL on this site without query parameters or fragments. Its path must match the route rule." :
  error instanceof Error && error.message === "interface_route_conflict" ? "This route overlaps another registered page, or the site has reached its page limit." :
  "Couldn’t save or load interface knowledge. Check the fields and try again.";
const scanned = (value: string | null) => value ? new Date(value).toLocaleDateString() : "Awaiting scan";
type Api = ReturnType<typeof interfaceKnowledgeApi>;

export function InterfaceKnowledgePage({ embedded = false }: { embedded?: boolean }) {
  const { currentOrg, currentSite } = useWorkspace();
  const pageId = useMatch("/knowledge/interface/:pageId")?.params.pageId;
  if (!currentOrg || !currentSite) return <EmptyState title="Choose a site" description="Select a site to manage its knowledge." />;
  if (!["OWNER", "ADMIN"].includes(currentOrg.role)) return <EmptyState title="Administrator access required" description="Ask a workspace administrator to manage this site’s knowledge." />;
  return <SiteInterface key={`${currentOrg.orgId}/${currentSite.id}/${pageId ?? ""}`} orgId={currentOrg.orgId} siteId={currentSite.id} pageId={pageId} embedded={embedded} />;
}

function SiteInterface({ orgId, siteId, pageId, embedded }: { orgId: string; siteId: string; pageId?: string; embedded: boolean }) {
  const api = useMemo(() => interfaceKnowledgeApi(orgId, siteId), [orgId, siteId]);
  return pageId ? <PageDetail api={api} orgId={orgId} siteId={siteId} pageId={pageId} /> : <Overview api={api} embedded={embedded} />;
}

function Overview({ api, embedded }: { api: Api; embedded: boolean }) {
  const [rows, setRows] = useState<InterfacePage[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [retry, setRetry] = useState(0);
  const navigate = useNavigate();
  useEffect(() => {
    const controller = new AbortController();
    void api.list(controller.signal).then(value => { if (!controller.signal.aborted) setRows(value); })
      .catch(failure => { if (!controller.signal.aborted) setError(message(failure)); });
    return () => controller.abort();
  }, [api, retry]);
  const results = rows?.filter(page => `${page.name} ${page.route}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    {!embedded &&
      <PageHeader section="Workspace" title="Knowledge" description="Manage the sources and product interfaces Geo Agent can use."
        actions={<Button onClick={() => setOpen(true)}><Plus />Scan page</Button>} />}
    <KnowledgeTabs />
    {embedded && <div className="mb-4 flex justify-end"><Button onClick={() => setOpen(true)}><Plus />Scan page</Button></div>}
    <div className="relative mb-4 max-w-md"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" aria-hidden />
      <Input className="pl-9" aria-label="Search interface pages" placeholder="Search pages" value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    {error ? <ErrorNotice>{error} <Button variant="ghost" size="sm" onClick={() => { setError(""); setRetry(value => value + 1); }}>Retry</Button></ErrorNotice> :
      !results ? <p role="status">Loading pages…</p> :
      !results.length ? <EmptyState title={rows?.length ? "No matching pages" : "Add your first interface page"}
        description={rows?.length ? "Try a page name or route." : "Register a page and review the controls Geo can explain."} /> :
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {results.map(page => <article key={page.id} className="min-w-0 rounded-xl border bg-card p-4">
          <div className="mb-4 grid h-16 place-items-center rounded-md bg-muted/60"><LayoutTemplate aria-hidden className="size-6 text-muted-foreground" /></div>
          <Link className="font-semibold hover:underline" to={`${root}/${page.id}`}>{page.name}</Link>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">{page.route}</p>
          <p className="mt-3 text-sm text-muted-foreground">{labels[page.status]} · {page.elementCount} elements</p>
          <LiveAccessControl api={api} page={page} />
        </article>)}
      </div>}
    {open && <AddPage api={api} close={() => setOpen(false)} onAdded={page => navigate(`${root}/${page.id}`)} />}
  </>;
}

function LiveAccessControl({ api, page }: { api: Api; page: InterfacePage }) {
  const [details, setDetails] = useState<InterfacePageDetails | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void api.load(page.id, controller.signal).then(value => { if (!controller.signal.aborted) setDetails(value); })
      .catch(() => { if (!controller.signal.aborted) setError("Could not load screen access."); });
    return () => controller.abort();
  }, [api, page.id]);
  async function change(value: boolean) {
    if (!details) return;
    setBusy(true); setError("");
    try {
      const clean = details.active && JSON.stringify(details.active) === JSON.stringify(details.draft);
      const saved = await api.update(page.id, { version: details.version, draft: { ...details.draft, liveEnabled: value } });
      setDetails(saved);
      if (clean) setDetails(await api.approve(page.id, saved.version));
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  }
  return <div className="mt-4 border-t pt-3">
    <Label className="flex items-center justify-between gap-3 text-sm">Live screen access
      <Switch aria-label={`Offer live screen access for ${page.name}`} checked={details?.draft.liveEnabled ?? false}
        disabled={!details || busy || page.archived} onCheckedChange={value => void change(value)} />
    </Label>
    {details && details.draft.liveEnabled !== (details.active?.liveEnabled ?? false) &&
      <p className="mt-1 text-xs text-muted-foreground">Pending approval. <Link className="underline" to={`${root}/${page.id}`}>Review page</Link></p>}
    {error && <p role="alert" className="mt-1 text-xs text-destructive">{error}</p>}
  </div>;
}

function AddPage({ api, close, onAdded }: { api: Api; close: () => void; onAdded: (page: InterfacePage) => void }) {
  const [state, setState] = useState({ name: "", url: "", route: "", description: "", mode: "curated" as InterfaceDefinition["mode"] });
  const [tagged, setTagged] = useState<TaggedInterfacePage[] | null>(null);
  const [tagError, setTagError] = useState(false);
  const [tagId, setTagId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const selected = tagged?.find(page => page.id === tagId);
  useEffect(() => {
    const controller = new AbortController();
    void api.taggedPages(controller.signal)
      .then(pages => { if (!controller.signal.aborted) setTagged(pages); })
      .catch(() => { if (!controller.signal.aborted) setTagError(true); });
    return () => controller.abort();
  }, [api]);
  function selectTag(id: string) {
    const page = tagged?.find(item => item.id === id);
    setTagId(id);
    setError("");
    // Copy the API's validated sample into editable fields. Clear the old URL and
    // route when switching to a tag without a sample so the values cannot mix.
    setState(value => ({ ...value, name: page?.name.slice(0, 100) ?? "", url: page?.sample?.url ?? "", route: page?.sample?.route ?? "" }));
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try { onAdded(await api.create(state)); }
    catch (failure) {
      const url = URL.parse(state.url);
      setError(failure instanceof Error && failure.message === "invalid_interface_page_url" && url && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        ? "For a local URL, the connected site and the backend's INTERFACE_DEV_ORIGIN must use the same exact origin, including hostname and port. Use development mode and a URL without query parameters or fragments; any approved route must match its path."
        : message(failure));
    }
    finally { setSaving(false); }
  }
  return <Dialog open onOpenChange={value => { if (!value) close(); }}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto p-0">
      <DialogHeader className="border-b px-5 py-4 pr-12"><DialogTitle className="text-[17px] tracking-[-0.01em]">Scan a product page</DialogTitle><DialogDescription className="text-[13px] leading-5">Choose a tagged page or enter a sample URL. Review discovered controls before Geo can use them.</DialogDescription></DialogHeader>
      <form className="grid gap-4 p-5" onSubmit={save}>
        {!!tagged?.length && <Label className="grid gap-1">Tagged page
          <select className={field} disabled={saving} value={tagId} onChange={event => selectTag(event.target.value)}>
            <option value="">Enter details manually</option>
            {tagged.map(page => <option key={page.id} value={page.id}>{page.name}</option>)}
          </select>
        </Label>}
        {tagError && <p role="status" className="text-sm text-muted-foreground">Couldn’t load tagged pages. You can still enter the page details.</p>}
        {!tagged && !tagError && <p role="status" className="text-sm text-muted-foreground">Loading tagged pages…</p>}
        {selected && !selected.sample && <p role="status" className="text-sm text-muted-foreground">This tag has no matching URL that can be used for an interface page. Enter an example URL.</p>}
        <Label className="grid gap-1">Page name<Input required maxLength={100} value={state.name} onChange={event => setState({ ...state, name: event.target.value })} /></Label>
        <Label className="grid gap-1">Application URL<Input required type="url" value={state.url} onChange={event => setState({ ...state, url: event.target.value })} /></Label>
        <details className="rounded-md border p-3" open={!selected?.sample || undefined}><summary className="cursor-pointer text-sm font-medium">Advanced page settings</summary><div className="mt-3 grid gap-3">
        <div><Label className="grid gap-1">Approved route<Input placeholder="/projects/:projectId" value={state.route} onChange={event => setState({ ...state, route: event.target.value })} /></Label><p className="mt-1 text-xs text-muted-foreground">Optional. If blank, the exact URL path is used. Add parameters to match multiple pages.</p></div>
        <Label className="grid gap-1">Description<Textarea maxLength={360} value={state.description} onChange={event => setState({ ...state, description: event.target.value })} /></Label>
        <Label className="grid gap-1">Learning mode<select className={field} value={state.mode} onChange={event => setState({ ...state, mode: event.target.value as InterfaceDefinition["mode"] })}>
          <option value="curated">Scan and curate</option><option value="live">Read live</option>
        </select></Label>
        </div></details>
        {error && <ErrorNotice>{error}</ErrorNotice>}
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button type="submit" disabled={saving}>Continue to scanner</Button></div>
      </form>
    </DialogContent>
  </Dialog>;
}

function PageDetail({ api, orgId, siteId, pageId }: { api: Api; orgId: string; siteId: string; pageId: string }) {
  const [page, setPage] = useState<InterfacePageDetails | null>(null);
  const [draft, setDraft] = useState<InterfaceDefinition | null>(null);
  const [destinations, setDestinations] = useState<InterfacePage[]>([]);
  const [destinationsLoaded, setDestinationsLoaded] = useState(false);
  const [destinationsPending, setDestinationsPending] = useState(true);
  const [skills, setSkills] = useState<AgentSkill[]>([]);
  const [issue, setIssue] = useState("");
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [launchUrl, setLaunchUrl] = useState("");
  const [awaitingScan, setAwaitingScan] = useState(false);
  const [search, setSearch] = useState("");
  const [elementFilter, setElementFilter] = useState("all");
  const [selectedElements, setSelectedElements] = useState<string[]>([]);
  const [selectingElements, setSelectingElements] = useState(false);
  const [editingElement, setEditingElement] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState<string[]>([]);
  const [params, setParams] = useSearchParams();
  const selectedTab = params.get("tab");
  const tab = selectedTab === "skills" || selectedTab === "details" ? selectedTab : "interface";
  const navigate = useNavigate();
  const policy = useExecutionPolicy(api, siteId, page, destinations, epoch);
  useEffect(() => {
    const controller = new AbortController();
    void api.load(pageId, controller.signal).then(value => {
      if (!controller.signal.aborted) { setPage(value); setDraft(value.draft); setUncertain([]); }
    }).catch(failure => { if (!controller.signal.aborted) setIssue(message(failure)); });
    void agentSkills(orgId, siteId).list(controller.signal).then(({ skills: items }) => {
      if (!controller.signal.aborted) setSkills(items);
    }).catch(() => {});
    return () => controller.abort();
  }, [api, epoch, orgId, siteId, pageId]);
  useEffect(() => {
    if (tab !== "interface") return;
    const controller = new AbortController();
    setDestinationsPending(true);
    void api.list(controller.signal).then(items => {
      if (!controller.signal.aborted) { setDestinations(items); setDestinationsLoaded(true); }
    }).catch(() => { if (!controller.signal.aborted) setDestinationsLoaded(false); }).finally(() => { if (!controller.signal.aborted) setDestinationsPending(false); });
    return () => controller.abort();
  }, [api, epoch, tab]);
  async function apply(action: () => Promise<void>) {
    setIssue(""); setNotice(""); setPending(true);
    try { await action(); } catch (error) { setIssue(message(error)); }
    finally { setPending(false); }
  }
  function adopt(value: InterfacePageDetails) { setPage(value); setDraft(value.draft); setSelectedElements([]); }
  const readPending = policy.loading || (policy.available && destinationsPending);
  function changeElement(id: string, patch: Partial<InterfaceElement>) {
    const current = draft?.elements.find(element => element.id === id);
    if (current && patch.readable !== undefined) policy.markReadable(current, patch.readable);
    setDraft(value => value && ({ ...value, elements: value.elements.map(element => element.id === id
      ? { ...element, ...patch, ...(patch.description !== undefined && patch.description !== element.description && { semantic: undefined }) }
      : element) }));
    if (patch.description !== undefined) setUncertain(value => value.filter(candidate => candidate !== id));
  }
  const activeById = new Map(page?.active?.elements.map(element => [element.id, element]));
  const filtered = draft?.elements.filter(element => {
    if (!`${element.label} ${element.description}`.toLowerCase().includes(search.toLowerCase())) return false;
    const active = activeById.get(element.id);
    if (elementFilter === "review") return !active || active.readable !== element.readable;
    if (elementFilter === "excluded") return !element.readable;
    if (elementFilter === "changed") {
      if (!active) return true;
      const { lastObservedAt: _draftObserved, ...candidate } = element;
      const { lastObservedAt: _activeObserved, ...previous } = active;
      return JSON.stringify(candidate) !== JSON.stringify(previous);
    }
    return true;
  }) ?? [];
  function setBulkReadability(readable: boolean) {
    const selected = new Set(selectedElements);
    for (const element of draft?.elements ?? []) if (selected.has(element.id) && element.label.trim()) policy.markReadable(element, readable);
    setDraft(value => value && ({ ...value, elements: value.elements.map(element =>
      selected.has(element.id) && element.label.trim() ? { ...element, readable } : element) }));
    setSelectedElements([]);
    setSelectingElements(false);
  }
  const dirty = page && draft && JSON.stringify(page.draft) !== JSON.stringify(draft);
  const eligible = page?.enrichmentCandidates ?? [];
  const enrichmentIds = (selectedElements.length ? eligible.filter(id => selectedElements.includes(id)) : eligible)
    .filter(id => !uncertain.includes(id)).slice(0, 8);
  useEffect(() => {
    if (!awaitingScan || dirty || policy.dirty || pending) return;
    const controller = new AbortController();
    const refresh = () => {
      void api.load(pageId, controller.signal).then(value => {
        if (!controller.signal.aborted && value.version > (page?.version ?? 0)) {
          setPage(value); setDraft(value.draft); setSelectedElements([]); setUncertain([]); setAwaitingScan(false); setLaunchUrl("");
          setNotice("Scan changes ready for review.");
        }
      }).catch(() => {});
    };
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.removeEventListener("focus", refresh); };
  }, [api, pageId, page?.version, awaitingScan, dirty, policy.dirty, pending]);

  async function openScanner() {
    if (!page || dirty || policy.dirty || pending) return;
    // Open during the user gesture, then navigate only to the server-issued editor URL.
    // A blocked popup falls back to an explicit secure link.
    let popup: Window | null = null;
    try { popup = window.open("about:blank", "_blank"); } catch { /* use secure link fallback */ }
    if (popup) popup.opener = null;
    await apply(async () => {
      try {
        const { launchUrl: url } = await api.scan(pageId);
        setAwaitingScan(true);
        if (popup && !popup.closed) {
          try { popup.location.replace(url); setLaunchUrl(""); }
          catch { popup.close(); setLaunchUrl(url); }
        } else setLaunchUrl(url);
      } catch (error) { popup?.close(); throw error; }
    });
  }
  function refreshReview() {
    setIssue("");
    setLaunchUrl("");
    setAwaitingScan(false);
    setSelectedElements([]);
    setEpoch(value => value + 1);
  }

  async function publishInterface() {
    if (!page || !draft) return;
    const saved = dirty ? await api.update(pageId, { version: page.version, draft }) : page;
    adopt(saved);
    const needsApproval = !saved.active || JSON.stringify(saved.active) !== JSON.stringify(saved.draft);
    const approved = needsApproval ? await api.approve(pageId, saved.version) : saved;
    adopt(approved);
    const enabledPage = approved.enabled ? approved : await api.update(pageId, { version: approved.version, enabled: true });
    if (!approved.enabled) adopt(enabledPage);
    if (policy.dirty) {
      try { await policy.save(enabledPage); }
      catch (error) { setIssue("Interface is approved, but execution permissions were not saved. " + (error instanceof Error ? error.message : "Retry after reviewing the page.")); return; }
    }
    setNotice(!page.active || !page.enabled ? "Geo can use this page’s approved interface." : "Changes approved.");
  }

  const status = issue ? <ErrorNotice>{issue}</ErrorNotice> : notice ? <p role="status" className="text-sm">{notice}</p> : null;
  return <>
    <Link to={root} className="mb-3 inline-flex items-center gap-2 text-sm hover:underline"><ArrowLeft className="size-4" />Interface pages</Link>
    {status}
    {!page || !draft ? issue ? <Button variant="outline" onClick={() => { setIssue(""); setEpoch(value => value + 1); }}>Retry</Button> :
      <p role="status">Loading interface page…</p> : <>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold">{page.name}</h1>
          <p className="mt-1 break-all text-sm text-muted-foreground">{page.route}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!page.archived && (!page.enabled || !page.active || dirty || policy.dirty || JSON.stringify(page.active) !== JSON.stringify(page.draft)) &&
            <Button disabled={pending || draft.elements.some(element => !element.label.trim())}
              onClick={() => void apply(publishInterface)}>{page.active && page.enabled ? (policy.dirty && !dirty && JSON.stringify(page.active) === JSON.stringify(page.draft) ? "Save execution permissions" : "Approve changes") : "Enable interface for Geo"}</Button>}
          {!page.archived && <Button variant="outline" disabled={pending || !!dirty || policy.dirty} onClick={() => void openScanner()}>
            <ScanLine />{page.lastScannedAt ? "Open interface scanner" : "Scan page"}
          </Button>}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button type="button" variant="outline" size="icon" aria-label="Page actions"><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {!page.archived && <>
                {!!dirty && <DropdownMenuItem disabled={pending || draft.elements.some(element => !element.label.trim())} onSelect={() => void apply(async () => {
                  adopt(await api.update(pageId, { version: page.version, draft }));
                  setNotice("Draft saved.");
                })}>Save draft</DropdownMenuItem>}
                {page.enabled && page.active && <DropdownMenuItem disabled={pending || !!dirty} onSelect={() => void apply(async () =>
                  adopt(await api.update(pageId, { version: page.version, enabled: false })))}>Disable interface</DropdownMenuItem>}
              </>}
              <DropdownMenuItem disabled={pending || !!dirty} onSelect={() => void apply(async () =>
                adopt(await api.update(pageId, { version: page.version, archived: !page.archived })))}>{page.archived ? "Restore page" : "Archive page"}</DropdownMenuItem>
              {page.archived && <DropdownMenuItem disabled={pending} onSelect={() => {
                if (window.confirm("Permanently delete this interface page and its revisions?")) void apply(async () => { await api.remove(pageId); navigate(root); });
              }}>Delete page</DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {awaitingScan && <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border p-3">
        <p role="status" className="flex-1 text-sm text-muted-foreground">Scan and edit descriptions on your site, then approve the draft here.</p>
        {launchUrl && <a className="inline-flex items-center gap-2 text-sm font-medium underline" href={launchUrl} target="_blank"
          rel="noopener noreferrer">Open scanner<ExternalLink className="size-4" /></a>}
        <Button variant="ghost" size="sm" disabled={pending || !!dirty || policy.dirty} onClick={refreshReview}>Refresh review</Button>
      </div>}
      {!awaitingScan && issue && <Button className="mb-3" variant="outline" size="sm" disabled={pending}
        onClick={() => { if ((!dirty && !policy.dirty) || window.confirm("Discard unsaved edits and reload this page?")) refreshReview(); }}>Reload page details</Button>}
      <nav className="mb-4 flex gap-2 border-b" aria-label="Interface page sections">
        {(["interface", "skills", "details"] as const).map(value => <Button key={value} variant="ghost" aria-current={tab === value ? "page" : undefined}
          className={tab === value ? "border-b-2 border-primary rounded-b-none" : ""} onClick={() => setParams(value === "interface" ? {} : { tab: value })}>
          {value === "interface" ? "Elements" : value === "details" ? "Settings" : "Skills"}
        </Button>)}
      </nav>
      <fieldset disabled={pending || page.archived} className="min-w-0">
        {tab === "interface" && <>
          <ExecutionPolicyInline policy={policy} />
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {!selectingElements && <><div className="relative min-w-40 flex-1 sm:max-w-sm">
              <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" aria-hidden />
              <Input className="pl-9" aria-label="Search elements" placeholder="Search elements" value={search}
                onChange={event => { setSearch(event.target.value); setSelectedElements([]); }} />
            </div>
            <select className={field} aria-label="Filter elements" value={elementFilter} onChange={event => { setElementFilter(event.target.value); setSelectedElements([]); }}>
              <option value="all">All elements</option><option value="review">Needs review</option>
              <option value="excluded">Excluded</option><option value="changed">New or changed</option>
            </select>
            <Button variant="outline" disabled={draft.elements.length >= 160 || page.archived || pending} onClick={() => {
              setSearch(""); setElementFilter("all"); setSelectedElements([]);
              const id = crypto.randomUUID();
              setEditingElement(id);
              setDraft({ ...draft, elements: [...draft.elements,
                { id, role: "button", category: "Controls", description: "", label: "", selectors: [], readable: false }] });
            }}><Plus />Add element</Button><Button type="button" variant="ghost" disabled={!filtered.length} onClick={() => setSelectingElements(true)}>Select</Button></>}
            {selectingElements && <>
              <span role="status" className="text-sm font-medium">{selectedElements.length} selected</span>
              <Button variant="outline" size="sm" disabled={!selectedElements.length || readPending} onClick={() => setBulkReadability(true)}>Allow</Button>
              <Button variant="outline" size="sm" disabled={!selectedElements.length || readPending} onClick={() => setBulkReadability(false)}>Exclude</Button>
              {policy.available && <>
                <Button variant="outline" size="sm" disabled={!selectedElements.length} onClick={() => { for (const element of draft.elements) if (selectedElements.includes(element.id) && policy.eligible(element) && !policy.entryFor(element.id)) policy.toggle(element, true); setSelectedElements([]); setSelectingElements(false); }}>Allow execution</Button>
                <Button variant="outline" size="sm" disabled={!selectedElements.length} onClick={() => { for (const element of draft.elements) if (selectedElements.includes(element.id)) policy.toggle(element, false); setSelectedElements([]); setSelectingElements(false); }}>Remove execution</Button>
              </>}
              <Button variant="ghost" size="sm" onClick={() => { setSelectedElements([]); setSelectingElements(false); }}>Cancel</Button>
            </>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button type="button" variant="ghost" size="icon" aria-label="Element actions" disabled={page.archived || pending}><MoreHorizontal /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={!!dirty || !enrichmentIds.length} onSelect={() => void apply(async () => {
                  const result = await api.enrich(pageId, page.version, enrichmentIds);
                  if (result.version !== page.version) return;
                  const suggestions = new Map(result.suggestions.map(item => [item.id, item]));
                  setDraft(current => current && ({ ...current, elements: current.elements.map(element => {
                    const suggestion = suggestions.get(element.id);
                    return suggestion ? { ...element, description: suggestion.description, semantic: suggestion.semantic } : element;
                  }) }));
                  setUncertain(value => [...new Set([...value, ...result.uncertain])]);
                  setNotice(result.suggestions.length ? "Review the suggested descriptions before approving."
                    : "No new suggestions were returned for this batch.");
                })}>Suggest descriptions</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!filtered.length} onSelect={() => { setSelectingElements(true); setSelectedElements(filtered.map(element => element.id)); }}>Select shown</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {!!draft.elements.length && !filtered.length && <p className="text-sm text-muted-foreground">No matching elements.</p>}
          {!draft.elements.length && <p className="text-sm text-muted-foreground">Scan this page to discover controls, then review and approve them. You can also add a reviewed element manually.</p>}
          {elementCategories.map(category => {
            const elements = filtered.filter(element => element.category === category);
            return elements.length > 0 && <details key={category} className="group mb-4 overflow-hidden rounded-xl border bg-card" open={!!search || elementFilter !== "all" || undefined}>
              <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">{category} <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">{elements.length}</span><ChevronDown className="ml-auto size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden /></summary>
              {elements.map(element => <div key={element.id} className={`flex items-center gap-3 px-5 py-2 ${selectingElements && selectedElements.includes(element.id) ? "bg-primary/10" : "hover:bg-muted/40"}`}>
                <div className="min-w-0 flex-1">
                <button type="button" className="flex w-full items-center gap-2 py-2 text-left text-sm" aria-pressed={selectingElements ? selectedElements.includes(element.id) : undefined} onClick={() => selectingElements ? setSelectedElements(current => current.includes(element.id) ? current.filter(id => id !== element.id) : [...current, element.id]) : setEditingElement(element.id)}><span className="min-w-0 flex-1"><span className="font-medium">{element.label || "New element"}</span> <span className="ml-2 text-xs text-muted-foreground">{element.role} · {element.readable ? "Readable" : "Excluded"}</span></span>{selectingElements && selectedElements.includes(element.id) && <Check className="size-4 shrink-0 text-primary" aria-hidden />}</button>
                <Dialog open={editingElement === element.id} onOpenChange={open => { if (!open) setEditingElement(null); }}>
                <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto p-0">
                <DialogHeader className="border-b px-5 py-4 pr-12"><DialogTitle className="text-[17px] tracking-[-0.01em]">{element.label || "New element"}</DialogTitle><DialogDescription className="text-[13px] leading-5">Review what Geo can use about this element.</DialogDescription></DialogHeader>
                <div className="grid gap-4 p-5 sm:grid-cols-2">
                  <Label className="grid gap-2 text-sm sm:col-span-2">Label<Input maxLength={100} value={element.label} onChange={event => changeElement(element.id, { label: event.target.value })} /></Label>
                  <Label className="grid gap-2 text-sm sm:col-span-2">Description<Textarea maxLength={360} value={element.description} onChange={event => changeElement(element.id, { description: event.target.value })} /></Label>
                  {uncertain.includes(element.id) && <p className="text-sm text-muted-foreground sm:col-span-2">
                    No new suggestion was received. Your current description is still editable.
                  </p>}
                  {element.semantic && <div className="text-xs text-muted-foreground sm:col-span-2">
                    <p>{eligible.includes(element.id) && element.semantic.basis === page.draft.elements.find(item => item.id === element.id)?.semantic?.basis
                      ? "Control changed since this description was generated."
                      : element.semantic.evidence.kind === "inferred" ? "AI-inferred from interface context. Review before approving."
                      : element.semantic.evidence.kind === "observed" ? "Interface-based description. Add detail if needed before approving."
                      : `Informed by ${{ documentation: "product documentation", interface: "approved interface knowledge",
                        destination: "a verified destination", walkthrough: "a published walkthrough" }[element.semantic.evidence.kind]}. Review before approving.`}</p>
                    {!!element.semantic.goals.length && <p>Suggested search phrases · {element.semantic.goals.join(" · ")}</p>}
                  </div>}
                  <Label className="flex items-center gap-3 text-sm"><Switch disabled={readPending} checked={element.readable} onCheckedChange={event => changeElement(element.id, { readable: event })} />Allow Geo to read</Label>
                  <span className="self-center text-xs text-muted-foreground sm:text-right">{element.parentLabel ?? element.container ?? "Page"}{element.region ? ` · ${element.region}` : ""} · {scanned(element.lastObservedAt ?? null)}</span>
                  {(element.role === "link" || element.destination) && (() => {
              const destination = destinations.find(item => item.route === element.destination && item.id !== pageId);
              const candidates = destinations.filter(item => item.id !== pageId && !item.route.includes(":") && item.enabled && !item.archived && item.revision);
              const approved = page.active?.elements.some(item => item.id === element.id && item.readable && item.role === "link" && item.destination === element.destination);
              const status = !element.destination ? "No destination" : !destinationsLoaded ? "Destination status unavailable"
                : !destination ? "Destination is unregistered" : !destination.enabled || destination.archived || !destination.revision
                  ? "Destination is inactive" : approved && page.enabled && !page.archived ? "Verified for eligible visitors" : "Pending readability or revision approval";
              return <div className="grid gap-2 border-t pt-4 sm:col-span-2">
                <Label className="grid gap-2 text-sm">Linked destination
                  <select className={field} disabled={element.role !== "link" || !destinationsLoaded} value={element.destination ?? ""}
                    onChange={event => changeElement(element.id, { destination: event.target.value || undefined })}>
                    <option value="">No destination</option>
                    {element.destination && !candidates.some(item => item.route === element.destination) &&
                      <option value={element.destination}>{destination?.name ?? element.destination}</option>}
                    {candidates.map(item => <option key={item.id} value={item.route}>{item.name} ({item.route})</option>)}
                  </select>
                </Label>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  {element.destination && <span>{status}</span>}
                  {destination && <Link className="underline" to={`${root}/${destination.id}`}>Open destination</Link>}
                  {element.destination && <Button type="button" variant="ghost" size="sm"
                    onClick={() => changeElement(element.id, { destination: undefined })}>Remove relationship</Button>}
                </div>
              </div>;
                  })()}
                  <ExecutionElementSettings policy={policy} element={element} />
                  <details className="border-t pt-4 sm:col-span-2">
                    <summary className="cursor-pointer text-sm font-medium">Advanced settings</summary>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <Label className="grid gap-1">Role<select className={field} value={element.role} onChange={event => changeElement(element.id, { role: event.target.value as InterfaceElement["role"] })}>{elementRoles.map(role => <option key={role}>{role}</option>)}</select></Label>
                  <Label className="grid gap-1">Category<select className={field} value={element.category} onChange={event => changeElement(element.id, { category: event.target.value as InterfaceElement["category"] })}>{elementCategories.map(name => <option key={name}>{name}</option>)}</select></Label>
                    </div>
                    {[0, 1, 2].map(index => <Label className="mt-2 grid gap-1" key={index}>{index ? `Fallback selector ${index}` : "Primary selector"}
                      <Input placeholder={'[data-testid="create-project"]'} defaultValue={element.selectors[index] ?? ""}
                        onBlur={event => {
                          const next = [...element.selectors]; next[index] = event.target.value.trim();
                          changeElement(element.id, { selectors: next.filter(Boolean) });
                        }} /></Label>)}
                  </details>
                  <Button className="w-fit" variant="ghost" onClick={() => { policy.toggle(element, false); setEditingElement(null); setDraft({ ...draft, elements: draft.elements.filter(item => item.id !== element.id) }); }}>Remove from draft</Button>
                </div>
                </DialogContent></Dialog>
              </div>
              {!selectingElements && <div className="flex shrink-0 flex-wrap items-center justify-end gap-3">
                {policy.available && (policy.eligible(element) || !!policy.entryFor(element.id)) && <Label className="flex items-center gap-1.5 text-xs text-muted-foreground" title={policy.status(element)}>
                  <Switch aria-label={`Allow Geo to execute ${element.label || "new element"}`} checked={!!policy.entryFor(element.id)} onCheckedChange={allow => policy.toggle(element, allow)} />
                  <span>Execute <span className="block text-[10px]">{policy.status(element)}</span></span>
                </Label>}
                <Label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Switch aria-label={`Allow Geo to read ${element.label || "new element"}`} disabled={readPending} checked={element.readable} onCheckedChange={value => changeElement(element.id, { readable: value })} />{policy.available && "Read"}</Label>
              </div>}
              </div>)}
            </details>;
          })}
        </>}
        {tab === "skills" && <div className="grid gap-3 rounded-lg border bg-card p-4">
          <p className="text-sm text-muted-foreground">Associations help administrators organize existing guide skills. Widget settings and visitor eligibility govern launches.</p>
          {!skills.length && <p className="text-sm">No guide skills available.</p>}
          {skills.map(skill => <Label className="flex items-center gap-2" key={skill.id}>
            <Checkbox  checked={draft.skillIds.includes(skill.id)} onCheckedChange={event => setDraft({ ...draft, skillIds: event ? [...draft.skillIds, skill.id] : draft.skillIds.filter(id => id !== skill.id) })} />{skill.metadata.name}
          </Label>)}
        </div>}
        {tab === "details" && <div className="grid max-w-xl gap-4 rounded-lg border bg-card p-4">
          <Label className="grid gap-1">Description<Textarea value={draft.description} maxLength={360} onChange={event => setDraft({ ...draft, description: event.target.value })} /></Label>
          <details className="border-t pt-3">
            <summary className="cursor-pointer text-sm font-medium">Advanced interface settings</summary>
            <div className="mt-3 grid gap-3">
              <Label className="grid gap-1">Learning mode<select className={field} value={draft.mode}
                onChange={event => setDraft({ ...draft, mode: event.target.value as InterfaceDefinition["mode"] })}>
                <option value="curated">Scan and curate</option><option value="live">Read live</option>
              </select></Label>
              {draft.mode === "live" && <div className="grid gap-1">
                <Label className="flex items-center justify-between gap-3">Discover authorized controls<Switch checked={!!draft.discoverEnabled}
                  onCheckedChange={value => setDraft({ ...draft, discoverEnabled: value })} /></Label>
                <p className="text-xs text-muted-foreground">Allow temporary discovery of controls explicitly marked by your application. Page approval and visitor consent are required.</p>
                {draft.discoverEnabled && <><Label className="flex items-center justify-between gap-3">Knowledge-grounded ordinary controls<Switch checked={!!draft.ordinaryDiscovery} onCheckedChange={value => setDraft({ ...draft, ordinaryDiscovery: value })} /></Label><p className="text-xs text-muted-foreground">Opt in to discovering unmarked controls whose labels and actions match approved product documentation. Approve this change before it takes effect. Private, ambiguous and unsupported controls remain excluded.</p></>}
              </div>}
              <Label className="grid gap-1">Audience<select className={field} value={draft.audience}
                onChange={event => setDraft({ ...draft, audience: event.target.value as InterfaceDefinition["audience"] })}>
                <option value="all">Eligible visitors</option><option value="verified">Verified visitors</option>
              </select></Label>
              <Label className="grid gap-1">Suggest a rescan after days<Input type="number" min={1} max={365} value={draft.staleDays}
                onChange={event => setDraft({ ...draft, staleDays: Number(event.target.value) })} /></Label>
            </div>
          </details>
          <div className="text-xs text-muted-foreground"><p>Approved route {page.route}</p><p>Scan URL {page.launchUrl}</p><p>Last scanned {scanned(page.lastScannedAt)}</p></div>
        </div>}
      </fieldset>
    </>}
  </>;
}
