import { Input, Label } from "@movcues/ui";
import { useState } from "react";
import { themeSharedLabels, type SiteThemeTokens, type ThemeControl } from "../../types/themes";
import { colorPickerValue } from "../../components/settings/ThemesSettings";

const colorLabels = {
  background: "Background", surface: "Surface", text: "Text", mutedText: "Muted text",
  primary: "Primary", primaryForeground: "Primary text", border: "Border",
} as const;
const typographyLabels = {
  bodyFontFamily: "Body font", headingFontFamily: "Heading font",
  bodyFontSize: "Body size", headingFontSize: "Heading size",
  bodyFontWeight: "Body weight", headingFontWeight: "Heading weight",
  bodyLineHeight: "Body line height", headingLineHeight: "Heading line height",
} as const;
const shadowLabels = { x: "Horizontal offset", y: "Vertical offset", blur: "Blur", spread: "Spread", color: "Colour" } as const;

export function BrandFoundations({ tokens, change, disabled }: {
  tokens: SiteThemeTokens; change: (value: SiteThemeTokens) => void; disabled: boolean;
}) {
  const [control, setControl] = useState<ThemeControl>("primaryButton");
  const [shadow, setShadow] = useState<"sm" | "md">("sm");
  const overrides = tokens.shared?.[control];
  return <fieldset disabled={disabled} className="min-w-0 space-y-4 p-3">
    <legend className="px-3 text-sm font-semibold">Brand foundations</legend>
    <details open className="rounded-lg border p-2">
      <summary className="cursor-pointer text-sm font-medium">Colours</summary>
      <div className="mt-2 grid gap-2">
        {(Object.keys(colorLabels) as Array<keyof typeof colorLabels>).map(key => <Label key={key} className="grid gap-1 text-xs">
          {colorLabels[key]}
          <span className="flex items-center gap-2">
            <input type="color" aria-label={`Pick ${colorLabels[key].toLowerCase()} colour`} className="size-7 shrink-0 cursor-pointer" value={colorPickerValue(tokens.colors[key])}
              onChange={event => change({ ...tokens, colors: { ...tokens.colors, [key]: event.target.value } })}/>
            <Input aria-label={colorLabels[key]} className="h-7 text-xs" value={tokens.colors[key]} maxLength={60}
              onChange={event => change({ ...tokens, colors: { ...tokens.colors, [key]: event.target.value } })}/>
          </span>
        </Label>)}
      </div>
    </details>
    <details className="rounded-lg border p-2">
      <summary className="cursor-pointer text-sm font-medium">Typography</summary>
      <div className="mt-2 grid gap-2">
        {(Object.keys(typographyLabels) as Array<keyof typeof typographyLabels>).map(key => {
          const value = tokens.typography[key];
          return <Label key={key} className="grid gap-1 text-xs">{typographyLabels[key]}
            <Input className="h-7 text-xs" type={typeof value === "number" ? "number" : "text"} step={key.endsWith("LineHeight") ? 0.05 : 1} value={value}
              onChange={event => change({ ...tokens, typography: { ...tokens.typography, [key]: typeof value === "number" ? Number(event.target.value) : event.target.value } })}/>
          </Label>;
        })}
      </div>
    </details>
    <details className="rounded-lg border p-2">
      <summary className="cursor-pointer text-sm font-medium">Spacing and corners</summary>
      <div className="mt-2 grid gap-2">
        <Label className="grid gap-1 text-xs">Spacing<Input className="h-7" type="number" min={0} max={64} value={tokens.spacing ?? ""}
          onChange={event => change({ ...tokens, spacing: event.target.value === "" ? undefined : Number(event.target.value) })}/></Label>
        {(["sm", "md", "lg"] as const).map((key, index) => <Label key={key} className="grid gap-1 text-xs">{["Small", "Medium", "Large"][index]} radius
          <Input className="h-7" type="number" min={0} max={100} value={tokens.radii[key]}
            onChange={event => change({ ...tokens, radii: { ...tokens.radii, [key]: Number(event.target.value) } })}/>
        </Label>)}
      </div>
    </details>
    <details className="rounded-lg border p-2">
      <summary className="cursor-pointer text-sm font-medium">Shadows</summary>
      <div className="mt-2 grid gap-2">
        <select className="rounded border bg-background p-1 text-xs" aria-label="Shadow size" value={shadow} onChange={event => setShadow(event.target.value as typeof shadow)}>
          <option value="sm">Small shadow</option><option value="md">Medium shadow</option>
        </select>
        {(Object.keys(shadowLabels) as Array<keyof typeof shadowLabels>).map(key => <Label key={key} className="grid gap-1 text-xs">{shadowLabels[key]}
          <Input className="h-7" type={key === "color" ? "text" : "number"} value={tokens.shadows[shadow][key]}
            onChange={event => change({ ...tokens, shadows: { ...tokens.shadows, [shadow]: { ...tokens.shadows[shadow], [key]: key === "color" ? event.target.value : Number(event.target.value) } } })}/>
        </Label>)}
      </div>
    </details>
    <details className="rounded-lg border p-2">
      <summary className="cursor-pointer text-sm font-medium">Shared controls</summary>
      <div className="mt-2 grid gap-2">
        <select className="rounded border bg-background p-1 text-xs" aria-label="Shared control" value={control} onChange={event => setControl(event.target.value as ThemeControl)}>
          {Object.entries(themeSharedLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
        {([["radius", "Corner radius"], ["minHeight", "Minimum height"], ["background", "Background"], ["foreground", "Foreground"]] as const).map(([key, label]) => {
          const numeric = key === "radius" || key === "minHeight";
          return <Label key={key} className="grid gap-1 text-xs">{label}
            <Input className="h-7" type={numeric ? "number" : "text"} placeholder="Inherit" value={overrides?.[key] ?? ""}
              onChange={event => change({ ...tokens, version: 2, shared: { ...tokens.shared, [control]: {
                ...overrides, [key]: event.target.value === "" ? undefined : numeric ? Number(event.target.value) : event.target.value,
              } } })}/>
          </Label>;
        })}
      </div>
    </details>
  </fieldset>;
}
