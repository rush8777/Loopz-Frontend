import type { ChecklistExperienceDefinition, ExperienceContent, ExperienceDefinition, OnsiteBlock, OnsiteCell, SurveyBranching, SurveyQuestion, WidgetBuilderState } from "../../../types/experiences";
import { isChecklistDefinition, isGuideDefinition, isWidgetDefinition } from "../../../types/experiences";

export type CanvasSelection =
  | { kind: "step"; label: string }
  | { kind: "cell"; label: string; cellId: string }
  | { kind: "block"; label: string; cellId: string; blockId: string; blockType: string };

export type CanvasPart = { builder: WidgetBuilderState; content: ExperienceContent;
  questions?: SurveyQuestion[]; branching?: SurveyBranching;
  checklist?: Pick<ChecklistExperienceDefinition, "title" | "description" | "items" | "behavior" | "completionMessage"> };

export type CanvasProperties = {
  selection: CanvasSelection;
  cell: OnsiteCell | null;
  block: OnsiteBlock | { type: "checklist_task" | "checklist_text" | "checklist_progress" | "checklist_control" | "question" | "survey_controls"; id: string; fontSize?: number; color?: string } | null;
  source: boolean;
  guide?: boolean;
  controlled?: string[];
  release?: string[];
  checklist?: Pick<ChecklistExperienceDefinition, "title" | "description" | "behavior"> & { view: "expanded" | "launcher" | "completion" };
  task?: ChecklistExperienceDefinition["items"][number] | null;
  question?: SurveyQuestion | null;
};

export type CanvasCommand = "edit" | "root" | "parent" | "child" | "format" | "list" | "link" | "cell" | "block" | "action" | "image" | "task" | "checklist" | "question" | "view" | "release-style";
export type CanvasHandle = {
  flush: () => Promise<boolean>;
  command: (command: CanvasCommand, value?: unknown) => void;
};

export function canvasPart(definition: ExperienceDefinition, stepId?: string): CanvasPart | undefined {
  if (isChecklistDefinition(definition)) {
    if (stepId) return;
    const { builder, title, description, items, behavior, completionMessage } = definition;
    return { builder, content: { heading: title, body: description ?? "" }, checklist: { title, description, items, behavior, completionMessage } };
  }
  if (isGuideDefinition(definition)) {
    const step = definition.steps.find(item => item.id === stepId);
    if (step?.builder) return { builder: step.builder, content: step.content };
  } else if (isWidgetDefinition(definition)) {
    if (definition.survey) {
      const step = definition.survey.steps.find(item => item.id === stepId);
      if (step?.builder) return { builder: step.builder, content: step.content, questions: step.questions, branching: step.branching };
    } else if (!stepId && definition.builder) return { builder: definition.builder, content: definition.content };
  }
}

export function installCanvasPart(definition: ExperienceDefinition, part: CanvasPart, stepId?: string): ExperienceDefinition | undefined {
  if (isChecklistDefinition(definition) && !stepId && part.checklist) return { ...definition, ...part.checklist, builder: part.builder };
  const content = { builder: part.builder, content: part.content };
  if (isGuideDefinition(definition) && definition.steps.some(item => item.id === stepId)) {
    return { ...definition, steps: definition.steps.map(step => step.id === stepId ? { ...step, ...content } : step) };
  }
  if (isWidgetDefinition(definition)) {
    const survey = definition.survey;
    if (!survey && !stepId) return { ...definition, ...content };
    if (survey && part.questions && survey.steps.some(item => item.id === stepId)) {
      const steps = survey.steps.map(step => step.id === stepId ? { ...step, ...content, questions: part.questions!, branching: part.branching } : step);
      return { ...definition, content: steps[0].content, survey: { ...survey, steps } };
    }
  }
}

export function isCanvasPart(value: unknown): value is CanvasPart {
  if (!value || typeof value !== "object") return false;
  const part = value as Partial<CanvasPart>;
  return part.builder?.version === 1 && typeof part.builder.html === "string" && part.builder.html.length <= 500_000 &&
    typeof part.builder.css === "string" && part.builder.css.length <= 250_000 &&
    typeof part.builder.projectData === "object" && part.builder.projectData !== null &&
    typeof part.content?.heading === "string" && typeof part.content.body === "string" &&
    (!part.questions || Array.isArray(part.questions) && part.questions.length <= 20) &&
    (!part.checklist || Array.isArray(part.checklist.items) && part.checklist.items.length <= 20);
}
