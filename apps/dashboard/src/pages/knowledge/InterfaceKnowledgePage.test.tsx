import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { interfaceKnowledgeApi } from "@/api/interfaceKnowledge";
import { useWorkspace } from "@/auth/WorkspaceContext";
import { InterfaceKnowledgePage } from "./InterfaceKnowledgePage";

vi.mock("@/api/interfaceKnowledge");
vi.mock("@/auth/WorkspaceContext");

it("prefills and submits the selected tagged page without typing a URL", async () => {
  const route = "/examples/plain-html/dashboard.html";
  const url = "http://127.0.0.1:8080" + route;
  const create = vi.fn().mockResolvedValue({ id: "interface-page" });
  vi.mocked(interfaceKnowledgeApi).mockReturnValue({
    list: vi.fn().mockResolvedValue([]),
    taggedPages: vi.fn().mockResolvedValue([
      { id: "dashboard", name: "Dashboard", sample: { url, route } },
      { id: "reports", name: "Reports", sample: null },
    ]),
    create,
  } as unknown as ReturnType<typeof interfaceKnowledgeApi>);
  vi.mocked(useWorkspace).mockReturnValue({ currentOrg: { orgId: "org", role: "ADMIN" }, currentSite: { id: "site" } } as never);

  render(<MemoryRouter><InterfaceKnowledgePage /></MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Add page" }));
  const dialog = within(screen.getByRole("dialog"));
  const picker = await dialog.findByLabelText("Tagged page");
  fireEvent.change(picker, { target: { value: "dashboard" } });
  expect(dialog.getByLabelText("Application URL")).toHaveValue(url);
  expect(dialog.getByLabelText("Approved route")).toHaveValue(route);
  fireEvent.change(picker, { target: { value: "reports" } });
  expect(dialog.getByLabelText("Application URL")).toHaveValue("");
  fireEvent.change(picker, { target: { value: "dashboard" } });
  fireEvent.click(dialog.getByRole("button", { name: "Add page" }));
  await waitFor(() => expect(create).toHaveBeenCalledWith({ name: "Dashboard", url, route, description: "", mode: "curated" }));
});
