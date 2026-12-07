import {
  Background, BaseEdge, EdgeLabelRenderer, Handle, MarkerType, Position, ReactFlow,
  ReactFlowProvider, getBezierPath, useNodesState, useReactFlow,
  type Edge, type EdgeProps, type Node, type NodeProps,
} from "@xyflow/react";
import { Button } from "@movcues/ui";
import { ArrowLeft, ArrowRight, Check, CirclePlay, Copy, ExternalLink, Focus, LocateFixed, Minus, PanelLeftOpen, Plus, Route, ScanLine, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { EventDefinitionSummary, PageDefinition } from "../../../types/api";
import type { Experience, ExperienceDefinition, GuideStep, GuideStepPattern, SurveyConfig, SurveyStep } from "../../../types/experiences";
import { isGuideDefinition, isWidgetDefinition } from "../../../types/experiences";
import { guideStepPage, END, moveStep, projectFlow, START, stepNodeId, surveyFlowError, type FlowConnection, type FlowStep } from "./flowGraph";
import { SurveyStepFields } from "./SurveyStepFields";
import { SurveyFlowTools } from "./SurveyFlowTools";
import { FlowPreview, previewPayload } from "./FlowPreview";
import { ManualCanvas } from "./ManualCanvas";
import { CanvasDesignProperties } from "./CanvasProperties";
import { canvasPart, type CanvasHandle, type CanvasPart, type CanvasProperties, type CanvasSelection } from "./manualCanvas";
import { FlowGeo } from "./FlowGeo";
import type { FlowAiScope } from "./flowAuthoring";
import type { ComponentProps, MutableRefObject } from "react";
import { GuidePresentationSettings, GuideProgression, SurveyBranchSettings } from "./FlowProperties";
import "@xyflow/react/dist/style.css";
import "./experienceFlow.css";

const nodeWidth = 292;
const nodeHeight = 266;
const editorWidth = 426;
const editorHeight = 423;
const column = nodeWidth + 152;
const terminalWidth = 104;
const terminalHeight = 42;

type StepNode = Node<{
  step: FlowStep;
  payload: string;
  manual?: ComponentProps<typeof ManualCanvas>;
  edit?: () => void;
  live?: () => void;
}, "step">;
type TerminalNode = Node<{ label: string; end?: boolean }, "terminal">;
type CanvasNode = StepNode | TerminalNode;
type CanvasEdge = Edge<{
  connection: FlowConnection;
  lane?: number;
  onSelect: () => void;
  onInsert?: () => void;
}, "flow">;
type Selection = { kind: "step" | "connection"; id: string } | { kind: "add"; index: number };
type Props = {
  experience: Experience;
  definition: ExperienceDefinition;
  events?: EventDefinitionSummary[];
  pages?: PageDefinition[];
  editable: boolean;
  onOpenLive: (stepId?: string) => void;
  onOpenSettings: () => void;
  onSelectStep: (stepId?: string) => void;
  onChange: (definition: ExperienceDefinition) => void;
  onSaveTemplate?: (stepId?: string) => void;
  geo?: Pick<ComponentProps<typeof FlowGeo>, "revision" | "onRequest" | "onApply" | "undo" | "redo">;
  onProposeSurvey?: (prompt: string) => Promise<SurveyConfig>;
  manualHandle?: MutableRefObject<CanvasHandle | null>;
  onManualChange?: (stepId: string | undefined, part: CanvasPart, expected: string, typing: boolean) => boolean;
  onManualPending?: (pending: boolean) => void;
  onManualSelection?: (stepId: string | undefined, selection: CanvasSelection | null) => void;
  history?: { undo?: () => void; redo?: () => void };
  onCreateGuideStep: (pattern: GuideStepPattern) => GuideStep;
};

function StepCard({ data, selected }: NodeProps<StepNode>) {
  const { step, payload } = data;
  return (
    <article className="flow-card" data-selected={selected} data-editing={Boolean(data.manual)}>
      {step.index !== undefined && <>
        <Handle type="target" position={Position.Left} isConnectable={false}/>
        <Handle type="source" position={Position.Right} isConnectable={false}/>
        <Handle type="source" id="branch-out" position={Position.Bottom} className="flow-branch-handle flow-branch-out" isConnectable={false}/>
        <Handle type="target" id="branch-in" position={Position.Bottom} className="flow-branch-handle flow-branch-in" isConnectable={false}/>
      </>}
      <header className="flow-card-header flow-node-drag">
        {step.index !== undefined && <span className="flow-card-index">{step.index + 1}</span>}
        <div className="flow-card-name">
          <div title={step.label}>{step.label}</div>
          <span>{step.format}</span>
        </div>
      </header>
      {data.manual ? <ManualCanvas {...data.manual}/> : <FlowPreview payload={payload} label={step.label}/>}
      <footer className="flow-card-footer">
        {step.needsTarget ? <>
          <span className="flow-target" data-missing={!step.target}><span className="flow-dot"/>{step.target ? "Target set" : "Select target"}</span>
          {step.target?.targetContext?.pagePath && <span className="flow-path" title={step.target.targetContext.pagePath}>{step.target.targetContext.pagePath}</span>}
        </> : step.index === undefined ? <span className="flow-target"><span className="flow-dot"/>Standalone</span> : null}
        <div className="flow-card-actions nodrag nopan">
          {data.edit && <button type="button" onClick={event => { event.stopPropagation(); data.edit?.(); }}>
            {data.manual ? "Done editing" : "Edit design"}
          </button>}
          {data.live && <button type="button" onClick={event => { event.stopPropagation(); data.live?.(); }}>Live Editor</button>}
        </div>
      </footer>
    </article>
  );
}

function Terminal({ data }: NodeProps<TerminalNode>) {
  return (
    <div className="flow-terminal">
      {data.end ? <>
        <Handle type="target" position={Position.Left} isConnectable={false}/>
        <Handle type="target" position={Position.Bottom} id="branch-in" className="flow-branch-handle" isConnectable={false}/>
        <Check size={15}/>
      </> : <>
        <Handle type="source" position={Position.Right} isConnectable={false}/>
        <CirclePlay size={15}/>
      </>}
      {data.label}
    </div>
  );
}

function FlowEdge({ id, data, sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, markerEnd, selected }: EdgeProps<CanvasEdge>) {
  if (!data) return null;
  const { connection, lane } = data;
  const branchY = Math.max(sourceY, targetY) + 64 + (lane ?? 0) * 37;
  const turn = 19;
  const forward = targetX >= sourceX ? 1 : -1;
  const [regular, centerX, centerY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const [path, x, y] = lane === undefined || Math.abs(targetX - sourceX) < 2 * turn
    ? [regular, centerX, centerY]
    : [`M ${sourceX} ${sourceY} V ${branchY - turn} Q ${sourceX} ${branchY} ${sourceX + forward * turn} ${branchY}
      H ${targetX - forward * turn} Q ${targetX} ${branchY} ${targetX} ${branchY - turn} V ${targetY}`, (sourceX + targetX) / 2, branchY];
  const invalid = "invalid" in connection && connection.invalid;
  const color = invalid ? "var(--flow-alert)" : selected || connection.kind === "rule" ? "var(--flow-accent)" : "var(--flow-line)";
  return <>
    <BaseEdge id={id} path={path} markerEnd={markerEnd} style={{ stroke: color, strokeWidth: selected ? 2.2 : 1.5, strokeDasharray: invalid ? "3 4" : undefined }}/>
    <EdgeLabelRenderer>
      {(connection.label || data.onInsert) && <div className="flow-edge-label nodrag nopan" style={{ transform: `translate(-50%,-50%) translate(${x}px,${y}px)` }}>
        {connection.label && <button type="button" className="flow-edge-button" title={connection.label}
          aria-label={`Configure ${connection.kind === "rule" ? `rule ${connection.order + 1}: ` : ""}${connection.label}`}
          aria-pressed={selected ?? false} data-selected={selected} data-branch={connection.kind === "rule"} data-invalid={invalid}
          onClick={event => { event.stopPropagation(); data.onSelect(); }}>{connection.kind === "rule" && <span>{connection.order + 1}</span>}{connection.label}</button>}
        {data.onInsert && <button type="button" className="flow-insert" aria-label="Insert guide step" onClick={event => {
          event.stopPropagation();
          data.onInsert?.();
        }}><Plus size={14}/></button>}
      </div>}
    </EdgeLabelRenderer>
  </>;
}

const nodeTypes = { step: StepCard, terminal: Terminal };
const edgeTypes = { flow: FlowEdge };
const sameOrder = (nodes: CanvasNode[], next: CanvasNode[]) =>
  nodes.length === next.length && nodes.every((node, index) => node.id === next[index].id);

function Canvas({ experience, definition, events = [], pages = [], editable, onOpenLive, onOpenSettings, onSelectStep, onChange, onCreateGuideStep, onProposeSurvey, onSaveTemplate, geo, manualHandle, onManualChange, onManualSelection, onManualPending, history }: Props) {
  const graph = useMemo(() => projectFlow(experience, definition), [experience, definition]);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [problem, setProblem] = useState("");
  const [geoOpen, setGeoOpen] = useState(false);
  const [geoWidth, setGeoWidth] = useState(320);
  const [wholeFlow, setWholeFlow] = useState(false);
  const [focused, setFocused] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [properties, setProperties] = useState<CanvasProperties | null>(null);
  const viewportBeforeEditing = useRef<ReturnType<ReturnType<typeof useReactFlow>["getViewport"]> | undefined>(undefined);
  const navigation = useRef(0);
  const [preview, setPreview] = useState<ExperienceDefinition>();
  const [arranging, setArranging] = useState(false);
  const arrangementTimer = useRef<number | undefined>(undefined);
  const panelRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLElement>(null);
  const reactFlow = useReactFlow<CanvasNode, CanvasEdge>();
  const reduceMotion = () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 230 : 0;
  const guide = isGuideDefinition(definition) ? definition : undefined;
  const widget = isWidgetDefinition(definition) ? definition : undefined;
  const survey = widget?.survey;
  const structuredSurvey = survey?.presentation === "structured";
  const connection = selection?.kind === "connection" ? graph.connections.find(edge => edge.id === selection.id) : undefined;
  const active = selection?.kind === "step" ? graph.steps.find(step => step.id === selection.id)
    : connection && "stepId" in connection ? graph.steps.find(step => step.stepId === connection.stepId) : undefined;
  const activeGuide = active?.stepId ? guide?.steps.find(step => step.id === active.stepId) : undefined;
  const count = graph.steps.length;
  const selectedStep = selection?.kind === "step" ? active : undefined;
  const flowScope: FlowAiScope | undefined = active?.stepId && selectedStep && !wholeFlow
    ? { kind: "step", stepId: active.stepId }
    : wholeFlow && graph.steps[0]?.stepId
      ? { kind: "flow", stepId: graph.steps[0].stepId }
      : count === 1 && !graph.steps[0].stepId ? { kind: "widget" } : undefined;
  const displayDefinition = preview ?? definition;
  const allowManual = editable && experience.builderMode === "onsite" && !experience.guidedCapturePending
    && !structuredSurvey && !preview && Boolean(manualHandle && onManualChange);
  const canEditDesign = (step: FlowStep) => {
    const builder = canvasPart(definition, step.stepId)?.builder;
    const data = builder?.projectData.movcues as { onsiteDocument?: unknown; authoringSurface?: unknown } | undefined;
    return allowManual && Boolean(data?.onsiteDocument || data?.authoringSurface === "source");
  };
  const closeEditor = () => {
    setEditing(undefined);
    setProperties(null);
    onManualSelection?.(undefined, null);
    const viewport = viewportBeforeEditing.current;
    viewportBeforeEditing.current = undefined;
    if (viewport) void reactFlow.setViewport(viewport, { duration: reduceMotion() });
  };
  const leaveEditor = async (next: () => void) => {
    const requested = ++navigation.current;
    if (editing && manualHandle?.current && !await manualHandle.current.flush()) {
      setProblem("Resolve the design validation problems before leaving this widget.");
      return;
    }
    if (requested !== navigation.current) return;
    if (editing) closeEditor();
    next();
  };
  const editDesign = (step: FlowStep) => {
    if (!canEditDesign(step)) return;
    if (editing === step.id) { void leaveEditor(() => {}); return; }
    void leaveEditor(() => {
      viewportBeforeEditing.current = reactFlow.getViewport();
      setPreview(undefined);
      setProblem("");
      setWholeFlow(false);
      setSelection({ kind: "step", id: step.id });
      setEditing(step.id);
      const node = reactFlow.getNode(step.id);
      if (!node) return;
      const zoom = (canvasRef.current?.clientWidth ?? 700) >= 800 ? 1.13 : 0.90;
      const offset = (canvasRef.current?.clientWidth ?? 0) >= 690 ? 114 / zoom : 0;
      void reactFlow.setCenter(node.position.x + editorWidth / 2 + offset, node.position.y + editorHeight / 2, { zoom, duration: reduceMotion() });
    });
  };
  const dragging = useRef(false);
  useEffect(() => { onSelectStep(active?.stepId); }, [active?.stepId, onSelectStep]);

  // Keep imperative node actions current without rebuilding the graph when
  // the editor reports a selection or typing transaction.
  const actions = useRef({ editDesign, onOpenLive, onManualChange, onManualSelection, onManualPending, history });
  useEffect(() => { actions.current = { editDesign, onOpenLive, onManualChange, onManualSelection, onManualPending, history }; });
  const layout = useMemo((): CanvasNode[] => {
    const steps: CanvasNode[] = graph.steps.map((step, index) => {
      const isEditing = editing === step.id && !preview && !!manualHandle;
      const part = isEditing ? canvasPart(definition, step.stepId) : undefined;
      const payload = JSON.stringify(previewPayload(experience, displayDefinition, step));
      return {
        id: step.id, type: "step", position: { x: index * column, y: 0 }, width: isEditing ? editorWidth : nodeWidth, height: isEditing ? editorHeight : nodeHeight,
        dragHandle: ".flow-node-drag", draggable: !isEditing,
        ariaLabel: step.index === undefined ? step.label : `Step ${step.index + 1}: ${step.label}`,
        data: {
          step, payload,
          edit: canEditDesign(step) && !arranging ? () => actions.current.editDesign(step) : undefined,
          live: editable ? () => actions.current.onOpenLive(step.stepId) : undefined,
          manual: part && manualHandle ? {
            label: step.label, payload, part, experienceId: experience.id, stepId: step.stepId,
            revision: experience.draftVersion?.revision ?? 1, handle: manualHandle,
            onChange: (next, expected, typing) => actions.current.onManualChange?.(step.stepId, next, expected, typing) ?? false,
            onSelection: properties => {
              setProperties(properties);
              actions.current.onManualSelection?.(step.stepId, properties?.selection ?? null);
            },
            onPending: pending => actions.current.onManualPending?.(pending),
            onHistory: direction => actions.current.history?.[direction]?.(),
          } : undefined,
        },
      };
    });
    if (!graph.terminal) return steps;
    const y = (nodeHeight - terminalHeight) / 2;
    return [
      { id: START, type: "terminal", position: { x: -terminalWidth - 88, y }, width: terminalWidth, height: terminalHeight,
        data: { label: "Start" }, draggable: false, selectable: false, focusable: false },
      ...steps,
      { id: END, type: "terminal", position: { x: (steps.length - 1) * column + nodeWidth + 146, y }, width: terminalWidth,
        height: terminalHeight, data: { label: graph.terminal, end: true }, draggable: false, selectable: false, focusable: false },
    ];
  }, [graph, displayDefinition, experience, definition, editing, preview, manualHandle, allowManual, editable, arranging]);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(layout);

  useEffect(() => {
    setNodes(previous => {
      const preserve = sameOrder(previous, layout);
      return layout.map((node, index) => ({
        ...node, position: preserve ? previous[index].position : node.position, selected: node.id === active?.id,
      }));
    });
  }, [layout, active?.id, setNodes]);

  const fit = () => {
    if (editing) { void leaveEditor(() => setFocused(undefined)); return; }
    setFocused(undefined);
    const bounds = reactFlow.getNodesBounds(reactFlow.getNodes());
    const maxLane = edges.reduce((max, edge) => Math.max(max, edge.data?.lane ?? -1), -1);
    void reactFlow.fitBounds({ ...bounds, height: bounds.height + (maxLane >= 0 ? 86 + maxLane * 37 : 0) }, { padding: 0.15, duration: reduceMotion() });
  };
  const centerAfterArrangement = () => {
    animateArrangement();
    setNodes(layout.map(node => ({ ...node, selected: node.id === active?.id })));
    requestAnimationFrame(fit);
  };
  const animateArrangement = () => {
    const duration = reduceMotion();
    if (!duration) return;
    clearTimeout(arrangementTimer.current);
    setArranging(true);
    arrangementTimer.current = window.setTimeout(() => setArranging(false), duration);
  };
  useEffect(() => () => clearTimeout(arrangementTimer.current), []);
  const select = (next: Selection | null) => {
    if (editing && (next?.kind !== "step" || next.id !== editing)) {
      void leaveEditor(() => {
        setSelection(next);
        setFocused(undefined);
        if (next?.kind === "step") setWholeFlow(false);
        setProblem("");
      });
      return;
    }
    setProblem("");
    setSelection(next);
    if (next?.kind === "step") setWholeFlow(false);
    if (next?.kind !== "step" || next.id !== focused) setFocused(undefined);
  };

  const byId = new Map(layout.map(node => [node.id, node.position.x]));
  const edges: CanvasEdge[] = graph.connections.map(connection => {
    const index = graph.steps.findIndex(step => step.id === connection.from);
    const longDefault = connection.kind === "default" && (byId.get(connection.to) ?? 0) - (byId.get(connection.from) ?? 0) > column + 1;
    const lane = connection.kind === "rule" ? connection.lane + 1 : longDefault ? 0 : undefined;
    const insert = guide && editable && count < 20 ? () => select({ kind: "add", index: index + 1 }) : undefined;
    return {
      id: connection.id, source: connection.from, target: connection.to, type: "flow",
      sourceHandle: lane === undefined ? undefined : "branch-out", targetHandle: lane === undefined ? undefined : "branch-in",
      markerEnd: { type: MarkerType.ArrowClosed, width: 15, height: 15, color: connection.kind === "rule" ? "#2a797a" : "#8c9eb3" },
      selected: selection?.kind === "connection" && selection.id === connection.id,
      focusable: connection.kind !== "start", selectable: connection.kind !== "start",
      ariaLabel: connection.label,
      data: { connection, lane, onSelect: () => select({ kind: "connection", id: connection.id }), onInsert: insert },
    };
  });

  const changeGuide = (steps: GuideStep[]) => { if (guide && editable) onChange({ ...guide, steps }); };
  const changeGuideStep = (step: GuideStep) => {
    if (guide) {
      changeGuide(guide.steps.map(item => item.id === step.id ? step : item));
      requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
    }
  };
  const changeSurveyStep = (next: SurveyStep) => {
    if (editable && widget && survey) onChange({ ...widget, survey: {
      ...survey, steps: survey.steps.map(step => step.id === next.id ? next : step),
    } });
  };
  const addSurveyStep = () => {
    if (!structuredSurvey || !survey || !widget || !editable || count >= 20) return;
    const id = `step_${crypto.randomUUID()}`;
    onChange({ ...widget, survey: { ...survey, steps: [...survey.steps, { id, content: { heading: "", body: "" }, questions: [] }] } });
    select({ kind: "step", id: stepNodeId(id) });
  };
  const move = (delta: -1 | 1) => {
    if (active?.index === undefined) return;
    if (guide) {
      animateArrangement();
      changeGuide(moveStep(guide.steps, active.index, delta));
    }
    if (survey && widget && editable) {
      const candidate = { ...survey, steps: moveStep(survey.steps, active.index, delta) };
      const error = surveyFlowError(candidate);
      if (error) setProblem(error);
      else {
        animateArrangement();
        onChange({ ...widget, survey: candidate });
      }
    }
  };
  const remove = () => {
    if (!active || count <= 1 || !editable) return;
    if (survey && widget) {
      const remaining = survey.steps.filter(step => step.id !== active.stepId);
      const dependentCount = remaining.reduce((total, step) => total
        + (step.branching?.rules.filter(rule => rule.nextStepId === active.stepId).length ?? 0)
        + Number(step.branching?.defaultNextStepId === active.stepId), 0);
      if (dependentCount && !structuredSurvey) {
        setProblem("Update any paths that lead to this slide before removing it.");
        return;
      }
      const dependentNotice = dependentCount ? ` This also removes ${dependentCount} incoming connection(s).` : "";
      if (!window.confirm(`Remove ?${active.label}? from the survey?${dependentNotice}`)) return;
      const candidate = { ...survey, steps: remaining.map(step => step.branching ? {
        ...step, branching: {
          rules: step.branching.rules.filter(rule => rule.nextStepId !== active.stepId),
          defaultNextStepId: step.branching.defaultNextStepId === active.stepId ? undefined : step.branching.defaultNextStepId,
        },
      } : step) };
      const error = surveyFlowError(candidate);
      if (error) { setProblem(error); return; }
      onChange({ ...widget, survey: candidate });
    } else if (guide) {
      if (!window.confirm(`Remove “${active.label}” from the guide?`)) return;
      changeGuide(guide.steps.filter(step => step.id !== active.stepId));
    }
    select(null);
  };
  const add = (pattern: GuideStepPattern) => {
    if (selection?.kind !== "add" || !guide || count >= 20) return;
    const step = onCreateGuideStep(pattern);
    const steps = [...guide.steps];
    steps.splice(selection.index, 0, step);
    changeGuide(steps);
    select({ kind: "step", id: stepNodeId(step.id) });
    requestAnimationFrame(() => {
      const position = selection.index * column;
      void reactFlow.setCenter(position + nodeWidth / 2, nodeHeight / 2, { zoom: Math.max(reactFlow.getZoom(), 0.85), duration: reduceMotion() });
    });
  };
  const duplicate = () => {
    if (!activeGuide || !guide || active?.index === undefined || count >= 20) return;
    const newId = onCreateGuideStep(activeGuide.pattern ?? "anchored_card").id;
    const label = `${(activeGuide.label || activeGuide.content.heading || "Step").slice(0, 75).trimEnd()} copy`;
    const steps = [...guide.steps];
    steps.splice(active.index + 1, 0, { ...activeGuide, id: newId, label });
    changeGuide(steps);
    select({ kind: "step", id: stepNodeId(newId) });
  };

  const inspectorKey = selection?.kind === "add" ? `add:${selection.index}` : selection?.id;
  useEffect(() => {
    if (inspectorKey) panelRef.current?.focus({ preventScroll: true });
  }, [inspectorKey]);

  const before = active?.index !== undefined && active.index > 0;
  const after = active?.index !== undefined && active.index < count - 1;
  const empty = count === 0;
  const pending = experience.guidedCapturePending;
  const activePath = guideStepPage(activeGuide) || active?.target?.targetContext?.pagePath;
  const inspectorOpen = !!editing || !focused && (!!active || selection?.kind === "add");
  const resetFocus = () => {
    select(null);
    const node = active && canvasRef.current?.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(active.id)}"]`);
    (node || canvasRef.current)?.focus({ preventScroll: true });
  };

  const focusWidget = (id: string) => {
    if (editing === id) {
      setGeoOpen(true);
      setFocused(id);
      requestAnimationFrame(() => {
        const node = reactFlow.getNode(id);
        const width = canvasRef.current?.clientWidth ?? 700;
        if (!node) return;
        const zoom = width >= 850 ? 1.13 : 0.9;
        const offset = width >= 690 ? 120 / zoom : 0;
        void reactFlow.setCenter(node.position.x + editorWidth / 2 + offset, node.position.y + editorHeight / 2, { zoom, duration: reduceMotion() });
      });
      return;
    }
    setSelection({ kind: "step", id });
    setWholeFlow(false);
    setGeoOpen(true);
    setFocused(id);
    requestAnimationFrame(() => {
      const node = reactFlow.getNode(id);
      if (!node) return;
      const bounds = reactFlow.getNodesBounds([node]);
      void reactFlow.setCenter(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, { zoom: 1.35, duration: reduceMotion() });
    });
  };

  return (
    <div className="flow-workspace">
      {geo && count > 0 && <aside className="flow-geo-panel" aria-label="Geo" hidden={!geoOpen} style={{ width: geoWidth }}>
        <FlowGeo {...geo} definition={definition} scope={flowScope} entireFlow={wholeFlow}
          scopeLabel={flowScope?.kind === "flow" ? "Editing entire flow" : selectedStep?.label ?? (flowScope ? graph.steps[0].label : "Select a step")}
          canEditFlow={Boolean(graph.steps[0]?.stepId)} setEntireFlow={setWholeFlow}
          onClose={() => setGeoOpen(false)} onPreview={candidate => {
            if (candidate && manualHandle?.current) {
              void manualHandle.current.flush().then(valid => {
                if (valid) setPreview(candidate);
                else setProblem("Finish the active design edit before comparing a proposal.");
              });
            } else setPreview(candidate);
          }}/>
        <input type="range" min={250} max={480} step={10} value={geoWidth} className="flow-geo-resize"
          aria-label="Geo panel width" onChange={event => setGeoWidth(Number(event.target.value))}/>
      </aside>}
    <section ref={canvasRef} tabIndex={-1} aria-label="Experience flow canvas" className="experience-flow" data-arranging={arranging} onKeyDown={event => {
      if (event.key === "Escape" && selection) { event.stopPropagation(); resetFocus(); }
    }}>
      <ReactFlow<CanvasNode, CanvasEdge>
        nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        onNodesChange={onNodesChange} onNodeClick={(_, node) => {
          if (!dragging.current && node.type === "step") select({ kind: "step", id: node.id });
        }}
        onEdgeClick={(_, edge) => { if (edge.data?.connection.kind !== "start") select({ kind: "connection", id: edge.id }); }}
        onNodeDragStart={() => { dragging.current = true; setArranging(false); }}
        onNodeDragStop={() => { dragging.current = false; }}
        onPaneClick={() => select(null)} nodesConnectable={false}
        panOnScroll zoomOnScroll={false} zoomOnDoubleClick={false} minZoom={0.12} maxZoom={1.65}
        deleteKeyCode={null} selectionKeyCode={null} multiSelectionKeyCode={null}
        elevateEdgesOnSelect={false} onlyRenderVisibleElements={!editing} fitView fitViewOptions={{ padding: 0.15, maxZoom: 1 }}
        colorMode="light"
        onKeyDown={event => {
          const node = (event.target as HTMLElement).closest<HTMLElement>(".react-flow__node");
          const id = node?.dataset.id;
          if (id && (event.key === "Enter" || event.key === " ") && graph.steps.some(item => item.id === id)) {
            event.preventDefault();
            select({ kind: "step", id });
          }
        }}
      >
        <Background gap={20} color="var(--flow-dot-grid)" size={1.15}/>
      </ReactFlow>
      <div className="flow-canvas-top">
        {geo && count > 0 && !geoOpen && <Button size="sm" variant="outline" onClick={() => setGeoOpen(true)}><PanelLeftOpen/> Geo</Button>}
        {focused && <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="outline" onClick={fit}>Back to flow</Button>
          {onSaveTemplate && <Button size="sm" variant="outline" onClick={() => onSaveTemplate(active?.stepId)}>Save as template</Button>}
        </div>}
        <div className="flow-canvas-info"><Route size={16}/><span>Flow</span>
          {!!count && <small>{guide ? `${count} ${count === 1 ? "step" : "steps"}` : survey ? `${count} ${count === 1 ? "slide" : "slides"}` : graph.steps[0].format}</small>}
        </div>
        {structuredSurvey && survey && <div className="flex flex-wrap gap-2">
          {editable && <Button size="sm" variant="outline" disabled={count >= 20} onClick={addSurveyStep}><Plus/> Add step</Button>}
          <SurveyFlowTools experience={experience} definition={definition} survey={survey} editable={editable}
            stepId={active?.index === 0 ? active.stepId : undefined} propose={onProposeSurvey} onChange={onChange}/>
        </div>}
        {guide && editable && !pending && !!count && <Button size="sm" variant="outline" disabled={count >= 20}
          onClick={() => select({ kind: "add", index: count })}><Plus /> Add step</Button>}
      </div>
      {empty && !inspectorOpen && <div className="flow-empty">
        <span className="flow-empty-icon"><ScanLine size={25}/></span>
        <h2>{pending ? "Finish capturing your guide" : "Start your flow"}</h2>
        <p>{pending ? "Apply your Guided Capture preview to see the steps and their progression here." : "Add the first step to begin building your experience."}</p>
        {pending ? <Button size="sm" onClick={() => onOpenLive()}><ExternalLink /> Resume Guided Capture</Button>
          : guide && editable && <Button size="sm" onClick={() => select({ kind: "add", index: 0 })}><Plus /> Add first step</Button>}
      </div>}
      {!empty && <div className="flow-canvas-controls" aria-label="Canvas navigation">
        <Button size="icon" variant="ghost" aria-label="Zoom out" onClick={() => void reactFlow.zoomOut({ duration: reduceMotion() })}><Minus /></Button>
        <Button size="icon" variant="ghost" aria-label="Zoom in" onClick={() => void reactFlow.zoomIn({ duration: reduceMotion() })}><Plus /></Button>
        <Button size="icon" variant="ghost" aria-label="Fit flow to view" onClick={fit}><Focus /></Button>
        <Button size="icon" variant="ghost" aria-label="Arrange flow" onClick={centerAfterArrangement}><ScanLine /></Button>
      </div>}
      {inspectorOpen && <aside ref={panelRef} tabIndex={-1} className="flow-inspector" aria-label={selection?.kind === "add" ? "Add guide step" : connection ? "Connection settings" : "Step settings"}>
        <div className="flow-inspector-header">
          <div><span>{selection?.kind === "add" ? "Guide" : connection ? "Connection" : active?.format}</span>
            <h2>{selection?.kind === "add" ? "Add a step" : active?.label}</h2></div>
          <Button size="icon" variant="ghost" aria-label="Close flow settings" onClick={resetFocus}><X /></Button>
        </div>
        {selection?.kind === "add" ? (
          <div className="flow-step-options">
            <button type="button" aria-label="Add modal step" onClick={() => add("modal")}><strong>Modal</strong><span>Show a message on screen</span></button>
            <button type="button" aria-label="Add anchored card step" onClick={() => add("anchored_card")}><strong>Anchored card</strong><span>Point to an element on your site</span></button>
          </div>
        ) : <>
          <div className="flow-step-actions">
            {geo && selectedStep && <Button type="button" size="sm" variant="outline" onClick={() => focusWidget(selectedStep.id)}><Focus/> Focus design</Button>}
            {onSaveTemplate && selectedStep && <Button type="button" size="sm" variant="outline" onClick={() => onSaveTemplate(selectedStep.stepId)}>Save as template</Button>}
            <Button type="button" size="sm" variant="outline" onClick={() => onOpenLive(active?.stepId)}><ExternalLink /> {structuredSurvey ? "Preview on site" : "Edit on site"}</Button>
            {active?.needsTarget && <Button type="button" size="sm" variant="ghost" onClick={() => onOpenLive(active.stepId)}><LocateFixed /> {active.target ? "Reselect target" : "Select target"}</Button>}
            {activePath && <span title={activePath} className="flow-inspector-path">{activePath}</span>}
            {active?.index === undefined && <Button type="button" size="sm" variant="ghost" onClick={onOpenSettings}>Launch settings</Button>}
          </div>
          {editing && !connection && <>
            <div className="flow-step-actions">
              <Button size="sm" variant="ghost" disabled={!history?.undo} onClick={history?.undo}>Undo design</Button>
              <Button size="sm" variant="ghost" disabled={!history?.redo} onClick={history?.redo}>Redo design</Button>
            </div>
            <CanvasDesignProperties properties={properties} send={(command, value) => manualHandle?.current?.command(command, value)}/>
          </>}
          {editable && !editing && active?.index !== undefined && !connection && <div className="flow-order">
            <Button type="button" size="icon" variant="ghost" aria-label="Move step earlier" disabled={!before} onClick={() => move(-1)}><ArrowLeft /></Button>
            <Button type="button" size="icon" variant="ghost" aria-label="Move step later" disabled={!after} onClick={() => move(1)}><ArrowRight /></Button>
            {guide && <Button type="button" size="icon" variant="ghost" aria-label="Duplicate step" disabled={count >= 20} onClick={duplicate}><Copy /></Button>}
            <Button type="button" size="icon" variant="ghost" aria-label="Remove step" disabled={count <= 1} onClick={remove}><Trash2 /></Button>
          </div>}
          {problem && <p className="flow-property-error" role="alert">{problem}</p>}
          {editable && activeGuide && connection?.kind === "guide" && <GuideProgression
            key={`${activeGuide.id}:${JSON.stringify(activeGuide.advance)}`} step={activeGuide} pages={pages} events={events}
            onChange={advance => changeGuideStep({ ...activeGuide, advance })} onOpen={() => onOpenLive(activeGuide.id)}
          />}
          {editable && !editing && activeGuide && !connection && <GuidePresentationSettings
            key={`${activeGuide.id}:${activeGuide.label}:${JSON.stringify(activeGuide.presentation)}`} step={activeGuide}
            onChange={(label, presentation, behavior) => changeGuideStep({ ...activeGuide, label, presentation, behavior })}
          />}
          {editable && structuredSurvey && survey && !connection && active?.index !== undefined &&
            <SurveyStepFields key={active.stepId} step={survey.steps[active.index]} onChange={changeSurveyStep} onProblem={setProblem}/>}
          {editable && !editing && survey && widget && active?.index !== undefined && <SurveyBranchSettings
            key={`${active.stepId}:${connection?.id ?? "node"}:${JSON.stringify(survey.steps[active.index].branching)}`}
            survey={survey} index={active.index} focusedRule={connection?.kind === "rule" ? connection.order : undefined}
            onChange={branching => {
              onChange({ ...widget, survey: { ...survey, steps: survey.steps.map(step => step.id === active.stepId ? { ...step, branching } : step) } });
              requestAnimationFrame(() => panelRef.current?.focus({ preventScroll: true }));
            }}
          />}
        </>}
      </aside>}
    </section>
    </div>
  );
}

export function ExperienceFlowCanvas(props: Props) {
  return <ReactFlowProvider><Canvas {...props}/></ReactFlowProvider>;
}
