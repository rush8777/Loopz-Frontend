import { useState } from "react";
import { ArrowDown, ArrowUp, MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Input, Label, Switch } from "@movcues/ui";
import { changeSurveyQuestionType, createSurveyOption } from "../../components/experiences/surveyQuestions";
import type { SurveyQuestion, SurveyStep } from "../../types/experiences";

export function SurveyStepCanvasChip({
  steps,
  selectedStep,
  onSelect,
  onMove,
  onRemove,
  onAdd,
}: {
  steps: SurveyStep[];
  selectedStep: number;
  onSelect: (index: number) => void;
  onMove: (index: number, delta: -1 | 1) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
}) {
  const selected = steps[selectedStep];
  return (
    <nav className="movcues-guide-step-chip" aria-label="Survey step controls">
      <span className="movcues-guide-step-chip__label">Slides</span>
      <div
        className="movcues-guide-step-chip__steps"
        role="group"
        aria-label="Survey slides"
      >
        {steps.map((item, index) => (
          <button
            key={item.id}
            type="button"
            className={
              index === selectedStep
                ? "movcues-guide-step-chip__step movcues-guide-step-chip__step--active"
                : "movcues-guide-step-chip__step"
            }
            aria-current={index === selectedStep ? "step" : undefined}
            aria-label={`${index + 1} ${item.content.heading.trim() || `Slide ${index + 1}`}`}
            title={item.content.heading.trim() || `Slide ${index + 1}`}
            onClick={() => onSelect(index)}
          >
            {index + 1}
          </button>
        ))}
      </div>
      <span className="movcues-guide-step-chip__divider" aria-hidden="true" />
      <span
        className="movcues-guide-step-chip__title"
        title={selected?.content.heading}
      >
        {selected?.content.heading.trim() || `Slide ${selectedStep + 1}`}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="movcues-guide-step-chip__action"
            aria-label={`Actions for slide ${selectedStep + 1}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            disabled={selectedStep === 0}
            onSelect={() => onMove(selectedStep, -1)}
          >
            <ArrowUp />
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={selectedStep === steps.length - 1}
            onSelect={() => onMove(selectedStep, 1)}
          >
            <ArrowDown />
            Move down
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive"
            disabled={steps.length === 1}
            onSelect={() => onRemove(selectedStep)}
          >
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="movcues-guide-step-chip__action"
        aria-label="Add slide"
        onClick={onAdd}
      >
        <Plus />
      </Button>
    </nav>
  );
}
export function SurveyQuestionPanel({
  questions,
  selectedQuestionId,
  onSelect,
  onAdd,
  onChange,
}: {
  questions: SurveyQuestion[];
  selectedQuestionId: string | null;
  onSelect: (id: string | null) => void;
  onAdd: () => void;
  onChange: (questions: SurveyQuestion[]) => void;
}) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const selected =
    questions.find((question) => question.id === selectedQuestionId) ??
    questions[0];
  const update = (transform: (question: SurveyQuestion) => SurveyQuestion) => {
    if (!selected) return;
    onChange(
      questions.map((question) =>
        question.id === selected.id ? transform(question) : question,
      ),
    );
  };
  const moveTo = (targetId: string) => {
    if (!draggedId || draggedId === targetId) return;
    const from = questions.findIndex((question) => question.id === draggedId);
    const to = questions.findIndex((question) => question.id === targetId);
    if (from < 0 || to < 0) return;
    const next = [...questions];
    const [question] = next.splice(from, 1);
    next.splice(to, 0, question);
    onChange(next);
  };
  if (!selected)
    return (
      <div className="rounded-md border border-dashed p-5 text-sm text-muted-foreground">
        Select a question on the canvas, or add one from the Questions menu.
      </div>
    );
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Question order
          </span>
          <Button
            type="button"
            size="icon"
            variant="outline"
            className="size-7"
            aria-label="Add question"
            title="Add question"
            onClick={onAdd}
          >
            <Plus />
          </Button>
        </div>
        <div className="movcues-survey-question-list">
          {questions.map((question, index) => (
            <button
              key={question.id}
              type="button"
              draggable
              onDragStart={() => setDraggedId(question.id)}
              onDragEnd={() => setDraggedId(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                moveTo(question.id);
                setDraggedId(null);
              }}
              onClick={() => onSelect(question.id)}
              className={`flex min-h-9 items-center gap-2 rounded-md border px-2 text-left text-sm ${question.id === selected.id ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted"}`}
              aria-label={`Question ${index + 1}: ${question.label}. Drag to reorder`}
            >
              <span className="text-muted-foreground" aria-hidden="true">
                ⋮⋮
              </span>
              <span className="w-4 text-xs text-muted-foreground">
                {index + 1}
              </span>
              <span className="truncate">
                {question.label || "Untitled question"}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 border-t pt-4">
        <Label>
          Type
          <select
            value={selected.type}
            onChange={(event) =>
              update((question) =>
                changeSurveyQuestionType(
                  question,
                  event.target.value as SurveyQuestion["type"],
                ),
              )
            }
          >
            <option value="single_choice">Single choice</option>
            <option value="multiple_choice">Multiple choice</option>
            <option value="short_text">Short text</option>
            <option value="long_text">Long text</option>
            <option value="rating">Rating</option>
            <option value="nps">NPS</option>
          </select>
        </Label>
        <Label>
          Question
          <Input
            value={selected.label}
            maxLength={500}
            onChange={(event) =>
              update((question) => ({ ...question, label: event.target.value }))
            }
          />
        </Label>
        <label className="flex gap-2">
          <Switch
            checked={selected.required ?? false}
            onCheckedChange={(checked) =>
              update((question) => ({ ...question, required: checked }))
            }
          />
          Required
        </label>
        {(selected.type === "single_choice" ||
          selected.type === "multiple_choice") && (
          <div className="grid gap-2">
            <span className="text-sm font-medium">Options</span>
            {selected.options.map((option, optionIndex) => (
              <Input
                key={option.id}
                aria-label={`Option ${optionIndex + 1}`}
                value={option.label}
                maxLength={200}
                onChange={(event) =>
                  update((question) =>
                    "options" in question
                      ? {
                          ...question,
                          options: question.options.map((item) =>
                            item.id === option.id
                              ? { ...item, label: event.target.value }
                              : item,
                          ),
                        }
                      : question,
                  )
                }
              />
            ))}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                update((question) =>
                  "options" in question
                    ? {
                        ...question,
                        options: [
                          ...question.options,
                          {
                            ...createSurveyOption(`Option ${question.options.length + 1}`),
                          },
                        ],
                      }
                    : question,
                )
              }
            >
              Add option
            </Button>
          </div>
        )}
        {(selected.type === "short_text" || selected.type === "long_text") && (
          <Label>
            Placeholder
            <Input
              value={selected.placeholder ?? ""}
              maxLength={500}
              onChange={(event) =>
                update((question) =>
                  question.type === "short_text" ||
                  question.type === "long_text"
                    ? { ...question, placeholder: event.target.value }
                    : question,
                )
              }
            />
          </Label>
        )}
        {selected.type === "rating" && (
          <div className="grid grid-cols-2 gap-3">
            <Label>
              Minimum
              <Input
                type="number"
                value={selected.min}
                onChange={(event) =>
                  update((question) =>
                    question.type === "rating"
                      ? { ...question, min: Number(event.target.value) }
                      : question,
                  )
                }
              />
            </Label>
            <Label>
              Maximum
              <Input
                type="number"
                value={selected.max}
                onChange={(event) =>
                  update((question) =>
                    question.type === "rating"
                      ? { ...question, max: Number(event.target.value) }
                      : question,
                  )
                }
              />
            </Label>
          </div>
        )}
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="justify-start text-destructive hover:text-destructive"
          onClick={() => {
            const next = questions.filter(
              (question) => question.id !== selected.id,
            );
            onChange(next);
            onSelect(next[0]?.id ?? null);
          }}
        >
          <Trash2 />
          Delete question
        </Button>
      </div>
    </div>
  );
}
