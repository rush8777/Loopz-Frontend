const root = "/experiences/geo-agents";
export const geoAgentPages = [
  { id: "overview", label: "Overview", path: root, group: "" },
  { id: "settings", label: "Settings", path: root + "/settings", group: "Configure" },
  { id: "knowledge", label: "Knowledge", path: "/knowledge", group: "Train" },
  { id: "skills", label: "Skills", path: root + "/skills", group: "Train" },
  { id: "activity", label: "Activity", path: root + "/activity", group: "Monitor" },
] as const;

export const geoAgentLegacyPaths = [root + "/appearance", root + "/behaviour", root + "/conversations"] as const;
export type GeoAgentSection = (typeof geoAgentPages)[number]["id"];
export type GeoAgentSettingsTab = "chat" | "launcher" | "guidance" | "advanced";

export function geoAgentSection(pathname: string): GeoAgentSection | undefined {
  const path = pathname.replace(/\/$/, "").toLowerCase();
  if (path === "/knowledge/interface" || /^\/knowledge\/interface\/[^/]+$/.test(path)) return "knowledge";
  if (path === geoAgentLegacyPaths[0] || path === geoAgentLegacyPaths[1]) return "settings";
  if (path === geoAgentLegacyPaths[2]) return "activity";
  return geoAgentPages.find(page => page.path === path)?.id;
}

export function geoAgentSettingsTab(pathname: string, value: string | null): GeoAgentSettingsTab {
  if (value === "chat" || value === "launcher" || value === "guidance" || value === "advanced") return value;
  return pathname.replace(/\/$/, "").toLowerCase() === geoAgentLegacyPaths[1] ? "launcher" : "chat";
}
