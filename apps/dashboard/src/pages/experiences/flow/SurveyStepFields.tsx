import { Switch } from "@movcues/ui";
import { Button, Input } from "@movcues/ui";
import type { SurveyQuestion, SurveyStep } from "../../../types/experiences";
import { changeSurveyQuestionType, createSurveyOption, createSurveyQuestion } from "../../../components/experiences/surveyQuestions";
import { moveStep, surveyConditionError } from "./flowGraph";

const types: Record<SurveyQuestion["type"], string> = {
  single_choice: "Single choice", multiple_choice: "Multiple choice", short_text: "Short text",
  long_text: "Long text", rating: "Rating", nps: "NPS",
};

export function SurveyStepFields({ step, onChange, onProblem }: {
  step: SurveyStep; onChange: (step: SurveyStep) => void; onProblem: (message: string) => void;
}) {
  const questionChanged = (id: string, next?: SurveyQuestion) => {
    if (next?.type === "rating" && (next.min < 0 || next.max > 100 || next.max <= next.min || next.max - next.min > 20)) {
      onProblem("Choose an ascending rating range from 0 to 100 with at most 21 choices.");
      return;
    }
    const rules = step.branching?.rules ?? [];
    const invalid = rules.filter(rule => rule.questionId === id && (!next || surveyConditionError(next, rule)));
    if (invalid.length && !window.confirm(`This change removes ${invalid.length} dependent condition(s). Continue?`)) return;
    onProblem("");
    onChange({
      ...step,
      questions: step.questions.flatMap(question => question.id !== id ? [question] : next ? [next] : []),
      branching: step.branching && { ...step.branching, rules: rules.filter(rule => !invalid.includes(rule)) },
    });
  };
  return <section className="space-y-3 p-3" aria-label="Survey content">
    <label className="grid gap-1 text-sm">Heading
      <Input value={step.content.heading} maxLength={500} onChange={event => onChange({ ...step, content: { ...step.content, heading: event.target.value } })}/>
    </label>
    <label className="grid gap-1 text-sm">Description
      <textarea className="rounded-md border bg-background p-2" value={step.content.body} maxLength={2000}
        onChange={event => onChange({ ...step, content: { ...step.content, body: event.target.value } })}/>
    </label>
    {step.questions.map((question, index) => <fieldset key={question.id} className="space-y-2 rounded-md border p-2">
      <legend className="px-1 text-sm font-medium">Question {index + 1}</legend>
      <label className="grid gap-1 text-sm">Question type
        <select className="rounded border bg-background p-1" value={question.type}
          onChange={event => questionChanged(question.id, changeSurveyQuestionType(question, event.target.value as SurveyQuestion["type"]))}>
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Question label
        <Input defaultValue={question.label} key={question.label} maxLength={500} onBlur={event => {
          const label = event.target.value.trim();
          if (label && label !== question.label) questionChanged(question.id, { ...question, label });
          else event.target.value = question.label;
        }}/>
      </label>
      <label className="flex gap-2 text-sm"><Switch  checked={Boolean(question.required)}
        onCheckedChange={event => questionChanged(question.id, { ...question, required: event })}/> Required</label>
      {"options" in question && <>
        {question.options.map((option, optionIndex) => <div key={option.id} className="flex items-end gap-1">
          <label className="grid min-w-0 flex-1 gap-1 text-sm">Option {optionIndex + 1}
            <Input defaultValue={option.label} key={option.label} maxLength={200} onBlur={event => {
              const label = event.target.value.trim();
              if (label && label !== option.label) questionChanged(question.id, { ...question, options: question.options.map(item => item.id === option.id ? { ...item, label } : item) });
              else event.target.value = option.label;
            }}/>
          </label>
          <Button size="sm" variant="ghost" disabled={optionIndex === 0} aria-label={`Move option ${optionIndex + 1} earlier`}
            onClick={() => questionChanged(question.id, { ...question, options: moveStep(question.options, optionIndex, -1) })}>↑</Button>
          <Button size="sm" variant="ghost" disabled={question.options.length <= 1} aria-label={`Remove option ${optionIndex + 1}`}
            onClick={() => questionChanged(question.id, { ...question, options: question.options.filter(item => item.id !== option.id) })}>Remove</Button>
        </div>)}
        <Button size="sm" variant="outline" disabled={question.options.length >= 20}
          onClick={() => questionChanged(question.id, { ...question, options: [...question.options, createSurveyOption(`Option ${question.options.length + 1}`)] })}>Add option</Button>
      </>}
      {(question.type === "short_text" || question.type === "long_text") && <>
        <label className="grid gap-1 text-sm">Placeholder<Input value={question.placeholder ?? ""} maxLength={500}
          onChange={event => questionChanged(question.id, { ...question, placeholder: event.target.value })}/></label>
        <label className="grid gap-1 text-sm">Character limit<Input type="number" min={1} max={10000} defaultValue={question.maxLength}
          key={question.maxLength} onBlur={event => {
            const maxLength = event.target.valueAsNumber;
            if (Number.isInteger(maxLength) && maxLength >= 1 && maxLength <= 10000) questionChanged(question.id, { ...question, maxLength });
            else event.target.value = String(question.maxLength ?? "");
          }}/></label>
      </>}
      {question.type === "rating" && <div className="grid grid-cols-2 gap-2">
        {(["min", "max"] as const).map(key => <label key={key} className="grid gap-1 text-sm">{key === "min" ? "Minimum" : "Maximum"}
          <Input type="number" min={0} max={100} defaultValue={question[key]} key={question[key]} onBlur={event => {
            const value = event.target.valueAsNumber;
            if (Number.isInteger(value) && value !== question[key]) questionChanged(question.id, { ...question, [key]: value });
            event.target.value = String(question[key]);
          }}/>
        </label>)}
      </div>}
      <div className="flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" disabled={index === 0}
          onClick={() => onChange({ ...step, questions: moveStep(step.questions, index, -1) })}>Move up</Button>
        <Button size="sm" variant="ghost" disabled={index === step.questions.length - 1}
          onClick={() => onChange({ ...step, questions: moveStep(step.questions, index, 1) })}>Move down</Button>
        <Button size="sm" variant="ghost" onClick={() => questionChanged(question.id)}>Remove question</Button>
      </div>
    </fieldset>)}
    <Button size="sm" variant="outline" disabled={step.questions.length >= 20}
      onClick={() => onChange({ ...step, questions: [...step.questions, createSurveyQuestion("single_choice")] })}>Add question</Button>
  </section>;
}
