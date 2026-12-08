import { useEffect, useRef, useState } from "react";
import { previewScript } from "../themePreviewScript";
import type { Experience, ExperienceDefinition } from "../../../types/experiences";
import { isGuideDefinition, isWidgetDefinition } from "../../../types/experiences";
import type { ThemeInspectionReport } from "../../../types/themes";
import type { FlowStep } from "./flowGraph";
import { designHeight, designWidth, useDesignViewport, validCanvasBounds, type CanvasBounds } from "./designViewport";

const frameWidth = 1040;
const frameHeight = 720;
const previewWidth = 280;
const previewHeight = 200;
export const frameDocument = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
html,body { margin:0; width:100%; height:100%; overflow:hidden; }
body { color:#344563; font:13px system-ui,sans-serif; }
#theme-preview-target { position:absolute; z-index:1; top:52%; left:46%; transform:translate(-50%,-50%); padding:8px 12px; border:1px solid #c6d2e5; border-radius:8px; background:white; color:inherit; font:inherit; max-width:36%; }
</style></head><body><script src="${previewScript}"></script></body></html>`;

export function previewPayload(experience: Experience, definition: ExperienceDefinition, node: Pick<FlowStep, "stepId" | "target">) {
  // Other steps only provide order and branch destinations. Keep their HTML out
  // of this frame so an edit to another card does not remount the selected preview.
  let preview = definition;
  if (isGuideDefinition(definition)) {
    preview = { ...definition, steps: definition.steps.map(step => step.id === node.stepId ? step : {
      id: step.id, content: { heading: "", body: "" }, behavior: step.behavior,
    }) };
  } else if (isWidgetDefinition(definition) && definition.survey) {
    const survey = definition.survey;
    preview = { ...definition, survey: { ...survey, steps: survey.steps.map(step => step.id === node.stepId ? step : {
      id: step.id, content: { heading: "", body: "" }, questions: [],
    }) } };
  }
  return {
    sample: { id: experience.id, versionId: "flow-preview", kind: experience.kind, widgetType: experience.widgetType,
      definition: preview, priority: 0, stepId: node.stepId },
    targetLabel: node.target?.label,
  };
}

type Measurement = Omit<ThemeInspectionReport, "widget">;
const unavailable: Measurement = { rendered: false, inspected: false, horizontalOverflow: false, hiddenControl: false };

function measureCandidate(payload: ReturnType<typeof previewPayload>, width: number, signal: AbortSignal, expectedCss?: string): Promise<Measurement> {
  return new Promise(resolve => {
    if (signal.aborted) { resolve(unavailable); return; }
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = `position:fixed;left:-12000px;top:0;border:0;width:${width}px;height:${frameHeight}px`;
    const renderId = 1;
    const finish = (result: Measurement) => {
      window.clearTimeout(timer);
      window.removeEventListener("message", receive);
      signal.removeEventListener("abort", stop);
      frame.remove();
      resolve(result);
    };
    const stop = () => finish(unavailable);
    const receive = (event: MessageEvent) => {
      if (event.origin !== "null" || event.source !== frame.contentWindow || event.data?.renderId !== renderId) return;
      if (event.data.type === "movcues:theme-preview-unrenderable") finish({ ...unavailable, inspected: true });
      if (event.data.type !== "movcues:theme-preview-rendered") return;
      const { horizontalOverflow, hiddenControl } = event.data.inspection ?? {};
      if (typeof horizontalOverflow === "boolean" && typeof hiddenControl === "boolean") {
        finish({ rendered: true, inspected: true, horizontalOverflow, hiddenControl });
      }
    };
    const timer = window.setTimeout(stop, 4_000);
    window.addEventListener("message", receive);
    signal.addEventListener("abort", stop, { once: true });
    frame.onload = () => frame.contentWindow?.postMessage({
      type: "movcues:theme-preview", canvas: true, inspection: true, expectedCss, renderId, ...payload,
    }, "*");
    frame.srcdoc = frameDocument;
    document.body.append(frame);
  });
}

export async function inspectFlowCandidate(
  experience: Experience, definition: ExperienceDefinition, targets: Array<{ key: string; stepId?: string }>, signal: AbortSignal,
  presentations?: Array<{ stepId?: string; css: string }>,
): Promise<ThemeInspectionReport[]> {
  const reports = targets.map(({ key }) => ({ widget: key, ...unavailable }));
  const budget = AbortSignal.any([signal, AbortSignal.timeout(4_100)]);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(targets.length, 4) }, async () => {
    while (!budget.aborted && next < targets.length) {
      const index = next++;
      const { key, stepId } = targets[index];
      const payload = previewPayload(experience, definition, { stepId });
      const css = presentations?.find(presentation => presentation.stepId === stepId)?.css;
      const results = await Promise.all([frameWidth, 390].map(width => measureCandidate(payload, width, budget, css)));
      const renderFailed = results.some(result => result.inspected && !result.rendered);
      const overflow = results.some(result => result.horizontalOverflow);
      const hiddenControl = results.some(result => result.hiddenControl);
      reports[index] = {
        widget: key,
        rendered: !renderFailed && (overflow || hiddenControl || results.every(result => result.rendered)),
        inspected: renderFailed || overflow || hiddenControl || results.every(result => result.inspected),
        horizontalOverflow: overflow,
        hiddenControl,
      };
    }
  }));
  return reports;
}

export function FlowPreview({ payload, label, expanded = false }: { payload: string; label: string; expanded?: boolean }) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const generation = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const width = expanded ? designWidth : frameWidth;
  const height = expanded ? designHeight : frameHeight;
  const [measurement, setBounds] = useState<CanvasBounds>();
  const viewport = useDesignViewport(expanded, measurement);
  const bounds = measurement ?? { x: 0, y: 0, width, height };
  useEffect(() => {
    if (!loaded) return;
    const renderId = ++generation.current;
    const render = () => iframe.current?.contentWindow?.postMessage({
      type: "movcues:theme-preview", canvas: true, renderId, ...JSON.parse(payload),
    }, "*");
    const retry = window.setTimeout(render, 800);
    const timeout = window.setTimeout(() => setUnavailable(true), 6000);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.current?.contentWindow || event.origin !== "null" || event.data?.type !== "movcues:theme-preview-rendered") return;
      if (event.data.renderId !== undefined && event.data.renderId !== renderId) return;
      if (validCanvasBounds(event.data.bounds, width, height)) setBounds(event.data.bounds);
      clearTimeout(retry);
      clearTimeout(timeout);
      setReady(true);
      setUnavailable(false);
    };
    window.addEventListener("message", onMessage);
    render();
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(retry);
      clearTimeout(timeout);
    };
  }, [loaded, payload, width, height]);
  const zoom = Math.min(0.96, previewWidth / bounds.width, previewHeight / bounds.height);
  return (
    <div ref={viewport.stage} className={expanded ? "flow-design-stage" : "flow-preview"} inert data-rendered={ready}>
      <iframe
        aria-hidden="true" tabIndex={-1} ref={iframe} title={`${label} preview`}
        sandbox="allow-scripts" srcDoc={frameDocument} onLoad={() => setLoaded(true)}
        style={{ ...(expanded ? viewport.style : {
          width: frameWidth, height: frameHeight,
          transform: `translate(${(previewWidth - bounds.width * zoom) / 2 - bounds.x * zoom}px, ${(previewHeight - bounds.height * zoom) / 2 - bounds.y * zoom}px) scale(${zoom})`,
        }), opacity: ready ? 1 : 0 }}
      />
      {(!ready || unavailable) && <span className="flow-preview-status">
        {unavailable ? "Preview unavailable" : "Loading preview…"}
      </span>}
    </div>
  );
}

export function SurveyPreview({ experience, definition, stepId }: {
  experience: Experience; definition: ExperienceDefinition; stepId?: string;
}) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const renderId = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [state, setState] = useState("Loading survey preview…");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!loaded) return;
    const id = ++renderId.current;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== iframe.current?.contentWindow || event.data?.type !== "movcues:theme-preview-rendered" || event.data.renderId !== id) return;
      window.clearTimeout(timeout);
      setState("");
    };
    const timeout = window.setTimeout(() => setState("Survey preview unavailable."), 9000);
    window.addEventListener("message", onMessage);
    iframe.current?.contentWindow?.postMessage({
      type: "movcues:theme-preview", interactive: true, renderId: id,
      sample: { id: experience.id, versionId: "survey-preview", kind: "widget", widgetType: "survey", definition, priority: 0, stepId },
    }, "*");
    return () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timeout);
    };
  }, [loaded, definition, experience.id, stepId, attempt]);
  return <div>
    {state && <p role="status" className="mb-2 text-sm text-muted-foreground">{state}</p>}
    <iframe ref={iframe} sandbox="allow-scripts" title="Interactive survey preview" className="h-[min(60dvh,520px)] w-full rounded-md border"
      srcDoc={frameDocument} onLoad={() => setLoaded(true)}/>
    <button type="button" className="mt-2 text-sm text-primary" onClick={() => { setState("Loading survey preview…"); setAttempt(value => value + 1); }}>Restart preview</button>
  </div>;
}
