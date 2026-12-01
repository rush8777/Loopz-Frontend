import { useId } from "react";
import { BookOpen, ChevronRight, Compass, FileText, Info, LayoutTemplate, Workflow } from "lucide-react";
import { Link } from "react-router-dom";
import { geoAgentPages } from "@/lib/geoAgentNavigation";
import type { GeoAgentDefinition } from "@/types/geoAgent";

const settings = [
  { id: "appearance", icon: LayoutTemplate, description: "Customize the widget, launcher, and welcome message." },
  { id: "knowledge", icon: BookOpen, description: "Choose the sources the agent can use to answer questions." },
  { id: "skills", icon: Compass, description: "Set up guide recommendations and interactive walkthroughs." },
  { id: "behaviour", icon: Workflow, description: "Control where the agent appears and who can see it." },
  { id: "conversations", icon: FileText, description: "Review conversations, feedback, and response performance." },
] as const;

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
    appearance: appearance.launcher === "label" ? "Icon + text" : "Icon launcher",
    knowledge: `${sources} ${sources === 1 ? "source" : "sources"} selected`,
    skills: `${skills} ${skills === 1 ? "skill" : "skills"} selected`,
    behaviour: !geoAgent.enabled ? "Disabled" : !geoAgent.showLauncher ? "Launcher hidden" : coverage,
    conversations: editable ? undefined : "Admin access",
  };

  return <div className="min-w-0 space-y-4">
    <nav id="geo-agent-settings" tabIndex={-1} aria-labelledby={headingId} className="scroll-mt-16 overflow-hidden rounded-lg border bg-card focus-visible:outline-2 focus-visible:outline-ring">
      <div className="border-b px-4 py-4 sm:px-5">
        <h2 id={headingId} className="text-base font-semibold">Manage agent</h2>
      </div>
      <ul className="divide-y">
        {settings.filter(item => item.id !== "knowledge" || editable).map(({ id, icon: Icon, description }) => {
          const page = geoAgentPages.find(item => item.id === id)!;
          const detailId = `${headingId}-${id}`;
          return <li key={id}>
            <Link to={page.path} aria-label={page.label} aria-describedby={detailId}
              className="group flex items-center gap-3 px-4 py-4 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:gap-4 sm:px-5">
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-primary/10 bg-primary/5 text-primary">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-foreground">{page.label}</span>
                <span id={detailId} className="mt-0.5 block text-xs leading-relaxed text-[var(--text-secondary)]">
                  {description}{summaries[id] && <span className="mt-1 block font-medium text-foreground">{summaries[id]}</span>}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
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
