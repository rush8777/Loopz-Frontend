import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@movcues/ui";
import { ArrowUpRight, Maximize, Minus, Plus } from "lucide-react";
import { getThemePreviews } from "../../api/themes";
import { themeComponentNames, isValidThemeTokens } from "../../components/settings/ThemesSettings";
import { themeElementLabels } from "../../types/themes";
import type { SiteThemeTokens, ThemeCandidate, ThemeComponent, ThemeElement, ThemeInspectionReport, ThemePreview } from "../../types/themes";
import { localPreviewUrl, previewScript, useLocalPreview } from "./themePreviewScript";

type Bounds = { x: number; y: number; width: number; height: number };
const frameHeight = 660;
const desktopWidth = 900;
const mobileWidth = 390;
const galleryHeights: Record<ThemeComponent, number> = {
  modal: 192, survey: 234, checklist: 226, anchored_card: 152, guide: 192,
  banner: 94, slideout: 232, toast: 144, hotspot: 192, cursor_follow: 168, geo_agent: 234,
};
const allowedScriptOrigin = new URL(previewScript, window.location.href).origin;
const frameDocument = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${allowedScriptOrigin}; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<style>
html,body { margin:0; width:100%; height:100%; overflow:hidden; background:transparent; }
body { font:13px system-ui,sans-serif; color:#344563; }
#theme-preview-target { position:absolute; top:25%; left:48%; transform:translate(-50%,-50%); padding:8px 12px; border:1px solid #c6d2e5; border-radius:7px; background:white; color:inherit; font:inherit; max-width:36%; }
</style></head><body><script src="${previewScript}"></script></body></html>`;

function validBounds(value: Bounds | undefined, width: number): value is Bounds {
  return !!value && [value.x, value.y, value.width, value.height].every(Number.isFinite)
    && value.x >= 0 && value.y >= 0 && value.width > 0 && value.height > 0
    && value.x + value.width <= width && value.y + value.height <= frameHeight;
}

type FrameInspection = Omit<ThemeInspectionReport, "widget">;

function PreviewFrame({ sample, focused, mobile, zoom, selectElement, clear, inspect, updating }: {
  sample: ThemePreview; updating?: boolean; focused?: boolean; mobile?: boolean; zoom: number;
  selectElement?: (value: ThemeElement) => void; clear?: () => void; inspect?: (report: FrameInspection) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const generation = useRef(0);
  const inspection = useRef(inspect);
  const inspecting = Boolean(inspect);
  inspection.current = inspect;
  const [loaded, setLoaded] = useState(0);
  const [observedWidth, setWidth] = useState(0);
  const [display, setDisplay] = useState<{ status: "loading" | "ready" | "error"; bounds?: Bounds }>({ status: "loading" });
  const width = mobile ? mobileWidth : focused ? Math.max(740, Math.min(desktopWidth, Math.floor(observedWidth || desktopWidth))) : sample.id === "banner" ? 660 : desktopWidth;
  const height = (focused ? 460 : galleryHeights[sample.id]) * zoom;

  useEffect(() => {
    if (!viewport.current) return;
    const observer = new ResizeObserver(([size]) => setWidth(size.contentRect.width));
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!loaded || updating) return;
    const renderId = ++generation.current;
    const timeout = window.setTimeout(() => {
      setDisplay(current => current.status === "ready" ? current : { ...current, status: "error" });
      inspection.current?.({ rendered: false, inspected: false, horizontalOverflow: false, hiddenControl: false });
    }, inspecting ? 3_000 : 9_000);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== "null" || event.data?.renderId !== renderId) return;
      if (event.data.type === "movcues:theme-preview-unrenderable") {
        clearTimeout(timeout);
        setDisplay({ status: "error" });
        inspection.current?.({ rendered: false, inspected: true, horizontalOverflow: false, hiddenControl: false });
        return;
      }
      if (event.data.type !== "movcues:theme-preview-rendered" || !validBounds(event.data.bounds, width)) return;
      clearTimeout(timeout);
      setDisplay({ status: "ready", bounds: event.data.bounds });
      const report = event.data.inspection;
      inspection.current?.({ rendered: true,
        inspected: typeof report?.horizontalOverflow === "boolean" && typeof report?.hiddenControl === "boolean",
        horizontalOverflow: report?.horizontalOverflow === true, hiddenControl: report?.hiddenControl === true });
    };
    window.addEventListener("message", onMessage);
    setDisplay(current => ({ ...current, status: "loading" }));
    frame.current?.contentWindow?.postMessage({
      type: "movcues:theme-preview", canvas: true, studio: true, renderId, sample, targetLabel: "Example control",
    }, "*");
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", onMessage);
    };
  }, [loaded, sample, width, inspecting, updating]);

  useEffect(() => {
    if (!focused) return;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== "null" || event.data?.renderId !== generation.current) return;
      if (event.data.type === "movcues:theme-preview-clear") clear?.();
      if (event.data.type === "movcues:theme-preview-element" && Object.hasOwn(themeElementLabels, event.data.element)) {
        selectElement?.(event.data.element as ThemeElement);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [focused, clear, selectElement]);

  const bounds = display.bounds ?? { x: 0, y: 0, width, height: frameHeight };
  const space = observedWidth || width;
  const scale = Math.max(.01, Math.min(focused ? zoom : 1, (space - 12) / bounds.width, height / bounds.height));
  const offsetX = (space - bounds.width * scale) / 2 - bounds.x * scale;
  const offsetY = (height - bounds.height * scale) / 2 - bounds.y * scale;
  const name = themeComponentNames[sample.id];
  return <div ref={viewport} className="relative min-w-0 overflow-hidden motion-safe:transition-[height] motion-safe:duration-200" style={{ height }} data-preview-status={display.status}>
    <iframe ref={frame} title={`${name} ${inspect ? "layout check" : "runtime preview"}`} sandbox="allow-scripts" srcDoc={frameDocument}
      tabIndex={focused ? 0 : -1} aria-hidden={!focused} onLoad={() => setLoaded(count => count + 1)}
      style={{ width, height: frameHeight, opacity: display.bounds ? 1 : 0,
        transform: `translate(${offsetX}px,${offsetY}px) scale(${scale})` }}
      className={`absolute left-0 top-0 origin-top-left border-0 ${focused ? "" : "pointer-events-none"}`}/>
    {!display.bounds && <p className="absolute inset-x-0 top-1/2 px-3 text-center text-xs text-slate-600"
      role={display.status === "error" ? "alert" : "status"}>
      {display.status === "error" ? "The runtime preview couldn’t load." : "Loading preview…"}
    </p>}
    {display.bounds && display.status === "error" && <p className="absolute inset-x-0 bottom-0 bg-white/90 p-2 text-center text-xs text-slate-700" role="alert">The latest preview couldn’t load.</p>}
  </div>;
}

function usePreviewSamples(orgId: string, siteId: string, tokens: SiteThemeTokens | undefined) {
  const [snapshot, setSnapshot] = useState<{ tokens: SiteThemeTokens; result?: ThemePreview[]; status: "ready" | "error" }>();
  useLayoutEffect(() => {
    if (!tokens || !isValidThemeTokens(tokens)) return;
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      void getThemePreviews(orgId, siteId, tokens, abort.signal).then(data => {
        if (abort.signal.aborted) return;
        setSnapshot(previous => ({ tokens, status: "ready", result: data.previews.map(sample => {
          const current = previous?.result?.find(item => item.id === sample.id);
          return current && JSON.stringify(current) === JSON.stringify(sample) ? current : sample;
        }) }));
      }).catch(() => {
        if (!abort.signal.aborted) setSnapshot(previous => ({ tokens, status: "error", result: previous?.result }));
      });
    }, 160);
    return () => { abort.abort(); clearTimeout(timer); };
  }, [orgId, siteId, tokens]);
  return { result: snapshot?.result, status: snapshot?.tokens === tokens ? snapshot?.status ?? "loading" : "loading" };
}

export function ThemePreviewInspector({ orgId, siteId, candidate, onReports }: {
  orgId: string; siteId: string; candidate: ThemeCandidate; onReports: (reports: ThemeInspectionReport[]) => void;
}) {
  const { result, status } = usePreviewSamples(orgId, siteId, candidate.tokens);
  const observations = useRef(new Map<string, FrameInspection>());
  const sent = useRef(false);
  const samples = result?.filter(sample => candidate.editedWidgets.includes(sample.id)) ?? [];
  const devices = ["desktop", "mobile"] as const;

  function collect(widget: ThemeComponent, device: typeof devices[number], report: FrameInspection) {
    if (sent.current) return;
    observations.current.set(`${widget}:${device}`, report);
    if (observations.current.size !== candidate.editedWidgets.length * devices.length) return;
    sent.current = true;
    onReports(candidate.editedWidgets.map(widget => {
      const entries = devices.map(device => observations.current.get(`${widget}:${device}`)!);
      const rendered = entries.every(entry => entry.rendered);
      const inspected = entries.every(entry => entry.inspected);
      return { widget, rendered, inspected, horizontalOverflow: entries.some(entry => entry.horizontalOverflow),
        hiddenControl: entries.some(entry => entry.hiddenControl) };
    }));
  }

  useEffect(() => {
    if (sent.current || status !== "error") return;
    sent.current = true;
    onReports(candidate.editedWidgets.map(widget => ({ widget, rendered: false, inspected: false, horizontalOverflow: false, hiddenControl: false })));
  }, [candidate, onReports, status]);

  return <div aria-hidden="true" className="pointer-events-none fixed -left-[2000px] top-0 h-px w-px overflow-hidden opacity-0">
    {samples.flatMap(sample => devices.map(device => <PreviewFrame key={`${sample.id}:${device}`} sample={sample}
      mobile={device === "mobile"} zoom={1} inspect={report => collect(sample.id, device, report)}/>))}
  </div>;
}

export function ThemePreviewGallery({ orgId, siteId, tokens, focus, setFocus, selectElement, mobile, comparing }: {
  orgId: string; siteId: string; tokens: SiteThemeTokens; focus: ThemeComponent[];
  setFocus: (value: ThemeComponent[]) => void; selectElement: (value: ThemeElement) => void; mobile: boolean; comparing: boolean;
}) {
  const [zoom, setZoom] = useState(1);
  const canvas = useRef<HTMLDivElement>(null);
  const [localReady, setLocalReady] = useState<boolean | null>(useLocalPreview ? null : true);
  const { result, status } = usePreviewSamples(orgId, siteId, tokens);
  const lastSelected = useRef<ThemeComponent>(null);
  const tiles = useRef(new Map<ThemeComponent, HTMLElement>());
  useEffect(() => {
    const selected = focus.length === 1 ? focus[0] : null;
    if (selected && selected !== lastSelected.current) {
      const target = tiles.current.get(selected);
      const animation = window.requestAnimationFrame(() => target?.scrollIntoView({ block: "nearest" }));
      lastSelected.current = selected;
      return () => window.cancelAnimationFrame(animation);
    }
    lastSelected.current = selected;
  }, [focus]);
  useEffect(() => {
    if (!useLocalPreview) return;
    const abort = new AbortController();
    void fetch(localPreviewUrl, { method: "HEAD", signal: abort.signal }).then(response => {
      if (!abort.signal.aborted) setLocalReady(response.ok);
    }).catch(() => { if (!abort.signal.aborted) setLocalReady(false); });
    return () => abort.abort();
  }, []);

  function fitToView() {
    const element = canvas.current;
    if (!element || !result?.length) return;
    const style = window.getComputedStyle(element);
    const width = element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const height = element.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    if (focus.length === 1) {
      setZoom(Math.min(1, Math.max(.3, (height - 32) / 460)));
      return;
    }
    const fit = [1, .9, .8, .7, .6, .5, .4, .3].find(scale => {
      const gap = Math.max(8, 22 * scale);
      const columns = Math.max(1, Math.floor((width + gap) / (Math.round(240 * scale) + gap)));
      const rows = Math.ceil(result.length / columns);
      return rows * (235 * scale + 28 + gap) <= height + gap;
    });
    setZoom(fit ?? .3);
    element.scrollTo({ top: 0, left: 0 });
  }

  return <section aria-label="Experience canvas" className="relative flex min-h-[420px] min-w-0 flex-col overflow-hidden lg:min-h-0">
    <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-end p-3">
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-lg border bg-card p-1 shadow-sm">
        {comparing && <span className="border-r px-2 text-xs font-medium text-primary">Proposal preview</span>}
        <Button variant="ghost" size="sm" aria-label="Zoom out" disabled={zoom <= .3} onClick={() => setZoom(value => Math.max(.3, value - .2))}><Minus/></Button>
        <span className="w-10 text-center text-xs tabular-nums text-muted-foreground">{Math.round(zoom * 100)}%</span>
        <Button variant="ghost" size="sm" aria-label="Zoom in" disabled={zoom >= 1.6} onClick={() => setZoom(value => Math.min(1.6, value + .2))}><Plus/></Button>
        <Button variant="ghost" size="sm" aria-label="Fit to view" onClick={fitToView}><Maximize/></Button>
      </div>
    </div>
    <div ref={canvas} className="min-h-0 flex-1 overflow-auto bg-muted/60 p-5 pt-16 [background-image:radial-gradient(color-mix(in_srgb,var(--muted-foreground)_24%,transparent)_1px,transparent_1px)] [background-size:18px_18px] sm:p-7 sm:pt-16"
      onClick={event => { if (event.target === event.currentTarget) setFocus([]); }}>
      {status === "loading" && result && localReady && <p role="status" className="text-xs text-muted-foreground">Updating previews…</p>}
      {status === "error" && <p role="alert" className="text-sm text-destructive">Experience previews couldn’t be prepared.</p>}
      {localReady === false && <p role="alert" className="text-sm text-muted-foreground">The SDK preview bundle couldn’t be loaded.</p>}
      {status !== "error" && localReady !== false && (!result || localReady === null) && <p role="status" className="text-sm text-muted-foreground">Preparing runtime previews…</p>}
      {localReady && <div className="grid items-start"
        style={{ gridTemplateColumns: `repeat(auto-fit,minmax(min(100%,${Math.round(240 * zoom)}px),1fr))`, gap: Math.max(8, 22 * zoom) }}
        onClick={event => { if (event.target === event.currentTarget) setFocus([]); }}>
        {result?.map(sample => {
          const selected = focus.includes(sample.id);
          const enlarged = selected && focus.length === 1;
          function choose(extend: boolean) {
            setFocus(extend ? selected ? focus.filter(id => id !== sample.id) : [...focus, sample.id] : selected && focus.length === 1 ? [] : [sample.id]);
          }
          return <article key={sample.id} ref={node => { if (node) tiles.current.set(sample.id, node); else tiles.current.delete(sample.id); }}
            className={`relative min-w-0 rounded-xl ring-offset-2 motion-safe:transition-[opacity,filter,box-shadow] motion-safe:duration-200
              ${enlarged ? "col-span-full -order-1" : ""} ${selected ? "ring-1 ring-primary" : ""}
              ${focus.length && !selected ? "opacity-35 blur-[1px] hover:opacity-80 hover:blur-none focus-within:opacity-80 focus-within:blur-none" : ""}`}>
            <button type="button" aria-pressed={selected} title="Shift-click to select multiple widgets" onClick={event => choose(event.shiftKey)}
              className="relative z-[1] flex w-full items-center justify-between px-2 py-1.5 text-left text-xs font-medium text-muted-foreground hover:text-foreground">
              {themeComponentNames[sample.id]}{enlarged && <span className="ml-auto mr-2 text-[10px] font-normal">Shift-click an element to edit it</span>}{selected && <ArrowUpRight aria-hidden className="size-3.5"/>}
            </button>
            <PreviewFrame sample={sample} updating={status !== "ready"} focused={enlarged} mobile={mobile} zoom={zoom} selectElement={selectElement} clear={() => setFocus([])}/>
            {!enlarged && <button type="button" aria-label={`Select ${themeComponentNames[sample.id]} preview`} tabIndex={-1}
              className="absolute inset-x-0 bottom-0 top-7 rounded-b-xl" onClick={event => choose(event.shiftKey)}/>}
          </article>;
        })}
      </div>}
    </div>
  </section>;
}
