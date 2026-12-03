import { isValidThemeTokens, themeComponentNames } from "../../components/settings/ThemesSettings";
import type { ImportedDesign, SavedTheme, SiteThemeResponse, SiteThemeTokens, ThemeEditScope, ThemeSelection } from "../../types/themes";

export type StudioSelection = ThemeSelection | { source: "active" };
export type StudioDraft = {
  key: number;
  revision: number;
  name: string;
  tokens: SiteThemeTokens;
  undo: SiteThemeTokens[];
  redo: SiteThemeTokens[];
  dirty: boolean;
  saved?: Pick<SavedTheme, "id" | "name" | "updatedAt">;
  importId?: string;
  sourcePresetId?: string;
  sourceFallback?: boolean;
  imported?: ImportedDesign;
};

export type StudioWorkspace = { selection: StudioSelection; draft: StudioDraft | null };
export const defaultWorkspace: StudioWorkspace = { selection: { source: "active" }, draft: null };

const historyLimit = 8;
const storageLimit = 800_000;

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const identifier = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= 100;
const counter = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER;

export function validStudioTokens(value: unknown): value is SiteThemeTokens {
  if (!record(value) || (value.version !== 1 && value.version !== 2) ||
    !record(value.colors) || !record(value.typography) || !record(value.radii) || !record(value.shadows)) return false;
  const { colors, radii, shadows, presentations } = value;
  if (["background", "surface", "text", "mutedText", "primary", "primaryForeground", "border"].some(key => typeof colors[key] !== "string") ||
    ["sm", "md", "lg"].some(key => typeof radii[key] !== "number") ||
    !record(shadows.sm) || !record(shadows.md)) return false;
  if (presentations !== undefined && (!record(presentations) || value.version !== 2 ||
    !Object.entries(presentations).every(([widget, design]) => Object.hasOwn(themeComponentNames, widget) &&
      record(design) && design.version === 1 && typeof design.css === "string" && design.css.length > 0 && design.css.length <= 5000 &&
      (design.html === undefined || typeof design.html === "string" && design.html.length > 0 && design.html.length <= 2400)))) return false;
  try { return isValidThemeTokens(value as unknown as SiteThemeTokens); }
  catch { return false; }
}

export function sameThemeTokens(left: unknown, right: unknown): boolean {
  const canonical = (value: unknown) => JSON.stringify(value, (_, part: unknown) => record(part)
    ? Object.fromEntries(Object.keys(part).sort().map(key => [key, part[key]])) : part);
  return canonical(left) === canonical(right);
}

export function proposalWithinScope(requested: ThemeEditScope, returned: ThemeEditScope): boolean {
  if (requested === "theme" || requested === "auto") return true;
  if (typeof requested === "string") return returned === requested;
  if ("element" in requested) return typeof returned === "object" && returned !== null && "element" in returned &&
    returned.widget === requested.widget && returned.element === requested.element;
  if (typeof returned === "string") return requested.widgets.some(widget => widget === returned);
  return !!returned && "widgets" in returned && Array.isArray(returned.widgets) && returned.widgets.length > 0 &&
    returned.widgets.every(widget => requested.widgets.includes(widget));
}

export function preservesPresentations(current: SiteThemeTokens, proposed: SiteThemeTokens, scope: ThemeEditScope): boolean {
  const targets = typeof scope === "object" && scope ? "widgets" in scope ? scope.widgets : [scope.widget]
    : typeof scope === "string" && Object.hasOwn(themeComponentNames, scope) ? [scope] : [];
  const broad = scope === "theme" || scope === "auto";
  const previous = current.presentations ?? {};
  const next = proposed.presentations ?? {};
  return (Object.keys(themeComponentNames) as Array<keyof typeof themeComponentNames>).every(widget => {
    if (previous[widget] && !next[widget]) return false;
    return broad || targets.includes(widget) || sameThemeTokens(previous[widget], next[widget]);
  });
}

function recoverDraft(value: unknown): StudioDraft | null {
  if (!record(value) || !counter(value.key) || !counter(value.revision) || value.revision < value.key ||
    typeof value.name !== "string" || value.name.length > 80 || value.dirty !== true || !validStudioTokens(value.tokens)) return null;
  const original = value.saved;
  if (original !== undefined && (!record(original) || !identifier(original.id) || typeof original.name !== "string" ||
    original.name.length > 80 || typeof original.updatedAt !== "string" || !Number.isFinite(Date.parse(original.updatedAt)))) return null;
  const history = (entries: unknown) => Array.isArray(entries) ? entries.slice(-historyLimit).filter(validStudioTokens) : [];
  const imported = value.imported;
  return {
    key: value.key, revision: value.revision, name: value.name, tokens: value.tokens, dirty: true,
    undo: history(value.undo), redo: history(value.redo),
    saved: original as StudioDraft["saved"],
    importId: identifier(value.importId) ? value.importId : undefined,
    sourcePresetId: identifier(value.sourcePresetId) ? value.sourcePresetId : undefined,
    sourceFallback: value.sourceFallback === true ? true : undefined,
    imported: record(imported) && validStudioTokens(imported.tokens) && typeof imported.explanation === "string" &&
      Array.isArray(imported.assumptions) && imported.assumptions.every(item => typeof item === "string")
      ? { tokens: imported.tokens, explanation: imported.explanation, assumptions: imported.assumptions } : undefined,
  };
}

export function readThemeWorkspace(key: string, library: SavedTheme[], builtIn: SiteThemeResponse["builtIn"], canManage: boolean): StudioWorkspace {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || raw.length > storageLimit) return defaultWorkspace;
    const stored: unknown = JSON.parse(raw);
    if (!record(stored) || stored.version !== 1) return defaultWorkspace;
    const previous = stored.selection;
    let selection = defaultWorkspace.selection;
    if (record(previous)) {
      if (previous.source === "saved" && typeof previous.presetId === "string" && library.some(theme => theme.id === previous.presetId)) {
        selection = { source: "saved", presetId: previous.presetId };
      }
      if (previous.source === "preset" && typeof previous.preset === "string" && Object.hasOwn(builtIn, previous.preset)) {
        selection = { source: "preset", preset: previous.preset as keyof typeof builtIn };
      }
    }
    return { selection, draft: canManage ? recoverDraft(stored.draft) : null };
  } catch { return defaultWorkspace; }
}

export function writeThemeWorkspace(key: string, { selection, draft }: StudioWorkspace): boolean {
  const recoverable = draft?.dirty ? {
    ...draft, undo: draft.undo.slice(-historyLimit), redo: draft.redo.slice(-historyLimit),
  } : null;
  // A large theme or quota pressure may limit history. Keep the current design first.
  for (const stored of [recoverable, recoverable && { ...recoverable, undo: [], redo: [] }]) {
    try {
      const encoded = JSON.stringify({ version: 1, selection, draft: stored });
      if (encoded.length > storageLimit) continue;
      localStorage.setItem(key, encoded);
      return true;
    } catch { /* Try again with the current design only. */ }
  }
  return false;
}
