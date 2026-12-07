import { useState, type ReactNode } from "react";
import type { CanvasCommand, CanvasProperties } from "./manualCanvas";

type Props = { properties: CanvasProperties | null; send: (command: CanvasCommand, value?: unknown) => void };

function TextField({ label, value, onCommit, maxLength, children }: {
  label: string; value: string; onCommit: (value: string) => void; maxLength?: number; children?: ReactNode;
}) {
  return <label>{label}<input key={value} defaultValue={value} maxLength={maxLength} onBlur={event => {
    if (event.target.value !== value) onCommit(event.target.value);
  }} onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}/>{children}</label>;
}

function NumberField({ label, value, min = 0, max = 100, step = 1, disabled, onCommit }: {
  label: string; value: number; min?: number; max?: number; step?: number; disabled?: boolean; onCommit: (value: number) => void;
}) {
  return <label>{label}<input key={value} type="number" min={min} max={max} step={step} disabled={disabled} defaultValue={value}
    onBlur={event => {
      const next = event.target.valueAsNumber;
      if (Number.isFinite(next) && next >= min && next <= max && next !== value) onCommit(next);
      else event.target.value = String(value);
    }}
    onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}/></label>;
}

function Choice({ label, value, options, disabled, onChange }: {
  label: string; value: string; options: string[]; disabled?: boolean; onChange: (value: string) => void;
}) {
  return <label>{label}<select value={value} disabled={disabled} onChange={event => onChange(event.target.value)}>
    {options.map(option => <option key={option}>{option}</option>)}
  </select></label>;
}

function Color({ label, value, disabled, onCommit }: { label: string; value: string; disabled?: boolean; onCommit: (value: string) => void }) {
  return <label>{label}<input type="color" key={value} defaultValue={/^#[\da-f]{6}$/i.test(value) ? value : "#111827"} disabled={disabled}
    onBlur={event => { if (event.target.value !== event.target.defaultValue) onCommit(event.target.value); }}/></label>;
}

export function CanvasDesignProperties({ properties, send }: Props) {
  const [link, setLink] = useState("");
  if (!properties) return null;
  const { block, cell, source, controlled = [], task, question, checklist } = properties;
  const changeCell = (key: string, value: unknown) => send("cell", { [key]: value });
  const changeBlock = (key: string, value: unknown) => send("block", { [key]: value });
  const cellStyle = (key: string, value: unknown) => changeCell("style", { ...cell?.style, [key]: value });
  const locked = (...names: string[]) => names.some(name => controlled.includes(name));
  const text = block?.type === "heading" || block?.type === "text" ? block : undefined;
  const button = block?.type === "button" ? block : undefined;
  const image = block?.type === "image" ? block : undefined;
  const visual = block && "fontSize" in block ? block : undefined;
  return <div className="flow-design-properties" data-design-selection={properties.selection.kind} key={block?.id ?? cell?.id}>
    <div className="flow-design-tools">
      <button type="button" onClick={() => send("root")}>Widget</button>
      <button type="button" onClick={() => send("parent")}>Parent</button>
      {cell?.children?.length ? <button type="button" onClick={() => send("child")}>Child</button> : null}
      {(text || button) && <button type="button" onClick={() => send("edit")}>Edit text</button>}
    </div>
    {controlled.length > 0 && <p className="flow-style-note">Advanced CSS controls some properties at this selection. Those controls are marked here.</p>}
    {Boolean(properties.release?.length) && <details><summary>Local CSS overrides</summary>
      <div className="flow-design-tools">{properties.release?.map(property => <button type="button" key={property} onClick={() => send("release-style", property)}>
        Use manual {property.replaceAll("-", " ")}
      </button>)}</div>
    </details>}
    {text && <fieldset><legend>Text formatting</legend>
      <div className="flow-design-tools">
        {(["strong", "em", "u"] as const).map((tag, index) => <button type="button" key={tag}
          onClick={() => send("format", tag)}>{["Bold", "Italic", "Underline"][index]}</button>)}
        {text.type === "text" && <><button type="button" onClick={() => send("list", "ul")}>Bullets</button>
          <button type="button" onClick={() => send("list", "ol")}>Numbered list</button></>}
      </div>
      <label>Link URL<input value={link} onChange={event => setLink(event.target.value)} /></label>
      <button type="button" disabled={!link} onClick={() => { send("link", link); setLink(""); }}>Apply link</button>
    </fieldset>}
    {visual && <fieldset><legend>Typography</legend>
      <NumberField label="Font size" value={visual.fontSize ?? 14} min={10} max={text ? 72 : block?.type === "question" ? 36 : 48} disabled={locked("font-size", "font")}
        onCommit={value => send("block", { fontSize: value, ...(text && { inheritTypography: false }) })}/>
      {text && <><Choice label="Weight" value={String(text.weight)} options={["400", "500", "600", "700"]}
        disabled={locked("font", "font-weight")} onChange={value => send("block", { weight: Number(value), inheritTypography: false })}/>
        <NumberField label="Line height" value={text.lineHeight ?? (text.type === "heading" ? 1.25 : 1.5)} min={0.9} max={3} step={0.05}
          disabled={locked("font", "line-height")} onCommit={value => send("block", { lineHeight: value, inheritTypography: false })}/>
        <Choice label="Text alignment" value={text.align ?? "left"} options={["left", "center", "right"]}
          disabled={locked("text-align")} onChange={value => changeBlock("align", value)}/></>}
      <Color label="Text color" value={visual.color ?? "#111827"} disabled={locked("color")} onCommit={value => changeBlock("color", value)}/>
    </fieldset>}
    {image && <fieldset><legend>Image</legend>
      <label>Replace image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
        const file = event.target.files?.[0]; if (file) send("image", file);
        event.target.value = "";
      }}/></label>
      <TextField label="Image URL" value={image.src.startsWith("data:") ? "" : image.src} maxLength={2000} onCommit={value => send("image", value)}/>
      <TextField label="Alternative text" value={image.alt} maxLength={500} onCommit={value => changeBlock("alt", value)}/>
      <NumberField label="Image width (%)" value={image.width} min={10} disabled={locked("width")} onCommit={value => changeBlock("width", value)}/>
      <Choice label="Object fit" value={image.fit} options={["contain", "cover"]} onChange={value => changeBlock("fit", value)}/>
      <NumberField label="Image radius" value={image.radius} max={64} disabled={locked("border-radius")} onCommit={value => changeBlock("radius", value)}/>
    </fieldset>}
    {button && <fieldset><legend>Button</legend>
      <TextField label="Button label" value={button.label} maxLength={80} onCommit={value => changeBlock("label", value)}/>
      <Choice label="Variant" value={button.variant} options={["primary", "secondary", "outline"]} onChange={value => changeBlock("variant", value)}/>
      <Choice label="Button width" value={button.width} options={["hug", "full"]} disabled={locked("width")} onChange={value => changeBlock("width", value)}/>
      <Color label="Button background" value={button.background ?? "#2563eb"} disabled={locked("background", "background-color", "background-image")} onCommit={value => changeBlock("background", value)}/>
      <Color label="Button text color" value={button.color ?? "#ffffff"} disabled={locked("color")} onCommit={value => changeBlock("color", value)}/>
      <NumberField label="Button radius" value={button.radius} max={48} disabled={locked("border-radius")}
        onCommit={value => send("block", { radius: value, inheritRadius: false })}/>
      <Choice label="Button action" value={button.action.type} options={properties.guide
        ? ["dismiss", "next_step", "previous_step", "open_url", "track_event"] : ["dismiss", "open_url", "track_event"]}
        onChange={type => send("action", type === "open_url" ? { type, url: "/" } : type === "track_event" ? { type, eventName: "widget_clicked" } : { type })}/>
      {button.action.type === "open_url" && <TextField label="Destination URL" value={button.action.url}
        onCommit={url => send("action", { type: "open_url", url })}/>}
      {button.action.type === "track_event" && <TextField label="Event name" value={button.action.eventName}
        onCommit={eventName => send("action", { type: "track_event", eventName })}/>}
    </fieldset>}
    {block?.type === "icon" && <fieldset><legend>Icon</legend>
      <Choice label="Symbol" value={block.icon} options={["check", "star", "info", "warning", "sparkles", "arrow", "heart", "rocket"]}
        onChange={value => changeBlock("icon", value)}/>
      <NumberField label="Icon size" value={block.size} min={12} max={64} onCommit={value => changeBlock("size", value)}/>
      <Color label="Icon color" value={block.color ?? "#111827"} disabled={locked("color")} onCommit={value => changeBlock("color", value)}/>
    </fieldset>}
    {block?.type === "divider" && <fieldset><legend>Divider</legend>
      <Choice label="Orientation" value={block.orientation} options={["horizontal", "vertical"]} onChange={value => changeBlock("orientation", value)}/>
      <NumberField label="Thickness" value={block.thickness} min={1} max={12} onCommit={value => changeBlock("thickness", value)}/>
      <Color label="Divider color" value={block.color} disabled={locked("background")} onCommit={value => changeBlock("color", value)}/>
    </fieldset>}
    {block?.type === "spacer" && <NumberField label="Spacer size" value={block.size} min={4} max={120} onCommit={value => changeBlock("size", value)}/>}
    {checklist && <fieldset><legend>Checklist</legend>
      <Choice label="Editing view" value={checklist.view} options={["expanded", "launcher", "completion"]} onChange={value => send("view", value)}/>
      {properties.selection.kind === "step" && <>
        <TextField label="Checklist title" value={checklist.title} maxLength={160} onCommit={title => send("checklist", { title })}/>
        <TextField label="Checklist description" value={checklist.description ?? ""} maxLength={2000} onCommit={description => send("checklist", { description })}/>
        <Choice label="Task order" value={checklist.behavior.order} options={["any", "sequential"]} onChange={order => send("checklist", { order })}/>
        <Choice label="Start as" value={checklist.behavior.initialState} options={["expanded", "collapsed"]} onChange={initialState => send("checklist", { initialState })}/>
      </>}
    </fieldset>}
    {task && <fieldset><legend>Checklist task</legend>
      <TextField label="Task title" value={task.title} maxLength={200} onCommit={title => send("task", { title })}/>
      <TextField label="Task description" value={task.description ?? ""} maxLength={1000} onCommit={description => send("task", { description })}/>
    </fieldset>}
    {question && <fieldset><legend>Question</legend>
      <TextField label="Question label" value={question.label} maxLength={500} onCommit={label => send("question", { label })}/>
      <label><input type="checkbox" checked={Boolean(question.required)}
        onChange={event => send("question", { required: event.target.checked })}/>Required</label>
    </fieldset>}
    {cell && <><fieldset><legend>Layout</legend>
      <Choice label="Direction" value={cell.direction} options={["row", "column"]} disabled={locked("display", "flex-direction", "grid-template-columns")} onChange={value => changeCell("direction", value)}/>
      <Choice label="Cell alignment" value={cell.align} options={["start", "center", "end", "stretch"]} disabled={locked("align-items")} onChange={value => changeCell("align", value)}/>
      <Choice label="Justify" value={cell.justify} options={["start", "center", "end", "space-between"]} disabled={locked("justify-content")} onChange={value => changeCell("justify", value)}/>
      <Choice label="Sizing" value={cell.sizing.mode} options={["flexible", "hug", "fixed"]} disabled={locked("width", "flex", "flex-basis")}
        onChange={mode => changeCell("sizing", mode === "fixed" ? { mode, value: 160 } : mode === "flexible" ? { mode, weight: 1 } : { mode })}/>
      {cell.sizing.mode === "fixed" && <NumberField label="Fixed size" value={cell.sizing.value} min={24} max={1200} disabled={locked("width", "flex", "flex-basis")}
        onCommit={value => changeCell("sizing", { mode: "fixed", value })}/>}
      {!source && <label><input type="checkbox" checked={Boolean(cell.responsiveStack)}
        onChange={event => changeCell("responsiveStack", event.target.checked)}/>Stack at narrow widths</label>}
    </fieldset><fieldset><legend>Spacing and appearance</legend>
      <NumberField label="Gap" value={cell.gap} max={96} disabled={locked("gap", "row-gap", "column-gap")} onCommit={value => changeCell("gap", value)}/>
      <NumberField label="Padding" value={cell.padding.top} max={96} disabled={locked("padding", "padding-top", "padding-left", "padding-right", "padding-bottom")}
        onCommit={value => changeCell("padding", { top: value, right: value, bottom: value, left: value })}/>
      <Color label="Cell background" value={cell.style?.background ?? "#ffffff"} disabled={locked("background", "background-color", "background-image")}
        onCommit={value => cellStyle("background", value)}/>
      <Color label="Border color" value={cell.style?.borderColor ?? "#cbd5e1"} disabled={locked("border", "border-color")} onCommit={value => cellStyle("borderColor", value)}/>
      <NumberField label="Border width" value={cell.style?.borderWidth ?? 0} max={12} disabled={locked("border", "border-width")} onCommit={value => cellStyle("borderWidth", value)}/>
      <NumberField label="Cell radius" value={cell.style?.borderRadius ?? 0} max={64} disabled={locked("border-radius")} onCommit={value => cellStyle("borderRadius", value)}/>
    </fieldset></>}
  </div>;
}
