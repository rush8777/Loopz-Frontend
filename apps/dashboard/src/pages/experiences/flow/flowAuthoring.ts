import type { CanvasSelection } from "./manualCanvas";
import type { Experience, ExperienceDefinition } from "../../../types/experiences";

export type FlowAiScope = { kind: "widget" } | { kind: "step" | "flow"; stepId: string };
export type FlowAiProposal = { summary: string; operations: unknown[]; presentations?: Array<{ stepId?: string; css: string }> };
export type FlowAiReferences = {
  guides: Array<{ id: string; name: string; status: string }>;
  segments: Array<{ id: string; name: string }>;
};
type Authoring = {
  flowAiContext: (experience: Experience, definition: ExperienceDefinition, revision: number,
    scope: FlowAiScope, references: FlowAiReferences, selection?: CanvasSelection) => unknown;
  applyFlowAiProposal: (definition: ExperienceDefinition, widgetType: Experience["widgetType"],
    scope: FlowAiScope, proposal: FlowAiProposal, references: FlowAiReferences) => ExperienceDefinition;
};

let load: Promise<Authoring> | undefined;
export function loadFlowAuthoring() {
  const globals = window as Window & { MovcuesFlowAuthoring?: Authoring };
  if (globals.MovcuesFlowAuthoring) return Promise.resolve(globals.MovcuesFlowAuthoring);
  if (!load) {
    load = new Promise<Authoring>((resolve, reject) => {
      const configured = import.meta.env.VITE_FLOW_AUTHORING_URL?.trim();
      const source = configured || (import.meta.env.DEV ? "/__movcues/sdk-flow-authoring.min.js" : "https://cdn.movcues.com/sdk-flow-authoring.min.js");
      const url = new URL(source, window.location.origin);
      if (url.protocol !== "https:" && !(import.meta.env.DEV && url.protocol === "http:")) throw new Error("Invalid Geo authoring URL.");
      const script = document.createElement("script");
      const unavailable = () => reject(new Error("Geo design tools could not load. Try again."));
      script.onload = () => {
        const authoring = globals.MovcuesFlowAuthoring;
        if (authoring) resolve(authoring);
        else unavailable();
        script.remove();
      };
      script.onerror = () => { script.remove(); unavailable(); };
      script.src = url.href;
      document.head.append(script);
    }).catch(error => { load = undefined; throw error; });
  }
  return load;
}
