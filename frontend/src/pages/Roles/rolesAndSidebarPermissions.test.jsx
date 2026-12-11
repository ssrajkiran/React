import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Sidebar from "../../components/layout/Sidebar";
import Roles from "./Roles";
import api from "../../api";

vi.mock("../../components/layout/AppLayout", () => ({
  default: ({ children }) => <div data-testid="app-layout">{children}</div>,
}));

vi.mock("../../api", () => ({
  default: {
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
}));

const makeToken = (payload) =>
  "header." + btoa(JSON.stringify(payload)) + ".sig";

describe("Role permissions & Sidebar visibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem("token", makeToken({ id: 1, name: "Test User", role: "employee" }));
  });

  it("shows Modules (Module List) without Projects when only task permission is granted", async () => {
    const perms = [
      { menu_key: "dashboard", can_view: true },
      { menu_key: "task", can_view: true },
      { menu_key: "projects", can_view: false },
    ];
    localStorage.setItem("permissions", JSON.stringify(perms));
    api.get.mockResolvedValue({ data: perms });

    render(
      <MemoryRouter>
        <Sidebar isOpen={false} isCollapsed={false} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Modules")).toBeInTheDocument();
      expect(screen.getByText("Module List")).toBeInTheDocument();
    });

    expect(screen.queryByText("Projects")).not.toBeInTheDocument();
    expect(screen.queryByText("Project List")).not.toBeInTheDocument();
  });

  it("shows Projects without Modules when only projects permission is granted", async () => {
    const perms = [
      { menu_key: "projects", can_view: true },
      { menu_key: "task", can_view: false },
      { menu_key: "task_report", can_view: false },
    ];
    localStorage.setItem("permissions", JSON.stringify(perms));
    api.get.mockResolvedValue({ data: perms });

    render(
      <MemoryRouter>
        <Sidebar isOpen={false} isCollapsed={false} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Projects")).toBeInTheDocument();
    });

    expect(screen.queryByText("Modules")).not.toBeInTheDocument();
    expect(screen.queryByText("Module List")).not.toBeInTheDocument();
    expect(screen.queryByText("Dashboard")).not.toBeInTheDocument();
  });

  it("shows report-only permissions without requiring form permission", async () => {
    const perms = [
      { menu_key: "attendance", can_view: false },
      { menu_key: "attendance_report", can_view: true },
      { menu_key: "timesheet", can_view: false },
      { menu_key: "ai_summary", can_view: true },
    ];
    localStorage.setItem("permissions", JSON.stringify(perms));
    api.get.mockResolvedValue({ data: perms });

    render(
      <MemoryRouter>
        <Sidebar isOpen={false} isCollapsed={false} />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Attendance")).toBeInTheDocument();
      expect(screen.getByText("Timesheet")).toBeInTheDocument();
      expect(screen.getByText("Timesheet Report")).toBeInTheDocument();
    });

    expect(screen.queryByText("Attendance Form")).not.toBeInTheDocument();
    expect(screen.queryByText("Timesheet Form")).not.toBeInTheDocument();
  });

  it("keeps View in sync when toggling Create/Edit/Delete in Roles modal", async () => {
    localStorage.setItem("token", makeToken({ id: 1, name: "Admin", role: "admin" }));
    api.get.mockResolvedValue({ data: [] });
    api.post.mockResolvedValue({ data: { message: "Role created successfully", id: 5 } });

    render(
      <MemoryRouter>
        <Roles />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /add role/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /add role/i }));

    fireEvent.change(screen.getByPlaceholderText("e.g. Manager"), {
      target: { value: "QA" },
    });

    const taskRow = screen.getByText("Modules (Module List)").closest("tr");
    const checkboxes = taskRow.querySelectorAll('input[type="checkbox"]');
    // checkboxes: [can_view, can_create, can_edit, can_delete, all]
    expect(checkboxes[0].checked).toBe(false);

    // Turning on Create should automatically turn on View
    fireEvent.click(checkboxes[1]);
    expect(checkboxes[1].checked).toBe(true);
    expect(checkboxes[0].checked).toBe(true);

    // Turning off View should automatically turn off Create
    fireEvent.click(checkboxes[0]);
    expect(checkboxes[0].checked).toBe(false);
    expect(checkboxes[1].checked).toBe(false);
  });
});
