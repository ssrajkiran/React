import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { toast } from "react-toastify";
import AppLayout from "../../components/layout/AppLayout";
import SharedSelect from "../../components/SharedSelect";
import Pagination from "../../components/ui/Pagination";
import listPageStyles from "../../components/ui/listPageStyles";
import api from "../../api";

const PAGE_SIZE = 10;
const ALL = "all";

const errMsg = (err, fallback) => err?.response?.data?.message || fallback;

export default function ProjectList() {
  const [projects, setProjects] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [companyFilter, setCompanyFilter] = useState(ALL);
  const [projectFilter, setProjectFilter] = useState(ALL);
  const [page, setPage] = useState(1);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ company_id: "", project_name: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [alertMsg, setAlertMsg] = useState("");

  // Inline "add company" (the + button beside the company dropdown)
  const [showCompanyModal, setShowCompanyModal] = useState(false);
  const [newCompanyName, setNewCompanyName] = useState("");
  const [companyError, setCompanyError] = useState("");
  const [companySaving, setCompanySaving] = useState(false);

  let isAdmin = false;
  try {
    isAdmin = JSON.parse(atob(localStorage.getItem("token").split(".")[1])).role === "admin";
  } catch { /* not logged in */ }

  const load = async () => {
    setLoading(true);
    try {
      const [p, c] = await Promise.all([api.get("/projects"), api.get("/companies")]);
      setProjects(p.data || []);
      setCompanies(c.data || []);
    } catch (err) {
      toast.error(errMsg(err, "Failed to load projects"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const companyOptions = useMemo(
    () => companies.map((c) => ({ value: c.id, label: c.company_name })),
    [companies]
  );
  const filterOptions = useMemo(
    () => [{ value: ALL, label: "All Companies" }, ...companyOptions],
    [companyOptions]
  );
  // Project dropdown follows the selected company
  const projectFilterOptions = useMemo(
    () => [
      { value: ALL, label: "All Projects" },
      ...projects
        .filter((p) => companyFilter === ALL || p.company_id === companyFilter)
        .map((p) => ({ value: p.id, label: p.project_name })),
    ],
    [projects, companyFilter]
  );

  const filtered = useMemo(() => {
    const t = searchText.trim().toLowerCase();
    return projects.filter((p) => {
      if (companyFilter !== ALL && p.company_id !== companyFilter) return false;
      if (projectFilter !== ALL && p.id !== projectFilter) return false;
      if (!t) return true;
      return (
        (p.project_name || "").toLowerCase().includes(t) ||
        (p.company_name || "").toLowerCase().includes(t)
      );
    });
  }, [projects, searchText, companyFilter, projectFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openModal = (project = null) => {
    setEditing(project);
    setForm({
      // Pre-select the company currently being filtered on when adding
      company_id: project ? project.company_id || "" : companyFilter !== ALL ? companyFilter : "",
      project_name: project ? project.project_name : "",
    });
    setError("");
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.company_id) { setError("Please select a company"); return; }
    if (!form.project_name.trim()) { setError("Project name is required"); return; }
    setSaving(true);
    setError("");
    try {
      const body = { company_id: form.company_id, project_name: form.project_name.trim() };
      if (editing) {
        await api.put(`/projects/${editing.id}`, body);
        toast.success("Project updated");
      } else {
        await api.post("/projects", body);
        toast.success("Project added");
      }
      setShowModal(false);
      load();
    } catch (err) {
      setError(errMsg(err, "Failed to save project"));
    } finally {
      setSaving(false);
    }
  };

  const handleAddCompany = async () => {
    const trimmed = newCompanyName.trim();
    if (!trimmed) { setCompanyError("Company name is required"); return; }
    setCompanySaving(true);
    setCompanyError("");
    try {
      const res = await api.post("/companies", { company_name: trimmed });
      const list = await api.get("/companies");
      setCompanies(list.data || []);
      setForm((f) => ({ ...f, company_id: res.data.id })); // auto-select the new company
      toast.success("Company added");
      setShowCompanyModal(false);
      setNewCompanyName("");
    } catch (err) {
      setCompanyError(errMsg(err, "Failed to add company"));
    } finally {
      setCompanySaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/projects/${deleteTarget.id}`);
      toast.success("Project deleted");
      setDeleteTarget(null);
      load();
    } catch (err) {
      setDeleteTarget(null);
      setAlertMsg(errMsg(err, "Failed to delete project"));
    }
  };

  const colSpan = isAdmin ? 4 : 3;

  return (
    <AppLayout>
      <style>{listPageStyles}</style>

      <div className="lp-page-header">
        <div>
          <h5 className="lp-page-title">Project List</h5>
          <nav className="lp-breadcrumb">
            <Link to="/admin">Dashboard</Link>
            <i className="bi bi-chevron-right" />
            <span>Management</span>
            <i className="bi bi-chevron-right" />
            <span>Projects</span>
            <i className="bi bi-chevron-right" />
            <span>Project List</span>
          </nav>
        </div>
        {isAdmin && (
          <button className="lp-add-btn" onClick={() => openModal()}>
            <i className="bi bi-plus-lg" /> Add Project
          </button>
        )}
      </div>

      <div className="lp-card">
        <div className="lp-toolbar">
          <div className="lp-toolbar-left">
            <div className="lp-search-wrap">
              <i className="bi bi-search lp-search-icon" />
              <input
                className="lp-search"
                placeholder="Search projects or companies…"
                value={searchText}
                onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
              />
              {searchText && (
                <button className="lp-search-clear" title="Clear" onClick={() => { setSearchText(""); setPage(1); }}>
                  <i className="bi bi-x" />
                </button>
              )}
            </div>
            <div className="lp-filter">
              <SharedSelect
                value={companyFilter}
                onChange={(v) => { setCompanyFilter(v || ALL); setProjectFilter(ALL); setPage(1); }}
                options={filterOptions}
                placeholder="All Companies"
                isClearable={false}
              />
            </div>
            <div className="lp-filter">
              <SharedSelect
                value={projectFilter}
                onChange={(v) => { setProjectFilter(v || ALL); setPage(1); }}
                options={projectFilterOptions}
                placeholder="All Projects"
                isClearable={false}
              />
            </div>
          </div>
          <span className="lp-count">{filtered.length} of {projects.length} projects</span>
        </div>

        <div className="lp-table-wrap">
          <table className="lp-table">
            <thead>
              <tr>
                <th className="lp-th-sno">S.NO</th>
                <th>Projects</th>
                <th>Companies</th>
                {isAdmin && <th className="lp-th-act">Action</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={colSpan} className="lp-state"><i className="bi bi-arrow-repeat" />Loading projects…</td></tr>
              ) : paginated.length === 0 ? (
                <tr><td colSpan={colSpan} className="lp-state">
                  <i className="bi bi-folder2-open" />
                  {projects.length ? "No projects match the current filters" : "No projects yet — click “Add Project” to create one"}
                </td></tr>
              ) : paginated.map((p, idx) => (
                <tr key={p.id} className="lp-tr">
                  <td className="lp-td-sno">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                  <td className="lp-name">{p.project_name}</td>
                  <td>
                    {p.company_name
                      ? <span className="lp-pill">{p.company_name}</span>
                      : <span className="lp-pill lp-pill-muted">Not linked</span>}
                  </td>
                  {isAdmin && (
                    <td>
                      <div className="lp-actions">
                        <button className="lp-action-btn lp-action-edit" title="Edit" onClick={() => openModal(p)}>
                          <i className="bi bi-pencil" />
                        </button>
                        <button className="lp-action-btn lp-action-delete" title="Delete" onClick={() => setDeleteTarget(p)}>
                          <i className="bi bi-trash" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination page={page} totalPages={totalPages} total={filtered.length} pageSize={PAGE_SIZE} onPageChange={setPage} />
      </div>

      {showModal && (
        <div className="ul-overlay" onClick={() => setShowModal(false)}>
          <div className="ul-modal ul-modal-md" onClick={(e) => e.stopPropagation()}>
            <div className="ul-modal-header">
              <div className="ul-modal-header-left">
                <div className={`ul-modal-icon ${editing ? "ul-modal-icon-primary" : "ul-modal-icon-success"}`}>
                  <i className={`bi ${editing ? "bi-pencil-square" : "bi-folder-plus"}`} />
                </div>
                <div>
                  <h6 className="ul-modal-title">{editing ? "Edit Project" : "Add Project"}</h6>
                  <p className="ul-modal-sub">Every project belongs to a company</p>
                </div>
              </div>
              <button className="ul-modal-close" title="Close" onClick={() => setShowModal(false)}><i className="bi bi-x-lg" /></button>
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-body">
              <div className="ul-form-grid-2">
                <div className="ul-field" style={{ gridColumn: "span 2" }}>
                  <label className="ul-label">Company</label>
                  <div className="lp-select-row">
                    <div className="lp-select-grow">
                      <SharedSelect
                        value={form.company_id}
                        onChange={(v) => setForm({ ...form, company_id: v })}
                        options={companyOptions}
                        placeholder="— Select Company —"
                      />
                    </div>
                    <button
                      type="button"
                      className="lp-plus-btn"
                      title="Add new company"
                      onClick={() => { setNewCompanyName(""); setCompanyError(""); setShowCompanyModal(true); }}
                    >
                      <i className="bi bi-plus-lg" />
                    </button>
                  </div>
                  {companies.length === 0 && (
                    <span className="lp-hint">
                      <i className="bi bi-info-circle" /> No companies yet. Click + to add one.
                    </span>
                  )}
                </div>
                <div className="ul-field" style={{ gridColumn: "span 2" }}>
                  <label className="ul-label">Project Name</label>
                  <input
                    className="ul-input"
                    value={form.project_name}
                    placeholder="Enter project name…"
                    onChange={(e) => setForm({ ...form, project_name: e.target.value })}
                    onKeyDown={(e) => e.key === "Enter" && handleSave()}
                  />
                </div>
              </div>
              {error && (
                <span className="ul-field-error"><i className="bi bi-exclamation-circle" /> {error}</span>
              )}
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <button className="ul-btn ul-btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="ul-btn ul-btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : editing ? "Update" : "Create Project"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showCompanyModal && (
        <div className="ul-overlay" style={{ zIndex: 1100 }} onClick={() => setShowCompanyModal(false)}>
          <div className="ul-modal ul-modal-md" style={{ width: "min(440px, calc(100vw - 32px))" }} onClick={(e) => e.stopPropagation()}>
            <div className="ul-modal-header">
              <div className="ul-modal-header-left">
                <div className="ul-modal-icon ul-modal-icon-success"><i className="bi bi-building-add" /></div>
                <div>
                  <h6 className="ul-modal-title">Add Company</h6>
                  <p className="ul-modal-sub">It will be selected for this project</p>
                </div>
              </div>
              <button className="ul-modal-close" title="Close" onClick={() => setShowCompanyModal(false)}><i className="bi bi-x-lg" /></button>
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-body">
              <div className="ul-field">
                <label className="ul-label">Company Name</label>
                <input
                  className="ul-input"
                  value={newCompanyName}
                  autoFocus
                  placeholder="e.g. Voltech Group"
                  onChange={(e) => setNewCompanyName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAddCompany()}
                />
              </div>
              {companyError && (
                <span className="ul-field-error"><i className="bi bi-exclamation-circle" /> {companyError}</span>
              )}
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <button className="ul-btn ul-btn-ghost" onClick={() => setShowCompanyModal(false)}>Cancel</button>
              <button className="ul-btn ul-btn-primary" onClick={handleAddCompany} disabled={companySaving}>
                {companySaving ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="ul-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="ul-modal ul-modal-sm lp-del-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ul-modal-icon ul-modal-icon-danger"><i className="bi bi-trash" /></div>
            <h6 className="ul-modal-title">Delete “{deleteTarget.project_name}”?</h6>
            <p className="ul-modal-sub">
              This action cannot be undone. Projects that have modules or timesheet entries cannot be deleted.
            </p>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <button className="ul-btn ul-btn-ghost" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="ul-btn ul-btn-danger" onClick={handleDelete}><i className="bi bi-trash" /> Delete</button>
            </div>
          </div>
        </div>
      )}

      {alertMsg && (
        <div className="ul-overlay" style={{ zIndex: 1100 }} onClick={() => setAlertMsg("")}>
          <div className="ul-modal ul-modal-sm lp-del-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ul-modal-icon ul-modal-icon-danger">
              <i className="bi bi-exclamation-triangle" />
            </div>
            <h6 className="ul-modal-title">Unable to delete project</h6>
            <p className="ul-modal-sub">{alertMsg}</p>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <button className="ul-btn ul-btn-primary" onClick={() => setAlertMsg("")}>OK</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
