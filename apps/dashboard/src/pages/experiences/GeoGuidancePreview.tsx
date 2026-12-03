import { useEffect, useRef, useState } from "react";
import type { GeoAgentConfig, GuidancePreferences } from "../../types/geoAgent";
import { previewScript } from "./themePreviewScript";

const scriptOrigin = new URL(previewScript, window.location.href).origin;
const previewDocument = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${scriptOrigin}; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<style>
html,body{width:100%;height:100%;margin:0}
body{display:grid;place-items:center;background:#f4f6fb;color:#182439;font:14px system-ui,sans-serif}
button{border:1px solid #b9c8db;background:white;color:inherit;font:inherit;border-radius:8px;padding:8px 12px}
</style></head><body><button id="geo-guidance-preview-target" type="button">Create project</button>
<script src="${previewScript}"></script></body></html>`;

export function GeoGuidancePreview({ appearance, theme, preferences }: {
  appearance: GeoAgentConfig["appearance"];
  theme?: GeoAgentConfig["themeSnapshot"];
  preferences: GuidancePreferences;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const generation = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [touch, setTouch] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const { name, brandColor, theme: colorMode } = appearance;
  const showTouch = touch && preferences.mode === "cursor_follow";

  useEffect(() => {
    if (!loaded) return;
    const renderId = ++generation.current;
    setUnavailable(false);
    const timeout = window.setTimeout(() => setUnavailable(true), 5000);
    function ready(event: MessageEvent) {
      if (event.origin === "null" && event.source === frame.current?.contentWindow &&
        event.data?.type === "movcues:guidance-preview-ready" && event.data.renderId === renderId) clearTimeout(timeout);
    }
    window.addEventListener("message", ready);
    frame.current?.contentWindow?.postMessage({
      type: "movcues:guidance-preview", renderId, touch: showTouch,
      presentation: { appearance: { name, brandColor, theme: colorMode }, theme, preferences,
        label: "Create project", instruction: "Select Create project to start setting up your workspace." },
    }, "*");
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", ready);
    };
  }, [loaded, name, brandColor, colorMode, theme, preferences, showTouch]);

  return <div className="grid gap-2">
    {preferences.mode === "cursor_follow" && <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={touch} onChange={event => setTouch(event.target.checked)} />Preview touch fallback
    </label>}
    <iframe ref={frame} sandbox="allow-scripts" srcDoc={previewDocument}
      onLoad={() => setLoaded(true)} title="Guidance preview" className="h-56 w-full rounded-lg border" />
    {unavailable && <p className="text-sm text-muted-foreground" role="status">The guidance preview couldn’t load.</p>}
  </div>;
}
