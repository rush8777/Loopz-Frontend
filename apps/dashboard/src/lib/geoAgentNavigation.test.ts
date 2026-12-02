import { expect, it } from "vitest";
import { geoAgentPages, geoAgentSection, geoAgentSettingsTab } from "./geoAgentNavigation";
it("groups the agent into five sections and preserves legacy URLs", () => {
  expect(geoAgentPages.map(page => page.id)).toEqual(["overview", "settings", "knowledge", "skills", "activity"]);
  expect(geoAgentSection("/experiences/geo-agents/appearance")).toBe("settings");
  expect(geoAgentSection("/experiences/geo-agents/behaviour")).toBe("settings");
  expect(geoAgentSection("/experiences/geo-agents/conversations")).toBe("activity");
  expect(geoAgentSection("/knowledge/interface/project")).toBe("knowledge");
  expect(geoAgentSettingsTab("/experiences/geo-agents/behaviour", null)).toBe("launcher");
  expect(geoAgentSettingsTab("/experiences/geo-agents/settings", "advanced")).toBe("advanced");
});
