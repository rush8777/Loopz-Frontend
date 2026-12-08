import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject } from "react";
import { frameDocument } from "./FlowPreview";
import { designHeight, designWidth, useDesignViewport, validCanvasBounds, type CanvasBounds } from "./designViewport";
import { isCanvasPart, type CanvasHandle, type CanvasPart, type CanvasProperties, type CanvasSelection } from "./manualCanvas";

const editorSource = (() => {
  const source = import.meta.env.VITE_CANVAS_EDITOR_URL?.trim() || (import.meta.env.DEV
    ? "/__movcues/sdk-canvas-editor.min.js" : "https://cdn.movcues.com/sdk-canvas-editor.min.js");
  const url = new URL(source, window.location.origin);
  if (url.protocol !== "https:" && !(import.meta.env.DEV && url.protocol === "http:")) throw new Error("Invalid canvas editor URL.");
  return url.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
})();
const documentSource = frameDocument.replace("</body>", `<script src="${editorSource}"></script></body>`);

type Props = {
  label: string; payload: string; part: CanvasPart; experienceId: string; stepId?: string; revision: number;
  handle: MutableRefObject<CanvasHandle | null>;
  onChange: (part: CanvasPart, expected: string, typing: boolean) => boolean;
  onSelection: (selection: CanvasProperties | null) => void;
  onPending: (pending: boolean) => void;
  onHistory: (direction: "undo" | "redo") => void;
};

export function ManualCanvas(props: Props) {
  const { label, part, experienceId, stepId, handle } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const callbacks = useRef(props);
  useLayoutEffect(() => { callbacks.current = props; });
  const partKey = JSON.stringify(part);
  const expected = useRef(partKey);
  const selection = useRef<CanvasSelection | undefined>(undefined);
  const [epoch, reload] = useState(0);
  const [loaded, setLoaded] = useState(-1);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState("");
  const [imageStatus, setImageStatus] = useState("");
  const [measurement, setMeasurement] = useState<{ epoch: number; bounds: CanvasBounds }>();
  const viewport = useDesignViewport(true, measurement?.epoch === epoch ? measurement.bounds : undefined);
  useLayoutEffect(() => {
    if (expected.current === partKey) return;
    expected.current = partKey;
    reload(value => value + 1);
  }, [partKey]);

  useEffect(() => {
    if (epoch !== loaded || !frame.current?.contentWindow) return;
    const { sample, targetLabel } = JSON.parse(callbacks.current.payload);
    const identity = { session: crypto.randomUUID(), experienceId, stepId, revision: callbacks.current.revision };
    const { port1, port2 } = new MessageChannel();
    const pending = new Map<number, (allowed: boolean) => void>();
    let sequence = 0;
    let latestReply = 0;
    let currentPart = expected.current;
    let connected = false;
    const send = (message: Record<string, unknown>) => {
      const request = ++sequence;
      port1.postMessage({ ...identity, sequence: request, ...message });
      return request;
    };
    const editor: CanvasHandle = {
      flush: () => connected ? new Promise(resolve => {
        const request = send({ type: "flush" });
        const timer = window.setTimeout(() => { pending.delete(request); resolve(false); }, 3000);
        pending.set(request, valid => { window.clearTimeout(timer); resolve(valid); });
      }) : Promise.resolve(true),
      command: (command, value) => { if (connected) send({ type: "command", command, value, selection: selection.current }); },
    };
    handle.current = editor;
    setProblem("");
    setImageStatus("");
    const timeout = window.setTimeout(() => setProblem("The design editor could not load."), 7000);
    port1.onmessage = ({ data }) => {
      if (data?.session !== identity.session || data.experienceId !== identity.experienceId ||
        data.stepId !== identity.stepId || data.revision !== identity.revision ||
        !Number.isSafeInteger(data.sequence) || data.sequence <= latestReply) return;
      latestReply = data.sequence;
      switch (data.type) {
        case "ready":
          setReady(true); connected = true;
          window.clearTimeout(timeout);
          break;
        case "unavailable":
          window.clearTimeout(timeout);
          setProblem(String(data.message).slice(0, 400));
          break;
        case "update":
          if (!connected || expected.current !== currentPart || !isCanvasPart(data.part)) break;
          if (callbacks.current.onChange(data.part, currentPart, data.typing === true)) {
            currentPart = JSON.stringify(data.part);
            expected.current = currentPart;
            setProblem("");
            selection.current = data.selection;
          } else {
            setProblem("This design changed. Reload the editing surface before continuing.");
          }
          break;
        case "selection":
          if (!data.selection || !["step", "cell", "block"].includes(data.selection.kind)) break;
          selection.current = data.selection;
          callbacks.current.onSelection(data);
          break;
        case "pending": callbacks.current.onPending(data.pending === true); break;
        case "history":
          if (data.direction === "undo" || data.direction === "redo") callbacks.current.onHistory(data.direction);
          break;
        case "flushed": {
          const finish = pending.get(data.request);
          pending.delete(data.request);
          finish?.(data.valid === true);
          break;
        }
        case "validation":
          setProblem(Array.isArray(data.errors) ? String(data.errors[0] ?? "").slice(0, 400) : "");
          break;
        case "image": setImageStatus(String(data.message).slice(0, 200)); break;
      }
    };
    const windowTarget = frame.current.contentWindow;
    const receiveBounds = (event: MessageEvent) => {
      if (event.source !== windowTarget || event.origin !== "null" || event.data?.type !== "movcues:theme-preview-rendered" ||
        event.data.renderId !== epoch + 1 || !validCanvasBounds(event.data.bounds, designWidth, designHeight)) return;
      setMeasurement({ epoch, bounds: event.data.bounds });
    };
    window.addEventListener("message", receiveBounds);
    // The SDK preview mounts the actual widget. The second message attaches
    // authoring to that same renderer using a transferred MessagePort.
    windowTarget.postMessage({ type: "movcues:theme-preview", canvas: true, renderId: epoch + 1, editing: true, sample, targetLabel }, "*");
    windowTarget.postMessage({ type: "movcues:manual-canvas-connect", sample, identity, selection: selection.current }, "*", [port2]);
    return () => {
      window.removeEventListener("message", receiveBounds);
      window.clearTimeout(timeout);
      send({ type: "dispose" });
      port1.close();
      for (const finish of pending.values()) finish(false);
      pending.clear();
      if (handle.current === editor) handle.current = null;
      callbacks.current.onSelection(null);
      callbacks.current.onPending(false);
    };
  }, [epoch, loaded, experienceId, stepId, handle]);

  return <div ref={viewport.stage} className="flow-design-stage flow-manual-canvas" data-editor-ready={ready}>
    <iframe key={epoch} ref={frame} sandbox="allow-scripts" title={`Edit ${label}`} srcDoc={documentSource} style={viewport.style}
      onLoad={() => { setReady(false); setLoaded(epoch); }}/>
    {!ready && !problem && <span className="flow-preview-status" role="status">Loading design editor…</span>}
    {(problem || imageStatus) && <p className="flow-manual-status" role={problem ? "alert" : "status"}>{problem || imageStatus}</p>}
  </div>;
}
