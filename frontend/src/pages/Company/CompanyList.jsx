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

export default function CompanyList() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);
  const [companyFilter, setCompanyFilter] = useState(ALL);

  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null); // company being edited, or null for add
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [viewTarget, setViewTarget] = useState(null);
  const [viewProjects, setViewProjects] = useState([]);
  const [viewLoading, setViewLoading] = useState(false);

  let isAdmin = false;
  try {
    isAdmin = JSON.parse(atob(localStorage.getItem("token").split(".")[1])).role === "admin";
  } catch { /* not logged in */ }

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get("/companies");
      setCompanies(res.data || []);
    } catch (err) {
      toast.error(errMsg(err, "Failed to load companies"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filterOptions = useMemo(
    () => [{ value: ALL, label: "All Companies" }, ...companies.map((c) => ({ value: c.id, label: c.company_name }))],
    [companies]
  );

  const filtered = useMemo(() => {
    const t = searchText.trim().toLowerCase();
    return companies.filter((c) => {
      if (companyFilter !== ALL && c.id !== companyFilter) return false;
      return !t || (c.company_name || "").toLowerCase().includes(t);
    });
  }, [companies, searchText, companyFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openModal = (company = null) => {
    setEditing(company);
    setName(company ? company.company_name : "");
    setError("");
    setShowModal(true);
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    if (!trimmed) { setError("Company name is required"); return; }
    setSaving(true);
    setError("");
    try {
      if (editing) {
        await api.put(`/companies/${editing.id}`, { company_name: trimmed });
        toast.success("Company updated");
      } else {
        await api.post("/companies", { company_name: trimmed });
        toast.success("Company added");
      }
      setShowModal(false);
      load();
    } catch (err) {
      setError(errMsg(err, "Failed to save company"));
    } finally {
      setSaving(false);
    }
  };

  const openView = async (company) => {
    setViewTarget(company);
    setViewProjects([]);
    setViewLoading(true);
    try {
      const res = await api.get("/projects", { params: { company_id: company.id } });
      setViewProjects(res.data || []);
    } catch (err) {
      toast.error(errMsg(err, "Failed to load projects"));
    } finally {
      setViewLoading(false);
    }
  };

  const handleDelete = async () => {
    try {
      await api.delete(`/companies/${deleteTarget.id}`);
      toast.success("Company deleted");
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(errMsg(err, "Failed to delete company"));
      setDeleteTarget(null);
    }
  };

  return (
    <AppLayout>
      <style>{listPageStyles}</style>

      <div className="lp-page-header">
        <div>
          <h5 className="lp-page-title">Companies</h5>
          <nav className="lp-breadcrumb">
            <Link to="/admin">Dashboard</Link>
            <i className="bi bi-chevron-right" />
            <span>Setup</span>
            <i className="bi bi-chevron-right" />
            <span>Company</span>
          </nav>
        </div>
        {isAdmin && (
          <button className="lp-add-btn" onClick={() => openModal()}>
            <i className="bi bi-plus-lg" /> Add Company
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
                placeholder="Search companies…"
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
                onChange={(v) => { setCompanyFilter(v || ALL); setPage(1); }}
                options={filterOptions}
                placeholder="All Companies"
                isClearable={false}
              />
            </div>
          </div>
          <span className="lp-count">{filtered.length} of {companies.length} companies</span>
        </div>

        <div className="lp-table-wrap">
          <table className="lp-table">
            <thead>
              <tr>
                <th className="lp-th-sno">S.NO</th>
                <th>Company</th>
                <th>Projects</th>
                <th className="lp-th-act">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={4} className="lp-state"><i className="bi bi-arrow-repeat" />Loading companies…</td></tr>
              ) : paginated.length === 0 ? (
                <tr><td colSpan={4} className="lp-state">
                  <i className="bi bi-building" />
                  {companies.length ? "No companies match your search" : "No companies yet — click “Add Company” to create one"}
                </td></tr>
              ) : paginated.map((c, idx) => (
                <tr key={c.id} className="lp-tr">
                  <td className="lp-td-sno">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                  <td className="lp-name">{c.company_name}</td>
                  <td>
                    <span className={`lp-pill ${Number(c.project_count) ? "" : "lp-pill-muted"}`}>
                      {c.project_count} project{Number(c.project_count) === 1 ? "" : "s"}
                    </span>
                  </td>
                  <td>
                    <div className="lp-actions">
                      <button className="lp-action-btn lp-action-view" title="View" onClick={() => openView(c)}>
                        <i className="bi bi-eye" />
                      </button>
                      {isAdmin && (
                        <>
                          <button className="lp-action-btn lp-action-edit" title="Edit" onClick={() => openModal(c)}>
                            <i className="bi bi-pencil" />
                          </button>
                          <button className="lp-action-btn lp-action-delete" title="Delete" onClick={() => setDeleteTarget(c)}>
                            <i className="bi bi-trash" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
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
                  <i className={`bi ${editing ? "bi-pencil-square" : "bi-building-add"}`} />
                </div>
                <div>
                  <h6 className="ul-modal-title">{editing ? "Edit Company" : "Add Company"}</h6>
                  <p className="ul-modal-sub">{editing ? "Update the company name" : "Create a company to link projects to"}</p>
                </div>
              </div>
              <button className="ul-modal-close" title="Close" onClick={() => setShowModal(false)}><i className="bi bi-x-lg" /></button>
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-body">
              <div className="ul-field">
                <label className="ul-label">Company Name</label>
                <input
                  className="ul-input"
                  value={name}
                  autoFocus
                  placeholder="e.g. Voltech Group"
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSave()}
                />
              </div>
              {error && (
                <span className="ul-field-error"><i className="bi bi-exclamation-circle" /> {error}</span>
              )}
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <button className="ul-btn ul-btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
              <button className="ul-btn ul-btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? "Saving…" : editing ? "Update" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}


      {viewTarget && (
        <div className="ul-overlay" onClick={() => setViewTarget(null)}>
          <div className="ul-modal ul-modal-md" style={{ width: "min(520px, calc(100vw - 32px))" }} onClick={(e) => e.stopPropagation()}>
            <div className="ul-modal-header">
              <div className="ul-modal-header-left">
                <div className="ul-modal-icon ul-modal-icon-primary"><i className="bi bi-building" /></div>
                <div>
                  <h6 className="ul-modal-title">Company Details</h6>
                  <p className="ul-modal-sub">Company and its projects</p>
                </div>
              </div>
              <button className="ul-modal-close" title="Close" onClick={() => setViewTarget(null)}><i className="bi bi-x-lg" /></button>
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-body">
              <div className="lp-view-row">
                <div>
                  <div className="lp-view-label">Company Name</div>
                  <div className="lp-view-value">{viewTarget.company_name}</div>
                </div>
                <span className="lp-pill">{viewLoading ? "…" : viewProjects.length} project{viewProjects.length === 1 ? "" : "s"}</span>
              </div>
              <div className="lp-view-label" style={{ marginBottom: 6 }}>Project Name</div>
              {viewLoading ? (
                <div className="lp-view-empty">Loading projects…</div>
              ) : viewProjects.length === 0 ? (
                <div className="lp-view-empty">No projects linked to this company yet</div>
              ) : (
                <ul className="lp-view-list">
                  {viewProjects.map((p, i) => (
                    <li key={p.id}>
                      <span className="lp-view-no">{i + 1}</span>
                      <span className="lp-name">{p.project_name}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <span />
              <button className="ul-btn ul-btn-ghost" onClick={() => setViewTarget(null)}>Close</button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="ul-overlay" onClick={() => setDeleteTarget(null)}>
          <div className="ul-modal ul-modal-sm lp-del-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ul-modal-icon ul-modal-icon-danger"><i className="bi bi-trash" /></div>
            <h6 className="ul-modal-title">Delete “{deleteTarget.company_name}”?</h6>
            <p className="ul-modal-sub">This action cannot be undone.</p>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <button className="ul-btn ul-btn-ghost" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button className="ul-btn ul-btn-danger" onClick={handleDelete}><i className="bi bi-trash" /> Delete</button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
