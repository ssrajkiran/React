import { useEffect, useState, useMemo } from "react";
import AppLayoutImport from "../../components/layout/AppLayout";
import api from "../../api";
import { Link, useNavigate } from "react-router-dom";
import SelectImport from "react-select";
import SharedSelect from "../../components/SharedSelect";
import ModuleDetailModal from "../../components/modals/ModuleDetailModal";
import { fmtDate, defaultSortOrderFor } from "../../utils";

const AppLayout = AppLayoutImport?.default || AppLayoutImport;
const Select = SelectImport?.default || SelectImport;

const fmtHrs = (hrs) => {
  const n = Number(hrs) || 0;
  const totalMin = Math.round(n * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
};

export default function TaskList() {
  const navigate = useNavigate();
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showEditModal, setShowEditModal] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedTask, setSelectedTask] = useState(null);
  const [editFormData, setEditFormData] = useState({ task: "", assigned_to: [], project_id: null, status: "In Progress" });
  const [createFormData, setCreateFormData] = useState({ project_id: null, newProjectName: "", tasks: [{ task: "", assigned_to: [] }] });
  const [isAddingProject, setIsAddingProject] = useState(false);
  const [companies, setCompanies] = useState([]);
  const [newProjectCompany, setNewProjectCompany] = useState("");
  const [sortField, setSortField] = useState("created_at");
  const [sortOrder, setSortOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const [detailModuleId, setDetailModuleId] = useState(null);
  const [detailFv, setDetailFv] = useState(null); // { key, projectId } for virtual freezed modules
  const PAGE_SIZE = 10;

  // Auth
  const token = localStorage.getItem("token");
  let isAdmin = false, loggedInUserId = null;
  if (token) {
    try {
      const payload = JSON.parse(atob(token.split(".")[1]));
      isAdmin = payload.role === "admin";
      loggedInUserId = payload.id;
    } catch (e) {}
  }

  // ================= FETCH =================
  useEffect(() => { loadTasks(); fetchUsers(); fetchProjects(); }, []);

  const loadTasks = async () => {
    try {
      setLoading(true);
      const res = await api.get("/tasks-project");
      setTasks(res.data.tasks || []);
      if (Array.isArray(res.data.users) && res.data.users.length > 0) {
        setUsers(res.data.users);
      }
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const fetchUsers = async () => {
    try {
      const res = await api.get("/tasks-project/users");
      setUsers(Array.isArray(res.data) ? res.data : []);
    } catch (e) { console.error("fetchUsers:", e); }
  };

  const fetchProjects = async () => {
    try { const res = await api.get("/tasks-project/projects"); setProjects(res.data || []); } catch (e) {}
    try { const res = await api.get("/companies"); setCompanies(res.data || []); } catch (e) {}
  };

  // ================= OPTIONS =================
  const employeeList = users.filter((u) => String(u.role).toLowerCase() !== "admin");

  const allUserOptions = users.map((u) => ({ value: u.id, label: u.name }));

  const allEmployeeOptions = employeeList.map((u) => ({ value: u.id, label: u.name }));

  const userOptions = isAdmin
    ? [{ value: "__all__", label: "All Users" }, ...allUserOptions]
    : users.filter((u) => u.id === loggedInUserId).map((u) => ({ value: u.id, label: u.name }));

  const resolveAssignee = (sel) => {
    if (!sel) return [];
    if (sel.some((s) => s.value === "__all__")) return [...allUserOptions];
    return sel.filter((s) => s.value !== "__all__");
  };

  // ================= EDIT =================
  const openDetail = (task) => {
    setDetailModuleId(task.id);
    setDetailFv(task.virtual ? { key: task.fv_key, projectId: task.project_id } : null);
  };

  const timesheetUrl = (task) => {
    const base = isAdmin ? "/admin/timesheet" : "/employee/timesheet";
    if (task.virtual) {
      let url = `${base}?task=${encodeURIComponent(task.fv_key)}&project=${task.project_id}`;
      if (isAdmin) {
        const contributor = (task.user_hours || []).find((uh) => uh.user_id);
        if (contributor) url += `&user=${contributor.user_id}`;
      }
      return url;
    }
    return `${base}?task=${task.id}`;
  };

  const openEditModal = (task) => {
    setSelectedTask(task);
    const ids = task.assigned_to ? task.assigned_to.split(",").map(Number) : [];
    const selected = employeeList.filter((u) => ids.includes(u.id)).map((u) => ({ value: u.id, label: u.name }));
    setEditFormData({ task: task.task, assigned_to: selected, project_id: task.project_id, status: task.status || "In Progress" });
    setShowEditModal(true);
  };

  const handleEditSave = async () => {
    if (!selectedTask) return;
    try {
      const ids = editFormData.assigned_to.map((u) => u.value).join(",");
      if (selectedTask.virtual) {
        await api.put(`/tasks-project/${selectedTask.id}`, {
          fv_key: selectedTask.fv_key,
          project_id: selectedTask.project_id,
          task: editFormData.task,
          assigned_to: ids,
          status: editFormData.status,
        });
      } else {
        await api.put(`/tasks-project/${selectedTask.id}`, {
          task: editFormData.task,
          project_id: selectedTask.project_id,
          assigned_to: ids,
          status: editFormData.status,
        });
      }
      await loadTasks();
      setShowEditModal(false);
    } catch (err) { alert("Failed to update module."); }
  };

  // ================= CREATE =================
  const handleAddTaskRow = () =>
    setCreateFormData({ ...createFormData, tasks: [...createFormData.tasks, { task: "", assigned_to: isAdmin ? [] : [{ value: loggedInUserId, label: users.find(u => u.id === loggedInUserId)?.name || "You" }] }] });

  const handleRemoveTaskRow = (idx) =>
    setCreateFormData({ ...createFormData, tasks: createFormData.tasks.filter((_, i) => i !== idx) });

  const handleCreateTaskChange = (index, field, value) => {
    const updated = [...createFormData.tasks];
    updated[index][field] = value;
    setCreateFormData({ ...createFormData, tasks: updated });
  };

  const handleCreateSave = async () => {
    if (isAddingProject && !createFormData.newProjectName.trim()) {
      alert("Please enter a project name.");
      return;
    }
    if (isAddingProject && !newProjectCompany) {
      alert("Please select a company for the new project.");
      return;
    }
    try {
      await api.post("/tasks-project/bulk", {
        project_name: isAddingProject ? createFormData.newProjectName : undefined,
        company_id: isAddingProject ? newProjectCompany : undefined,
        project_id: !isAddingProject ? createFormData.project_id : undefined,
        tasks: createFormData.tasks.map((t) => ({
          task: t.task,
          assigned_to: isAdmin
            ? t.assigned_to.map((u) => u.value)
            : [loggedInUserId],
        })),
      });
      await loadTasks();
      setShowCreateModal(false);
      setCreateFormData({ project_id: null, newProjectName: "", tasks: [{ task: "", assigned_to: [] }] });
      setIsAddingProject(false);
      setNewProjectCompany("");
      await fetchProjects();
    } catch (err) { alert(err?.response?.data?.error || "Failed to create modules."); }
  };

  // ================= DELETE =================
  const handleDelete = async (task) => {
    try {
      if (task.virtual) {
        await api.delete(
          `/tasks-project/${task.id}?fv=${encodeURIComponent(task.fv_key)}&project=${task.project_id}`
        );
      } else {
        await api.delete(`/tasks-project/${task.id}`);
      }
      setTasks(tasks.filter((t) => t.id !== task.id));
      setDeleteConfirm(null);
    } catch (err) { alert("Failed to delete module."); }
  };

  const statusOptions = useMemo(() => {
    const statuses = [...new Set(tasks.map((t) => (t.status || "").trim()).filter(Boolean))].sort();
    return [{ value: "all", label: "All Statuses" }, ...statuses.map((s) => ({ value: s, label: s }))];
  }, [tasks]);

  const filtered = useMemo(() => {
    const t = searchText.toLowerCase();
    return tasks.filter((task) => {
      if (statusFilter !== "all" && (task.status || "") !== statusFilter) return false;
      return !t ||
      (task.task || "").toLowerCase().includes(t) ||
      (task.project_name || "").toLowerCase().includes(t) ||
      (task.assigned_to_names || "").toLowerCase().includes(t) ||
      (task.created_by_name || "").toLowerCase().includes(t);
    });
  }, [tasks, searchText, statusFilter]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let va = a[sortField], vb = b[sortField];
      if (sortField === "created_at") { va = new Date(va); vb = new Date(vb); }
      if (va < vb) return sortOrder === "asc" ? -1 : 1;
      if (va > vb) return sortOrder === "asc" ? 1 : -1;
      return 0;
    });
  }, [filtered, sortField, sortOrder]);

  const totalPages = Math.ceil(sorted.length / PAGE_SIZE);
  const paginated = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const handleSort = (field) => {
    if (sortField === field) setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    else { setSortField(field); setSortOrder(defaultSortOrderFor(field)); }
    setPage(1);
  };

  const statusConfig = {
    "In Progress": { color: "var(--warning)", bg: "var(--warning-soft)", border: "color-mix(in srgb, var(--warning) 40%, transparent)" },
    "Completed":   { color: "var(--success)", bg: "var(--success-soft)", border: "#6ee7b7" },
  };

  return (
    <AppLayout>
      <style>{styles}</style>

      {/* ── PAGE HEADER ── */}
      <div className="tl-page-header">
        <div>
          <h5 className="tl-page-title">Module List</h5>
          <nav className="tl-breadcrumb">
            <Link to="/admin">Dashboard</Link>
            <i className="bi bi-chevron-right" />
            <span>Modules</span>
          </nav>
        </div>
        <button className="tl-add-btn" onClick={() => {
          const currentUserOption = isAdmin ? [] : [{ value: loggedInUserId, label: users.find(u => u.id === loggedInUserId)?.name || "You" }];
          setCreateFormData({ project_id: null, newProjectName: "", tasks: [{ task: "", assigned_to: currentUserOption }] });
          setIsAddingProject(false);
          setShowCreateModal(true);
        }}>
          <i className="bi bi-plus-lg" /> Add Module
        </button>
      </div>

      {/* ── CARD ── */}
      <div className="tl-card">
        {/* Toolbar */}
        <div className="tl-toolbar">
          <div className="tl-search-wrap">
            <i className="bi bi-search tl-search-icon" />
            <input
              className="tl-search"
              type="text"
              placeholder="Search modules, projects, assignees…"
              value={searchText}
              onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
            />
            {searchText && (
              <button className="tl-search-clear" title="Clear search" onClick={() => setSearchText("")}>
                <i className="bi bi-x" />
              </button>
            )}
          </div>
          <div className="tl-status-filter">
            <SharedSelect
              value={statusFilter}
              onChange={(v) => { setStatusFilter(v || "all"); setPage(1); }}
              options={statusOptions}
              placeholder="All Statuses"
              isClearable={false}
            />
          </div>
          <span className="tl-count">{filtered.length} of {tasks.length} modules</span>
        </div>

        {/* Table */}
        <div className="tl-table-wrap">
          <table className="tl-table">
            <thead>
              <tr>
                <th className="tl-th-sm">#</th>
                {[
                  { key: "created_at", label: "Date" },
                  { key: "project_name", label: "Project" },
                  { key: "task", label: "Module" },
                  { key: null, label: "Assigned To" },
                  { key: "created_by_name", label: "Created By" },
                  { key: "total_man_hrs", label: "Man Hrs" },
                  { key: "status", label: "Status" },
                ].map(({ key, label }) => (
                  <th
                    key={label}
                    className={key ? "tl-th-sort" : ""}
                    onClick={key ? () => handleSort(key) : undefined}
                  >
                    {label}
                    {key && sortField === key && (
                      <i className={`bi bi-chevron-${sortOrder === "asc" ? "up" : "down"} tl-sort-icon`} />
                    )}
                  </th>
                ))}
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="tl-state-cell">
                  <div className="tl-loading"><i className="bi bi-arrow-repeat tl-spin" /> Loading modules…</div>
                </td></tr>
              ) : paginated.length === 0 ? (
                <tr><td colSpan={9} className="tl-state-cell">
                  <div className="tl-empty"><i className="bi bi-inbox" /><span>
                    {tasks.length > 0
                      ? `No results${statusFilter !== "all" ? ` for status “${statusFilter}”` : ""}${searchText ? ` matching “${searchText}”` : ""}`
                      : "No modules found"}
                  </span></div>
                </td></tr>
              ) : paginated.map((task, idx) => {
                const assignees = task.assigned_to_names ? task.assigned_to_names.split(",").map((u) => u.trim()) : [];
                const canEdit = task.virtual ? isAdmin : (isAdmin || task.created_by === loggedInUserId);
                const sc = statusConfig[task.status] || statusConfig["In Progress"];
                return (
                  <tr key={task.id} className="tl-tr">
                    <td className="tl-td-muted">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                    <td className="tl-td-muted tl-nowrap">{fmtDate(task.created_at)}</td>
                    <td>
                      <span className="tl-project-pill">{task.project_name || "—"}</span>
                    </td>
                    <td className="tl-task-cell" title={task.task} style={{ cursor: "pointer", color: "var(--primary)", fontWeight: 500 }} onClick={() => openDetail(task)}>{task.task}</td>
                    <td>
                      <div className="tl-assignees">
                        {assignees.slice(0, 3).map((name, i) => (
                          <span key={i} className="tl-assignee-chip">{name}</span>
                        ))}
                        {assignees.length > 3 && (
                          <span className="tl-assignee-more">+{assignees.length - 3}</span>
                        )}
                      </div>
                    </td>
                    <td className="tl-td-muted">{task.created_by_name || "—"}</td>
                    <td className="tl-td-muted tl-nowrap">
                      {task.user_hours && task.user_hours.length > 0 ? (
                        <div className="tl-hrs-split">
                          {task.user_hours.map((uh, i) => (
                            <div key={i} className="tl-hrs-card">
                              <div className="tl-hrs-card-left">
                                <span className="tl-hrs-avatar">{(uh.user_name || "?")[0].toUpperCase()}</span>
                                <span className="tl-hrs-user">{uh.user_name}</span>
                              </div>
                              <div className="tl-hrs-card-right">
                                <i className="bi bi-clock" />
                                <span className="tl-hrs-val">{fmtHrs(uh.user_hrs)}</span>
                              </div>
                            </div>
                          ))}
                          <div className="tl-hrs-total-row">
                            <i className="bi bi-bar-chart-line-fill" />
                            <span>{fmtHrs(task.total_man_hrs)} total</span>
                          </div>
                        </div>
                      ) : (
                        <span className="tl-hrs-empty"><i className="bi bi-dash-circle" /> 0h</span>
                      )}
                    </td>
                    <td>
                      <span className="tl-status-pill" style={{ background: sc.bg, color: sc.color, borderColor: sc.border }}>
                        {task.status || "In Progress"}
                      </span>
                    </td>
                    <td>
                      <div className="tl-actions">
                        <button
                          className="tl-action-btn tl-action-timesheet"
                          onClick={() => navigate(timesheetUrl(task))}
                          title="Add Timesheet"
                        >
                          <i className="bi bi-clock-history" />
                        </button>
                        {canEdit && (
                          <>
                            <button className="tl-action-btn tl-action-edit" onClick={() => openEditModal(task)} title="Edit">
                              <i className="bi bi-pencil" />
                            </button>
                            <button className="tl-action-btn tl-action-delete" onClick={() => setDeleteConfirm(task)} title="Delete">
                              <i className="bi bi-trash" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="tl-pagination">
            <span className="tl-page-info">
              Page {page} of {totalPages} · {filtered.length} results
            </span>
            <div className="tl-page-btns">
              <button className="tl-page-btn" title="First page" disabled={page === 1} onClick={() => setPage(1)}><i className="bi bi-chevron-double-left" /></button>
              <button className="tl-page-btn" title="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}><i className="bi bi-chevron-left" /></button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const p = Math.max(1, Math.min(totalPages - 4, page - 2)) + i;
                return (
                  <button key={p} className={`tl-page-btn ${p === page ? "active" : ""}`} onClick={() => setPage(p)}>{p}</button>
                );
              })}
              <button className="tl-page-btn" title="Next page" disabled={page === totalPages} onClick={() => setPage(page + 1)}><i className="bi bi-chevron-right" /></button>
              <button className="tl-page-btn" title="Last page" disabled={page === totalPages} onClick={() => setPage(totalPages)}><i className="bi bi-chevron-double-right" /></button>
            </div>
          </div>
        )}
      </div>

      {/* ── DELETE CONFIRM MODAL ── */}
      {deleteConfirm && (
        <>
          <div className="ul-overlay" onClick={() => setDeleteConfirm(null)} />
          <div style={{ position:"fixed", inset:0, zIndex:1001, display:"flex", alignItems:"center", justifyContent:"center", padding:16, pointerEvents:"none" }}>
            <div className="ul-modal ul-modal-sm" style={{ pointerEvents:"all" }}>
              <div className="ul-modal-body" style={{ padding: "28px 24px", textAlign: "center" }}>
                <div className="ul-delete-icon"><i className="bi bi-exclamation-triangle" /></div>
                <p className="ul-delete-title">Delete Module?</p>
                {deleteConfirm.virtual ? (
                  <p className="ul-delete-sub">
                    This will permanently delete <strong>{deleteConfirm.entry_count}</strong>{" "}
                    {deleteConfirm.entry_count === 1 ? "entry" : "entries"} ({fmtHrs(deleteConfirm.total_man_hrs)})
                    from all users for <strong>"{deleteConfirm.task}"</strong>. This action cannot be undone.
                  </p>
                ) : (
                  <p className="ul-delete-sub">Are you sure you want to delete <strong>"{deleteConfirm.task}"</strong>? This action cannot be undone.</p>
                )}
                <div className="ul-delete-actions">
                  <button className="ul-btn ul-btn-ghost" onClick={() => setDeleteConfirm(null)}>Cancel</button>
                  <button className="ul-btn ul-btn-danger" onClick={() => handleDelete(deleteConfirm)}>
                    <i className="bi bi-trash" /> Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── EDIT MODAL ── */}
      {showEditModal && selectedTask && (
        <>
          <div className="ul-overlay" onClick={() => setShowEditModal(false)} />
          <div style={{ position:"fixed", inset:0, zIndex:1001, display:"flex", alignItems:"center", justifyContent:"center", padding:16, pointerEvents:"none" }}>
            <div className="ul-modal ul-modal-lg" style={{ pointerEvents:"all" }}>
              <div className="ul-modal-header">
                <div className="ul-modal-header-left">
                  <div className="ul-modal-icon ul-modal-icon-primary"><i className="bi bi-pencil-square" /></div>
                  <div>
                    <h6 className="ul-modal-title">Edit Module</h6>
                    <p className="ul-modal-sub">Update module details below</p>
                  </div>
                </div>
                <button className="ul-modal-close" title="Close" onClick={() => setShowEditModal(false)}><i className="bi bi-x-lg" /></button>
              </div>

              <div className="ul-modal-body">
                <div className="ul-form-grid">
                  <div className="ul-field">
                    <label className="ul-label">Date</label>
                    <input className="ul-input" value={fmtDate(selectedTask.created_at)} disabled />
                  </div>
                  <div className="ul-field">
                    <label className="ul-label">Project</label>
                    <input className="ul-input" value={selectedTask.project_name} disabled />
                  </div>
                  <div className="ul-field">
                    <label className="ul-label">Created By</label>
                    <input className="ul-input" value={selectedTask.created_by_name} disabled />
                  </div>
                </div>
                <div className="ul-field">
                  <label className="ul-label">Module Name</label>
                  {selectedTask.virtual && (
                    <p style={{ fontSize: 11.5, color: "var(--t-muted)", margin: "0 0 6px" }}>
                      Renaming converts this freezed module into a normal module of the project.
                    </p>
                  )}
                  <input
                    className="ul-input"
                    type="text"
                    value={editFormData.task}
                    onChange={(e) => setEditFormData({ ...editFormData, task: e.target.value })}
                    placeholder="Enter module name…"
                  />
                </div>
                <div className="ul-form-grid">
                  <div className="ul-field" style={{ gridColumn: "span 2" }}>
                    <label className="ul-label">Assigned To</label>
                    <Select
                      isMulti
                      options={userOptions}
                      value={editFormData.assigned_to}
                      onChange={(sel) => setEditFormData({ ...editFormData, assigned_to: resolveAssignee(sel) })}
                      placeholder="Select users…"
                      styles={selectStyles}
                      menuPosition="fixed"
                      menuPortalTarget={document.body}
                    />
                  </div>
                  <div className="ul-field">
                    <label className="ul-label">Status</label>
                    <div className="tl-radio-group">
                      {["In Progress", "Completed"].map((val) => {
                        const sc = statusConfig[val];
                        return (
                          <label
                            key={val}
                            className={`tl-radio-btn ${editFormData.status === val ? "active" : ""}`}
                            style={editFormData.status === val ? { background: sc.bg, color: sc.color, borderColor: sc.border } : {}}
                          >
                            <input type="radio" name="edit_status" value={val} checked={editFormData.status === val}
                              onChange={(e) => setEditFormData({ ...editFormData, status: e.target.value })} />
                            {val}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="ul-modal-footer">
                <button className="ul-btn ul-btn-ghost" onClick={() => setShowEditModal(false)}>Cancel</button>
                <div className="ul-modal-footer-right">
                  <button className="ul-btn ul-btn-primary" onClick={handleEditSave}>
                    <i className="bi bi-check-lg" /> Save Changes
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── CREATE MODAL ── */}
      {showCreateModal && (
        <>
          <div className="ul-overlay" onClick={() => setShowCreateModal(false)} />
          <div style={{ position:"fixed", inset:0, zIndex:1001, display:"flex", alignItems:"center", justifyContent:"center", padding:16, pointerEvents:"none" }}>
            <div className="ul-modal ul-modal-lg" style={{ pointerEvents:"all" }}>
              <div className="ul-modal-header">
                <div className="ul-modal-header-left">
                  <div className="ul-modal-icon ul-modal-icon-success"><i className="bi bi-plus-circle" /></div>
                  <div>
                    <h6 className="ul-modal-title">Create Modules</h6>
                    <p className="ul-modal-sub">Add new modules to a project</p>
                  </div>
                </div>
                <button className="ul-modal-close" title="Close" onClick={() => setShowCreateModal(false)}><i className="bi bi-x-lg" /></button>
              </div>

              <div className="ul-modal-body">
                <div className="ul-form-grid">
                  <div className="ul-field">
                    <label className="ul-label">Date</label>
                    <input className="ul-input" value={fmtDate(new Date())} disabled />
                  </div>
                  <div className="ul-field" style={{ gridColumn: "span 2" }}>
                    <label className="ul-label">Project</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <div style={{ flex: 1 }}>
                        <SharedSelect
                          value={createFormData.project_id || ""}
                          onChange={(val) => setCreateFormData({ ...createFormData, project_id: parseInt(val) })}
                          options={projects.map((p) => ({ value: p.id, label: p.company_name ? `${p.project_name} — ${p.company_name}` : p.project_name }))}
                          placeholder="— Select Project —"
                          isDisabled={isAddingProject}
                        />
                      </div>
                      <button
                        className={`ul-btn ${isAddingProject ? "ul-btn-danger" : "ul-btn-ghost"}`}
                        title={isAddingProject ? "Cancel new project" : "Add new project"}
                        onClick={() => setIsAddingProject(!isAddingProject)}
                        style={{ flexShrink: 0 }}
                      >
                        {isAddingProject ? <i className="bi bi-x" /> : <i className="bi bi-plus" />}
                      </button>
                    </div>
                    {isAddingProject && (
                      <div style={{ marginTop: 8 }}>
                        <SharedSelect
                          value={newProjectCompany}
                          onChange={(val) => setNewProjectCompany(val)}
                          options={companies.map((c) => ({ value: c.id, label: c.company_name }))}
                          placeholder="— Select Company for new project —"
                        />
                      </div>
                    )}
                    {isAddingProject && (
                      <input
                        className="ul-input"
                        type="text"
                        placeholder="Enter new project name…"
                        value={createFormData.newProjectName}
                        onChange={(e) => setCreateFormData({ ...createFormData, newProjectName: e.target.value })}
                        style={{ marginTop: 8 }}
                      />
                    )}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
                    <span className="ul-label">Modules</span>
                    <button className="ul-btn ul-btn-ghost" onClick={handleAddTaskRow} style={{ padding: "5px 12px", fontSize: 12 }}>
                      <i className="bi bi-plus" /> Add Module
                    </button>
                  </div>

                  {createFormData.tasks.map((t, idx) => (
                    <div key={idx} className="tl-task-block" style={{ marginBottom: 12, border: "1px solid var(--border)", borderRadius: "var(--radius)", padding: 14 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "var(--t-muted)" }}>Module {idx + 1}</span>
                        {createFormData.tasks.length > 1 && (
                          <button className="ul-btn ul-btn-ghost" title="Remove module" onClick={() => handleRemoveTaskRow(idx)} style={{ padding: "3px 8px", fontSize: 12, color: "var(--danger)" }}>
                            <i className="bi bi-x" />
                          </button>
                        )}
                      </div>
                      <div className="ul-form-grid">
                        <div className="ul-field" style={{ gridColumn: "span 2" }}>
                          <label className="ul-label">Module Name</label>
                          <input
                            className="ul-input"
                            type="text"
                            placeholder="Enter module name…"
                            value={t.task}
                            onChange={(e) => handleCreateTaskChange(idx, "task", e.target.value)}
                          />
                        </div>
                        <div className="ul-field">
                          <label className="ul-label">Assigned To</label>
                          {isAdmin ? (
                            <Select
                              isMulti
                              options={userOptions}
                              value={t.assigned_to}
                              onChange={(sel) => handleCreateTaskChange(idx, "assigned_to", resolveAssignee(sel))}
                              placeholder="Select users..."
                              styles={selectStyles}
                              menuPosition="fixed"
                              menuPortalTarget={document.body}
                            />
                          ) : (
                            <input
                              className="ul-input"
                              value={users.find(u => u.id === loggedInUserId)?.name || "You"}
                              disabled
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="ul-modal-footer">
                <button className="ul-btn ul-btn-ghost" onClick={() => setShowCreateModal(false)}>Cancel</button>
                <div className="ul-modal-footer-right">
                  <button className="ul-btn ul-btn-primary" onClick={handleCreateSave}>
                    <i className="bi bi-send" /> Save Modules
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Module Detail Modal */}
      {detailModuleId && (
        <ModuleDetailModal
          moduleId={detailModuleId}
          fvKey={detailFv?.key}
          projectId={detailFv?.projectId}
          onClose={() => { setDetailModuleId(null); setDetailFv(null); }}
          onNavigate={(type, id) => {
            setDetailModuleId(null);
            setDetailFv(null);
            if (type === "project") navigate(`/admin/projects/${id}`);
            else if (type === "module") setDetailModuleId(id);
            else if (type === "user") navigate(`/admin/users/${id}`);
          }}
        />
      )}
    </AppLayout>
  );
}

// ── React Select custom styles matching design system (theme/accent aware) ──
const selectStyles = {
  control: (base, state) => ({
    ...base,
    borderColor: state.isFocused ? "var(--primary)" : "transparent",
    backgroundColor: "var(--bg-muted)",
    boxShadow: state.isFocused ? "0 0 0 3px var(--primary-ring)" : "none",
    borderRadius: "8px",
    fontSize: "13px",
    fontFamily: "var(--font)",
    color: "var(--t-base)",
    minHeight: "38px",
    "&:hover": { borderColor: "var(--primary)" },
  }),
  input: (base) => ({ ...base, color: "var(--t-base)" }),
  menu: (base) => ({
    ...base,
    borderRadius: "10px",
    fontSize: "13px",
    backgroundColor: "var(--bg-card)",
    boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
    zIndex: 9999,
    overflow: "hidden",
  }),
  menuList: (base) => ({ ...base, backgroundColor: "var(--bg-card)" }),
  menuPortal: (base) => ({ ...base, zIndex: 9999 }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isSelected
      ? "var(--primary)"
      : state.isFocused
        ? "var(--primary-soft)"
        : "transparent",
    color: state.isSelected ? "#fff" : "var(--t-base)",
    fontWeight: state.isSelected ? 600 : 400,
  }),
  multiValue: (base) => ({
    ...base,
    backgroundColor: "var(--primary-soft)",
    borderRadius: "6px",
  }),
  multiValueLabel: (base) => ({
    ...base,
    color: "var(--primary)",
    fontWeight: 600,
    fontSize: "12px",
  }),
  multiValueRemove: (base) => ({
    ...base,
    color: "var(--primary)",
    "&:hover": { backgroundColor: "var(--primary)", color: "var(--on-primary)" },
  }),
  placeholder: (base) => ({ ...base, color: "var(--t-light)", fontSize: "13px" }),
  singleValue: (base) => ({ ...base, color: "var(--t-base)", fontWeight: 500 }),
  indicatorSeparator: () => ({ display: "none" }),
  dropdownIndicator: (base) => ({ ...base, color: "var(--t-muted)", padding: "4px" }),
  clearIndicator: (base) => ({ ...base, color: "var(--t-muted)", padding: "4px" }),
  loadingMessage: (base) => ({ ...base, color: "var(--t-muted)" }),
  noOptionsMessage: (base) => ({ ...base, color: "var(--t-muted)" }),
};

// ================= STYLES =================
const styles = `
  /* Page header */
  .tl-page-header {
    display: flex; align-items: flex-start; justify-content: space-between;
    margin-bottom: 20px; flex-wrap: wrap; gap: 12px;
  }
  .tl-page-title {
    font-size: 24px; font-weight: 800; color: var(--t-base);
    margin: 0; letter-spacing: -0.02em;
  }
  .tl-breadcrumb {
    display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--t-muted);
  }
  .tl-breadcrumb a { color: var(--primary); text-decoration: none; font-weight: 500; }
  .tl-breadcrumb a:hover { text-decoration: underline; }
  .tl-breadcrumb i { font-size: 10px; opacity: 0.5; }
  .tl-add-btn {
    display: flex; align-items: center; gap: 7px;
    padding: 9px 18px; background: var(--primary); color: var(--on-primary);
    border: none; border-radius: var(--radius); font-size: 13px; font-weight: 600;
    cursor: pointer; transition: background 0.15s, transform 0.15s;
    font-family: var(--font);
  }
  .tl-add-btn:hover { background: var(--primary-dark); transform: translateY(-1px); }

  /* Card */
  .tl-card {
    background: var(--bg-card);
    border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card), 0 24px 60px -30px rgba(15, 23, 42, 0.20); overflow: hidden;
  }

  /* Toolbar */
  .tl-toolbar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 20px; border-bottom: 1px solid var(--border-soft); gap: 12px;
  }
  .tl-search-wrap {
    position: relative; display: flex; align-items: center; flex: 1; max-width: 360px;
  }
  .tl-search-icon {
    position: absolute; left: 11px; color: var(--t-muted); font-size: 13px; pointer-events: none;
  }
  .tl-search {
    width: 100%; padding: 8px 32px 8px 34px;
    border: none; border-radius: var(--radius);
    font-size: 13px; color: var(--t-base); background: var(--bg-muted);
    font-family: var(--font); outline: none;
    transition: box-shadow 0.15s;
  }
  .tl-search:focus { box-shadow: 0 0 0 3px var(--primary-ring); }
  .tl-search-clear {
    position: absolute; right: 8px; background: none; border: none;
    color: var(--t-muted); cursor: pointer; font-size: 14px; padding: 2px;
    display: flex; align-items: center; justify-content: center;
  }
  .tl-search-clear:hover { color: var(--t-base); }
  .tl-count {
    font-size: 12px; font-weight: 600; color: var(--t-muted);
    background: var(--bg-card); box-shadow: var(--shadow-sm);
    border-radius: 20px; padding: 3px 10px; white-space: nowrap;
  }
  .tl-status-filter { min-width: 165px; flex: 0 0 auto; }

  /* Table */
  .tl-table-wrap { overflow-x: auto; }
  .tl-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .tl-table thead tr { border-bottom: 1px solid var(--border-soft); }
  .tl-table th {
    padding: 10px 14px; font-size: 10.5px; font-weight: 700;
    color: var(--t-muted); text-transform: uppercase; letter-spacing: 0.06em;
    text-align: left; white-space: nowrap; background: var(--bg-card);
  }
  .tl-th-sm { width: 48px; text-align: center; }
  .tl-th-sort { cursor: pointer; user-select: none; }
  .tl-th-sort:hover { color: var(--primary); }
  .tl-sort-icon { margin-left: 4px; font-size: 9px; }
  .tl-table td { padding: 11px 14px; border-bottom: 1px solid var(--border-soft); vertical-align: middle; }
  .tl-tr { transition: background 0.1s; }
  .tl-tr:hover td { background: var(--bg-hover); }
  .tl-tr:last-child td { border-bottom: none; }
  .tl-td-muted { color: var(--t-muted); font-size: 12.5px; }
  .tl-nowrap { white-space: nowrap; }
  .tl-task-cell { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--t-base); font-weight: 500; }

  /* Chips */
  .tl-project-pill {
    display: inline-block; font-size: 11.5px; font-weight: 700;
    padding: 3px 10px; border-radius: 20px;
    background: var(--primary-soft); color: var(--primary); white-space: nowrap;
  }
  .tl-assignees { display: flex; flex-wrap: wrap; gap: 4px; }
  .tl-assignee-chip {
    font-size: 11px; font-weight: 600; padding: 2px 8px;
    background: var(--info-soft); color: var(--info); border-radius: 20px; white-space: nowrap;
  }
  .tl-assignee-more {
    font-size: 11px; font-weight: 700; padding: 2px 7px;
    background: var(--bg-card); color: var(--t-muted); border-radius: 20px;
    box-shadow: var(--shadow-sm);
  }
  .tl-status-pill {
    display: inline-block; font-size: 11px; font-weight: 700;
    padding: 3px 10px; border-radius: 20px; white-space: nowrap;
  }

  /* Hours split-up */
  .tl-hrs-split { display: flex; flex-direction: column; gap: 4px; }
  .tl-hrs-card {
    display: flex; align-items: center; justify-content: space-between;
    background: var(--bg-muted); border-radius: 6px;
    padding: 4px 8px; gap: 10px;
    box-shadow: var(--shadow-card), 0 24px 60px -30px rgba(15, 23, 42, 0.20);
  }
  .tl-hrs-card:hover { background: var(--primary-soft); }
  .tl-hrs-card-left { display: flex; align-items: center; gap: 6px; }
  .tl-hrs-card-right { display: flex; align-items: center; gap: 4px; }
  .tl-hrs-avatar {
    width: 20px; height: 20px; border-radius: 50%;
    background: linear-gradient(135deg, var(--primary), var(--primary-light));
    color: var(--on-primary); font-size: 9px; font-weight: 700;
    display: flex; align-items: center; justify-content: center; flex-shrink: 0;
  }
  .tl-hrs-user { font-size: 11px; font-weight: 500; color: var(--t-muted); }
  .tl-hrs-card-right i { font-size: 9px; color: var(--primary); }
  .tl-hrs-val { font-size: 11px; font-weight: 700; color: var(--t-base); }
  .tl-hrs-total-row {
    display: flex; align-items: center; gap: 5px;
    font-size: 10.5px; font-weight: 700; color: var(--primary);
    border-top: 1px solid var(--border-soft); padding-top: 4px; margin-top: 2px;
  }
  .tl-hrs-total-row i { font-size: 11px; }
  .tl-hrs-empty { display: flex; align-items: center; gap: 4px; color: var(--t-muted); font-size: 12px; }
  .tl-hrs-empty i { font-size: 12px; }

  /* Actions */
  .tl-actions { display: flex; gap: 6px; }
  .tl-action-btn {
    width: 30px; height: 30px; border-radius: var(--radius);
    display: flex; align-items: center; justify-content: center;
    font-size: 12px; cursor: pointer; transition: all 0.15s;
  }
  .tl-action-edit { background: var(--primary-soft); color: var(--primary); }
  .tl-action-edit:hover { background: var(--primary); color: var(--on-primary); }
  .tl-action-timesheet { background: var(--success-soft); color: var(--success); }
  .tl-action-timesheet:hover { background: var(--success); color: #fff; }
  .tl-action-delete { background: var(--danger-soft); color: var(--danger); }
  .tl-action-delete:hover { background: var(--danger); color: #fff; }

  /* States */
  .tl-state-cell { padding: 0 !important; border: none !important; }
  .tl-loading, .tl-empty {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 8px; padding: 56px 20px; color: var(--t-muted); font-size: 13px;
  }
  .tl-empty i { font-size: 28px; opacity: 0.35; }
  .tl-spin { animation: tl-spin 0.7s linear infinite; display: inline-block; }
  @keyframes tl-spin { to { transform: rotate(360deg); } }

  /* Pagination */
  .tl-pagination {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 20px; border-top: 1px solid var(--border-soft); flex-wrap: wrap; gap: 10px;
  }
  .tl-page-info { font-size: 12px; color: var(--t-muted); }
  .tl-page-btns { display: flex; gap: 4px; }
  .tl-page-btn {
    width: 30px; height: 30px; border-radius: var(--radius); border: none;
    background: var(--bg-muted); color: var(--t-muted);
    font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.15s;
    display: flex; align-items: center; justify-content: center;
    font-family: var(--font);
  }
  .tl-page-btn:hover:not(:disabled) { color: var(--primary); }
  .tl-page-btn.active { background: var(--primary); color: var(--on-primary); }
  .tl-page-btn:disabled { opacity: 0.35; cursor: not-allowed; }

  /* ── MODALS ── */
  .ul-modal {
    border: none;
    box-shadow: var(--shadow-card), 0 24px 60px -30px rgba(15, 23, 42, 0.20);
  }
  .tl-modal-overlay {
    position: fixed; inset: 0;
    background: rgba(17,24,39,0.45); backdrop-filter: blur(2px); z-index: 200;
  }
  .tl-modal-wrap {
    position: fixed; inset: 0; z-index: 201;
    display: flex; align-items: center; justify-content: center;
    padding: 16px; pointer-events: none;
  }
  .tl-modal {
    width: 80%; max-width: 560px; max-height: calc(100vh - 32px);
    background: var(--bg-card); border-radius: var(--radius-lg);
    box-shadow: var(--shadow-card), 0 24px 60px -30px rgba(15, 23, 42, 0.20);
    display: flex; flex-direction: column; overflow: hidden;
    pointer-events: all; animation: tl-modal-center-in 0.22s ease;
  }
  .tl-modal-sm { max-width: 420px; }
  .tl-modal-wide { max-width: 640px; }
  @keyframes tl-modal-center-in {
    from { opacity: 0; transform: scale(0.96); }
    to   { opacity: 1; transform: scale(1); }
  }

  .tl-modal-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 18px 20px 16px; border-bottom: 1px solid var(--border-soft); flex-shrink: 0;
  }
  .tl-modal-header-left { display: flex; flex-direction: column; gap: 5px; }
  .tl-modal-title { font-size: 14px; font-weight: 700; color: var(--t-base); margin: 0; letter-spacing: -0.01em; }
  .tl-modal-badge {
    display: inline-flex; align-items: center; gap: 5px;
    font-size: 10.5px; font-weight: 700; padding: 2px 9px;
    border-radius: 20px; width: fit-content; letter-spacing: 0.03em;
  }
  .tl-modal-close {
    width: 30px; height: 30px; border-radius: var(--radius);
    background: var(--bg-muted); display: flex; align-items: center; justify-content: center;
    cursor: pointer; color: var(--t-muted); font-size: 13px; transition: all 0.15s; flex-shrink: 0;
  }
  .tl-modal-close:hover { background: var(--danger-soft); color: var(--danger); }

  .tl-modal-body {
    flex: 1; overflow-y: auto; padding: 20px;
    display: flex; flex-direction: column; gap: 14px;
  }
  .tl-modal-body::-webkit-scrollbar { width: 4px; }
  .tl-modal-body::-webkit-scrollbar-thumb { background: var(--border); border-radius: 4px; }

  .tl-modal-footer {
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 20px; border-top: 1px solid var(--border-soft); flex-shrink: 0; gap: 8px;
  }
  .tl-footer-right { display: flex; gap: 8px; margin-left: auto; }

  /* Form fields */
  .tl-field { display: flex; flex-direction: column; gap: 6px; }
  .tl-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .tl-label {
    font-size: 11px; font-weight: 700; color: var(--t-muted);
    text-transform: uppercase; letter-spacing: 0.05em;
  }
  .tl-label-sm { font-size: 10.5px; }
  .tl-input, .tl-textarea, .tl-select {
    width: 100%; padding: 9px 12px;
    border: none; border-radius: var(--radius);
    background: var(--bg-muted); font-size: 13px; color: var(--t-base);
    font-family: var(--font); outline: none;
    transition: box-shadow 0.15s;
  }
  .tl-input:focus, .tl-textarea:focus, .tl-select:focus {
    box-shadow: 0 0 0 3px var(--primary-ring);
  }
  .tl-input:disabled { background: var(--bg); color: var(--t-muted); cursor: default; }
  .tl-textarea { resize: none; line-height: 1.5; }
  .tl-select {
    appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236B7280' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat; background-position: right 12px center; padding-right: 32px; cursor: pointer;
  }
  .tl-select:disabled { background-color: var(--bg); color: var(--t-muted); cursor: default; }
  .tl-mt { margin-top: 8px; }

  /* Project row */
  .tl-project-row { display: flex; gap: 6px; }
  .tl-project-row .tl-select { flex: 1; }
  .tl-toggle-new-btn {
    width: 38px; height: 38px; border-radius: var(--radius);
    background: var(--success-soft); color: var(--success); font-size: 16px; font-weight: 700;
    cursor: pointer; display: flex; align-items: center; justify-content: center;
    transition: all 0.15s; flex-shrink: 0;
  }
  .tl-toggle-new-btn.cancel { background: var(--danger-soft); color: var(--danger); }
  .tl-toggle-new-btn:hover { filter: brightness(0.92); }

  /* Radio group */
  .tl-radio-group { display: flex; gap: 8px; flex-wrap: wrap; }
  .tl-radio-btn {
    display: flex; align-items: center; gap: 6px;
    padding: 7px 14px; border-radius: var(--radius); background: var(--bg-muted);
    font-size: 12.5px; font-weight: 500; color: var(--t-muted);
    cursor: pointer; transition: all 0.15s; user-select: none;
  }
  .tl-radio-btn input[type="radio"] { display: none; }
  .tl-radio-btn.active { font-weight: 700; }

  /* Tasks section */
  .tl-tasks-section { display: flex; flex-direction: column; gap: 10px; }
  .tl-tasks-header {
    display: flex; align-items: center; justify-content: space-between;
    margin-bottom: 2px;
  }
  .tl-task-block {
    border-radius: var(--radius);
    padding: 14px; background: var(--bg); display: flex; flex-direction: column; gap: 10px;
    box-shadow: var(--shadow-card), 0 24px 60px -30px rgba(15, 23, 42, 0.20);
  }
  .tl-task-block-header {
    display: flex; align-items: center; justify-content: space-between;
  }
  .tl-task-num { font-size: 11px; font-weight: 700; color: var(--primary); text-transform: uppercase; letter-spacing: 0.06em; }
  .tl-add-row-btn {
    display: flex; align-items: center; gap: 5px;
    padding: 5px 12px;
    background: var(--success-soft); color: var(--success); border-radius: var(--radius);
    font-size: 12px; font-weight: 700; cursor: pointer; transition: all 0.15s;
    font-family: var(--font);
  }
  .tl-add-row-btn:hover { background: var(--success); color: #fff; }
  .tl-remove-btn {
    width: 24px; height: 24px; border-radius: 6px;
    background: var(--danger-soft); color: var(--danger);
    font-size: 14px; cursor: pointer; display: flex; align-items: center; justify-content: center;
    transition: all 0.15s;
  }
  .tl-remove-btn:hover { background: var(--danger); color: #fff; }

  /* Delete confirm */
  .tl-delete-warn { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 8px 0; text-align: center; }
  .tl-delete-icon { width: 52px; height: 52px; border-radius: 50%; background: var(--danger-soft); color: var(--danger); font-size: 22px; display: flex; align-items: center; justify-content: center; }
  .tl-delete-msg { font-size: 14px; font-weight: 600; color: var(--t-base); margin: 0; }
  .tl-delete-task { font-size: 12.5px; color: var(--t-muted); margin: 0; max-width: 280px; overflow: hidden; text-overflow: ellipsis; }

  /* Buttons */
  .tl-btn {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 8px 16px; border-radius: var(--radius);
    font-size: 13px; font-weight: 600; cursor: pointer;
    transition: all 0.15s; border: 1px solid transparent;
    font-family: var(--font); white-space: nowrap;
  }
  .tl-btn:disabled { opacity: 0.6; cursor: not-allowed; }
  .tl-btn-primary { background: var(--primary); color: var(--on-primary); }
  .tl-btn-primary:hover:not(:disabled) { background: var(--primary-dark); }
  .tl-btn-ghost { background: var(--bg-muted); border-color: transparent; color: var(--t-muted); }
  .tl-btn-ghost:hover { background: var(--bg); }
  .tl-btn-danger { background: var(--danger-soft); color: var(--danger); }
  .tl-btn-danger:hover:not(:disabled) { background: var(--danger); color: #fff; }
`;
