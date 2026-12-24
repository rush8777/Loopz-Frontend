import { useId } from "react";
import { BookOpen, ChevronRight, Compass, FileText, Info, Settings } from "lucide-react";
import { Link } from "react-router-dom";
import { geoAgentPages } from "@/lib/geoAgentNavigation";
import type { GeoAgentDefinition } from "@/types/geoAgent";

const settings = [
  { id: "knowledge", icon: BookOpen, description: "Connect documentation and optionally teach Geo your product interface." },
  { id: "settings", icon: Settings, description: "Customize chat, launcher and audience." },
  { id: "skills", icon: Compass, description: "Connect optional published guides for reliable workflows." },
  { id: "activity", icon: FileText, description: "Review usage, feedback and response performance." },
] as const;
const cardGradients = {
  knowledge: "from-blue-50/90 via-white to-sky-50/70",
  settings: "from-indigo-50/80 via-white to-blue-50/70",
  skills: "from-sky-50/90 via-white to-cyan-50/70",
  activity: "from-slate-50 via-white to-blue-50/60",
} as const;

export function GeoAgentOverview({ definition, editable, hasOtherAgents }: {
  definition: GeoAgentDefinition;
  editable: boolean;
  hasOtherAgents: boolean;
}) {
  const headingId = useId();
  const { geoAgent, targeting } = definition;
  const { appearance } = geoAgent;
  const sources = geoAgent.sourceIds.length;
  const skills = geoAgent.skillIds?.length ?? 0;
  const rules = targeting.pageRules.length;
  const coverage = rules ? `${rules} page ${rules === 1 ? "rule" : "rules"}` : "All pages";
  const summaries = {
    settings: `${!geoAgent.enabled ? "Disabled" : !geoAgent.showLauncher ? "Launcher hidden" : coverage} · ${appearance.presentation === "side" ? (appearance.launcher === "label" ? "Icon + text" : "Icon launcher") : appearance.presentation === "both" ? "Dock + side launcher" : "Command dock"}`,
    knowledge: `${sources} ${sources === 1 ? "source" : "sources"} selected`,
    skills: `${skills} ${skills === 1 ? "skill" : "skills"} selected`,
    activity: editable ? undefined : "Admin access",
  };

  return <div className="min-w-0 space-y-4">
    <nav id="geo-agent-settings" tabIndex={-1} aria-labelledby={headingId} className="scroll-mt-16 overflow-hidden rounded-lg border bg-card focus-visible:outline-2 focus-visible:outline-ring">
      <div className="border-b px-4 py-4 sm:px-5">
        <h2 id={headingId} className="text-base font-semibold">Manage agent</h2><p className="mt-1 text-xs text-muted-foreground">Connect knowledge, customize, test and publish. Scanning pages and connecting guides are optional for text answers.</p>
      </div>
      <ul className="grid grid-cols-2 gap-3 p-3 sm:gap-4 sm:p-4">
        {settings.filter(item => item.id !== "knowledge" || editable).map(({ id, icon: Icon, description }) => {
          const page = geoAgentPages.find(item => item.id === id)!;
          const detailId = `${headingId}-${id}`;
          return <li key={id}>
            <Link to={page.path} aria-label={page.label} aria-describedby={detailId}
              className={`group relative flex min-h-36 h-full flex-col items-start gap-3 rounded-lg border bg-linear-to-br ${cardGradients[id]} p-4 transition-colors hover:border-primary/30 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:p-5`}>
              <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-primary/10 bg-primary/5 text-primary">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{page.label}</span>
                <span id={detailId} className="mt-1 block text-xs leading-relaxed text-[var(--text-secondary)]">
                  {description}{summaries[id] && <span className="mt-1 block font-medium text-foreground">{summaries[id]}</span>}
                </span>
              </span>
              <ChevronRight className="absolute right-4 top-4 size-4 text-muted-foreground transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </li>;
        })}
      </ul>
    </nav>
    {hasOtherAgents && <p className="flex gap-2 rounded-lg border bg-muted/35 px-4 py-3 text-xs leading-relaxed text-[var(--text-secondary)]">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>This site also has legacy agents. When targeting overlaps, visitors see one eligible launcher based on delivery priority and agent ID.</span>
    </p>}
  </div>;
}
