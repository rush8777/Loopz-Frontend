import { useEffect, useRef, useState } from "react";
import type { GeoAgentConfig, GuidanceCursorDesign, GuidancePreferences } from "../../types/geoAgent";
import { previewScript } from "./themePreviewScript";

const scriptOrigin = new URL(previewScript, window.location.href).origin;
const previewDocument = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src ${scriptOrigin}; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'">
<style>
html,body{width:100%;height:100%;margin:0}
body{display:grid;place-items:center;background:radial-gradient(circle,#7198cd44 1px,transparent 1px) center/16px 16px,#f5f8fc;color:#182439;font:14px system-ui,sans-serif}
button{border:1px solid #b9c8db;background:white;color:inherit;font:inherit;border-radius:8px;padding:8px 12px}
.app{width:min(78%,520px);height:130px;overflow:hidden;border:1px solid #dbe4ef;border-radius:9px;background:white;box-shadow:0 8px 24px #1e3a5f18}.bar{height:22px;border-bottom:1px solid #e9eef5;background:#fbfcfe}.content{display:flex;height:108px}.side{width:20%;border-right:1px solid #edf1f6;background:linear-gradient(white,#f8fafc)}.main{flex:1;padding:12px}.line{height:6px;width:40%;margin-bottom:10px;border-radius:4px;background:#e4ebf4}.line.short{width:24%}
</style></head><body><div class="app"><div class="bar"></div><div class="content"><div class="side"></div><div class="main"><div class="line short"></div><div class="line"></div><button id="geo-guidance-preview-target" type="button">Create project</button></div></div></div>
<script src="${previewScript}"></script></body></html>`;

export function GeoGuidancePreview({ appearance, theme, preferences, cursorDesign }: {
  appearance: GeoAgentConfig["appearance"];
  theme?: GeoAgentConfig["themeSnapshot"];
  preferences: GuidancePreferences;
  cursorDesign?: GuidanceCursorDesign;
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
      presentation: { appearance: { name, brandColor, theme: colorMode }, theme, preferences, cursorDesign,
        label: "Create project", instruction: "Select Create project to start setting up your workspace." },
    }, "*");
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", ready);
    };
  }, [loaded, name, brandColor, colorMode, theme, preferences, cursorDesign, showTouch]);

  return <div className="grid gap-2">
    <label className="flex items-center justify-between gap-2 text-sm">Preview device
      <select className="h-8 rounded-md border bg-background px-2 text-sm" value={touch ? "mobile" : "desktop"} onChange={event => setTouch(event.target.value === "mobile")}><option value="desktop">Desktop</option><option value="mobile">Mobile</option></select>
    </label>
    <iframe ref={frame} sandbox="allow-scripts" srcDoc={previewDocument}
      onLoad={() => setLoaded(true)} title="Guidance preview" className="h-44 w-full rounded-lg border" />
    {unavailable && <p className="text-sm text-muted-foreground" role="status">The guidance preview couldn’t load.</p>}
  </div>;
}
