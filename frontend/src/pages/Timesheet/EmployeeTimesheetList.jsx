import { useEffect, useState, useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import AppLayoutImport from "../../components/layout/AppLayout";
import api from "../../api";
import SharedDatePicker from "../../components/SharedDatePicker";
import SharedSelect from "../../components/SharedSelect";
import TimesheetDetailModal from "../../components/modals/TimesheetDetailModal";
import { buildModuleOptions } from "../../utils/freezedModules";
import { fmtDate as fmtDateShared, defaultSortOrderFor } from "../../utils";

const AppLayout = AppLayoutImport?.default || AppLayoutImport;

// ── Helper: normalize any date value to "YYYY-MM-DD" string ──
const toDateStr = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,"0")}-${String(dt.getDate()).padStart(2,"0")}`;
};

// ── AM/PM helpers ──
const to12h = (h24) => {
  if (!h24) return { h: 12, m: 0, ap: "AM" };
  const [hh, mm] = h24.split(":").map(Number);
  const ap = hh >= 12 ? "PM" : "AM";
  const h12 = hh === 0 ? 12 : hh > 12 ? hh - 12 : hh;
  return { h: h12, m: mm || 0, ap };
};

const to24h = (h12, m, ap) => {
  let hh = Number(h12);
  if (ap === "AM" && hh === 12) hh = 0;
  else if (ap === "PM" && hh !== 12) hh += 12;
  return `${String(hh).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}`;
};

const formatAMPM = (time24) => {
  if (!time24) return "";
  const { h, m, ap } = to12h(time24.substring(0, 5));
  return `${h}:${String(m).padStart(2, "0")} ${ap}`;
};

// ── Human-readable hours: 1.5 → "1h 30m", 0.5 → "30m", 2 → "2h" ──
const fmtHrs = (hrs) => {
  const n = Number(hrs) || 0;
  const totalMin = Math.round(n * 60);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
};

// ── "YYYY-MM-DD" → "22-10-2026" ──
const fmtDateLabel = (d) => (d ? fmtDateShared(d) : "—");

// ── Inline AM/PM Time Picker ──
function AmpmTimePicker({ value, onChange, minTime, disabled }) {
  const { h, m, ap } = to12h(value);
  const set = (hh, mm, aa) => onChange(to24h(hh, mm, aa));

  // Convert minTime to 12h format for comparison
  const min12 = minTime ? to12h(minTime) : null;

  // Filter hours: if same AM/PM as min, only show hours >= min hour
  const hours = [12,1,2,3,4,5,6,7,8,9,10,11].filter((n) => {
    if (!min12 || ap !== min12.ap) return true;
    return n >= min12.h;
  });

  // Filter minutes: if same hour as min, only show minutes > min minute
  const minutes = [0,5,10,15,20,25,30,35,40,45,50,55].filter((n) => {
    if (!min12 || ap !== min12.ap || h !== min12.h) return true;
    return n > min12.m;
  });

  const disStyle = disabled ? { opacity: 0.5, pointerEvents: "none" } : {};

  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center", ...disStyle }}>
      <select
        value={h}
        onChange={(e) => set(e.target.value, m, ap)}
        className="et-input"
        style={{ width: 64, padding: "7px 4px", textAlign: "center" }}
        disabled={disabled}
      >
        {hours.map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
      <span style={{ fontWeight: 700, color: "var(--t-muted)" }}>:</span>
      <select
        value={m}
        onChange={(e) => set(h, e.target.value, ap)}
        className="et-input"
        style={{ width: 64, padding: "7px 4px", textAlign: "center" }}
        disabled={disabled}
      >
        {minutes.map((n) => (
          <option key={n} value={n}>{String(n).padStart(2, "0")}</option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => set(h, m, ap === "AM" ? "PM" : "AM")}
        disabled={disabled}
        style={{
          width: 52, height: 36, borderRadius: "var(--radius)", border: "none",
          background: ap === "AM" ? "var(--primary-soft)" : "var(--orange-soft)",
          color: ap === "AM" ? "var(--primary)" : "var(--orange)",
          fontSize: 12, fontWeight: 700, cursor: disabled ? "not-allowed" : "pointer",
          fontFamily: "var(--font)", opacity: disabled ? 0.5 : 1,
        }}
      >
        {ap}
      </button>
    </div>
  );
}


// Formats any legacy or database "permission" value as "Break" on display
const fmtDisplayVal = (val) => {
  if (!val) return val;
  if (String(val).trim().toLowerCase() === "permission") return "Break";
  return val;
};

export default function EmployeeTimesheetList() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const prefillTaskId = searchParams.get("task");
  const prefillProjectId = searchParams.get("project");
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortField, setSortField] = useState("timesheet_date");
  const [sortOrder, setSortOrder] = useState("desc");
  const [page, setPage] = useState(1);
  const [detailTimesheetId, setDetailTimesheetId] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState(null);
  const PAGE_SIZE = 10;

  // Modal state
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ date: "", project: "", task: "", start_time: "", end_time: "" });
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [formError, setFormError] = useState("");
  const [toast, setToast] = useState(null); // { msg, type }
  // Approved leave dates → no timesheet entry allowed on those dates
  const [leaveDates, setLeaveDates] = useState({});

  // Auth
  const token = localStorage.getItem("token");
  let loggedUserId = null;
  if (token) {
    try { loggedUserId = JSON.parse(atob(token.split(".")[1])).id; } catch { /* ignore malformed token */ }
  }
  const authHeader = { Authorization: `Bearer ${token}` };

  // Approved leave dates for this user
  const loadLeaveDates = async () => {
    try {
      const res = await api.get("/timesheet/leave-dates", { headers: authHeader });
      const map = {};
      (Array.isArray(res.data) ? res.data : []).forEach((l) => { map[l.date] = l; });
      setLeaveDates(map);
    } catch (err) { console.error(err); }
  };

  // ================= FETCH =================
  useEffect(() => {
    loadData();
    loadProjects();
    loadLeaveDates();
    if (loggedUserId) setForm((prev) => ({ ...prev, created_by: loggedUserId }));
  }, []);

  // Auto-open modal if task query param is present
  useEffect(() => {
    if (prefillTaskId) {
      openModal(prefillTaskId);
    }
  }, [prefillTaskId]);

  const loadData = async () => {
    try {
      setLoading(true);
      const res = await api.get("/timesheet/employee", { headers: authHeader });
      setData(Array.isArray(res.data) ? res.data : []);
    } catch (err) { console.error(err); setData([]); }
    finally { setLoading(false); }
  };

  const loadProjects = async () => {
    try {
      const res = await api.get("/timesheet/employee/projects", { headers: authHeader });
      setProjects(Array.isArray(res.data) ? res.data : []);
    } catch (err) { console.error(err); }
  };

  const loadTasks = async (projectId) => {
    try {
      const res = await api.get(`/timesheet/employee/tasks/${projectId}`, { headers: authHeader });
      setTasks(Array.isArray(res.data) ? res.data : []);
    } catch (err) { console.error(err); setTasks([]); }
  };

  // Full-day approved leave → entry blocked
  const leaveErrorFor = (date) => {
    const lv = date ? leaveDates[date] : null;
    if (!lv || lv.half_day) return "";
    return `You are on approved leave on ${fmtDateLabel(date)}. Timesheet entry is not allowed.`;
  };

  // Max hours allowed on a date (half-day leave → 4 hrs)
  const dayLimitFor = (date) => {
    const lv = date ? leaveDates[date] : null;
    return lv && lv.half_day ? 4 : 8;
  };

  // ================= FORM =================
  const handleDateChange = (val) => {
    setForm((prev) => ({ ...prev, date: val }));
    setFormError(leaveErrorFor(val));
  };

  // Live overlap check when time changes
  const checkOverlapLive = (date, startTime, endTime) => {
    if (!date || !startTime || !endTime) { setFormError(leaveErrorFor(date)); return; }
    const newStart = startTime.substring(0, 5);
    const newEnd = endTime.substring(0, 5);
    const overlapEntry = data.find((t) => {
      if (toDateStr(t.timesheet_date) !== date) return false;
      if (!t.start_time || !t.end_time) return false;
      const existStart = t.start_time.substring(0, 5);
      const existEnd = t.end_time.substring(0, 5);
      return existStart < newEnd && existEnd > newStart;
    });
    if (overlapEntry) {
      const oStart = formatAMPM(overlapEntry.start_time);
      const oEnd = formatAMPM(overlapEntry.end_time);
      setFormError(`Time overlap! Entry already exists from ${oStart} to ${oEnd}. Choose a different time.`);
    } else {
      setFormError(leaveErrorFor(date));
    }
  };

  const openModal = (prefillTaskIdFromUrl) => {
    setEditingId(null);
    // ids arrive as strings from the URL - keep numbers numeric so selects match options
    const pid = prefillProjectId ? Number(prefillProjectId) : "";
    const tid = prefillTaskIdFromUrl && !isNaN(Number(prefillTaskIdFromUrl))
      ? Number(prefillTaskIdFromUrl)
      : (prefillTaskIdFromUrl || "");
    setForm({ date: "", entry_type: "project", project: pid, task: tid, start_time: "", end_time: "", work_description: "" });
    setTasks([]);
    if (pid) loadTasks(pid);
    setFormError("");
    setShowModal(true);
  };

  // Calculate hours from start/end time strings (HH:MM)
  const calcHoursFromTimes = (start, end) => {
    if (!start || !end) return 0;
    const [sh, sm] = start.split(":").map(Number);
    const [eh, em] = end.split(":").map(Number);
    const diffMin = (eh * 60 + em) - (sh * 60 + sm);
    return diffMin > 0 ? diffMin / 60 : 0;
  };

  const handleEditTimesheet = (row) => {
    const dStr = toDateStr(row.timesheet_date);
    const entryType = isRowMeeting(row) ? "meeting" : (isRowBreak(row) ? "break" : "project");
    const startTime = row.start_time ? row.start_time.substring(0, 5) : "";
    const endTime = row.end_time ? row.end_time.substring(0, 5) : "";
    const pid = row.project_id ? Number(row.project_id) : "";
    const tid = row.task_id || row.task || "";

    setEditingId(row.timesheet_id);
    setForm({
      date: dStr,
      entry_type: entryType,
      project: pid,
      task: tid,
      start_time: startTime,
      end_time: endTime,
      work_description: row.work_description || "",
    });
    if (pid) {
      loadTasks(pid);
    }
    setFormError("");
    setShowModal(true);
  };

  const handleSave = async () => {
    const isPermission = form.entry_type === "break" || form.entry_type === "permission";
    const isMeeting = form.entry_type === "meeting";
    const isInternal = isPermission || isMeeting;

    if (!form.date) {
      setFormError("Please select a date.");
      return;
    }
    const leaveMsg = leaveErrorFor(form.date);
    if (leaveMsg) {
      setFormError(leaveMsg);
      return;
    }
    const dayLimit = dayLimitFor(form.date);
    if (!isInternal && !form.project) {
      setFormError("Please select a project.");
      return;
    }
    if (!isInternal && !form.task) {
      setFormError("Please select a module.");
      return;
    }
    if (!form.start_time || !form.end_time) {
      setFormError("Please select start and end times.");
      return;
    }

    const hoursToAdd = calcHoursFromTimes(form.start_time, form.end_time);
    if (hoursToAdd <= 0) {
      setFormError("End time must be after start time.");
      return;
    }

    const totalHours = data
      .filter((t) => toDateStr(t.timesheet_date) === form.date)
      .reduce((sum, t) => sum + Number(t.man_hrs), 0);

    if (totalHours + hoursToAdd > dayLimit) {
      setFormError(`Only ${fmtHrs(dayLimit - totalHours)} remaining for this date.`);
      return;
    }

    // Check for overlapping time entries on same date
    if (form.start_time && form.end_time) {
      const newStart = form.start_time.substring(0, 5);
      const newEnd = form.end_time.substring(0, 5);
      const overlapEntry = data.find((t) => {
        if (toDateStr(t.timesheet_date) !== form.date) return false;
        if (!t.start_time || !t.end_time) return false;
        const existStart = t.start_time.substring(0, 5);
        const existEnd = t.end_time.substring(0, 5);
        return existStart < newEnd && existEnd > newStart;
      });
      if (overlapEntry) {
        const oStart = formatAMPM(overlapEntry.start_time);
        const oEnd = formatAMPM(overlapEntry.end_time);
        setFormError(`Time overlap! Entry already exists from ${oStart} to ${oEnd}. Choose a different time.`);
        return;
      }
    }

    try {
      const payload = {
        task: isMeeting ? "MEETING" : (isPermission ? "BREAK" : form.task),
        project: isInternal ? null : form.project,
        entry_type: form.entry_type,
        date: form.date,
        start_time: form.start_time,
        end_time: form.end_time,
        work_description: isPermission ? "Break" : (form.work_description || (isMeeting ? "Meeting" : "")),
        created_by: loggedUserId,
      };

      if (editingId) {
        await api.put(`/timesheet/${editingId}`, payload, { headers: authHeader });
        showToast("Timesheet updated successfully.", "success");
      } else {
        await api.post("/timesheet", payload, { headers: authHeader });
        showToast("Timesheet added successfully.", "success");
      }
      setShowModal(false);
      setEditingId(null);
      loadData();
    } catch (err) {
      setFormError(err.response?.data?.message || (editingId ? "Failed to update timesheet." : "Failed to add timesheet."));
    }
  };

  const showToast = (msg, type) => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/timesheet/delete/${id}`, { headers: authHeader });
      setData((prev) => prev.filter((t) => t.timesheet_id !== id));
      setDeleteConfirm(null);
      showToast("Timesheet deleted successfully.", "success");
    } catch (err) {
      console.error(err);
      showToast(err.response?.data?.message || "Failed to delete timesheet.", "error");
    }
  };

  // ================= TABLE =================
  const isRowMeeting = (row) => {
    if (!row) return false;
    const et = String(row.entry_type || "").toLowerCase();
    if (et === "meeting") return true;
    const tid = String(row.task_id || row.task || "").toUpperCase();
    if (tid === "MEETING") return true;
    const pn = String(row.project_name || "").toLowerCase();
    if (pn === "meeting") return true;
    const tn = String(row.task_name || "").toLowerCase();
    if (tn === "meeting") return true;
    const wd = String(row.work_description || "").toLowerCase();
    if (wd.includes("meeting")) return true;
    return false;
  };

  const isRowBreak = (row) => {
    if (!row || isRowMeeting(row)) return false;
    const et = String(row.entry_type || "").toLowerCase();
    if (et === "break" || et === "permission") return true;
    const tid = String(row.task_id || row.task || "").toUpperCase();
    if (tid === "BREAK" || tid === "PERMISSION") return true;
    const pn = String(row.project_name || "").toLowerCase();
    if (pn === "break" || pn === "permission") return true;
    const tn = String(row.task_name || "").toLowerCase();
    if (tn === "break" || tn === "permission") return true;
    const wd = String(row.work_description || "").trim().toLowerCase();
    if (wd === "break" || wd === "permission") return true;
    return false;
  };

  const getRowStatus = (row) => {
    if (isRowMeeting(row)) return "Completed";
    if (isRowBreak(row)) return "Break";
    return fmtDisplayVal(row.task_status || "Pending");
  };

  const getRowProject = (row) => {
    if (isRowMeeting(row)) return "Meeting";
    if (isRowBreak(row)) return "Break";
    return fmtDisplayVal(row.project_name || "");
  };

  const getRowModule = (row) => {
    if (isRowMeeting(row)) {
      if (row.task_name && !["break", "permission"].includes(String(row.task_name).toLowerCase())) {
        return row.task_name;
      }
      return row.work_description || "Meeting";
    }
    if (isRowBreak(row)) return "Break";
    return fmtDisplayVal(row.task_name || row.work_description || "");
  };

  const getRowWorkDesc = (row) => {
    if (isRowMeeting(row)) return row.work_description || "Meeting";
    if (isRowBreak(row)) return "Break";
    return fmtDisplayVal(row.work_description || "");
  };

  const statusConfig = {
    completed:     { color: "var(--success)", bg: "var(--success-soft)", border: "color-mix(in srgb, var(--success) 35%, transparent)", label: "Completed" },
    break:         { color: "var(--info)", bg: "var(--info-soft)", border: "color-mix(in srgb, var(--info) 35%, transparent)", label: "Break" },
    permission:    { color: "var(--info)", bg: "var(--info-soft)", border: "color-mix(in srgb, var(--info) 35%, transparent)", label: "Break" },
    meeting:       { color: "var(--success)", bg: "var(--success-soft)", border: "color-mix(in srgb, var(--success) 35%, transparent)", label: "Completed" },
    "in-progress": { color: "var(--warning)", bg: "var(--warning-soft)", border: "color-mix(in srgb, var(--warning) 35%, transparent)", label: "In Progress" },
    "in progress": { color: "var(--warning)", bg: "var(--warning-soft)", border: "color-mix(in srgb, var(--warning) 35%, transparent)", label: "In Progress" },
  };

  const statusOptions = useMemo(() => {
    const statuses = [...new Set(data.map((r) => getRowStatus(r)).filter(Boolean))].sort();
    return [{ value: "all", label: "All Statuses" }, ...statuses.map((s) => ({ value: s, label: s }))];
  }, [data]);

  const filtered = useMemo(() => {
    const t = searchText.toLowerCase().trim();
    return data.filter((row) => {
      const rowStatus = getRowStatus(row);
      if (statusFilter !== "all") {
        if (rowStatus.toLowerCase() !== statusFilter.toLowerCase()) {
          return false;
        }
      }
      if (!t) return true;
      const hay = [
        getRowModule(row),
        getRowProject(row),
        getRowWorkDesc(row),
        rowStatus,
      ].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(t) || (t === "break" && hay.includes("permission"));
    });
  }, [data, searchText, statusFilter]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let va = a[sortField], vb = b[sortField];
      if (sortField === "timesheet_date") { va = new Date(va); vb = new Date(vb); }
      else if (sortField === "project_name") { va = getRowProject(a).toLowerCase(); vb = getRowProject(b).toLowerCase(); }
      else if (sortField === "task_name") { va = getRowModule(a).toLowerCase(); vb = getRowModule(b).toLowerCase(); }
      else if (sortField === "task_status") { va = getRowStatus(a).toLowerCase(); vb = getRowStatus(b).toLowerCase(); }
      else { va = (va || "").toString().toLowerCase(); vb = (vb || "").toString().toLowerCase(); }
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

  const SortIcon = ({ field }) =>
    sortField === field
      ? <i className={`bi bi-chevron-${sortOrder === "asc" ? "up" : "down"} et-sort-icon`} />
      : null;

  // Compute hours from either time-based or legacy man_hrs entries
  const hoursForEntry = (t) => {
    if (t.start_time && t.end_time) {
      return calcHoursFromTimes(
        t.start_time.substring(0, 5),
        t.end_time.substring(0, 5)
      );
    }
    return Number(t.man_hrs) || 0;
  };

  // Hours already used on the selected date (live computation)
  const hoursUsedOnDate = form.date
    ? data
        .filter((t) => toDateStr(t.timesheet_date) === form.date)
        .reduce((s, t) => s + hoursForEntry(t), 0)
    : 0;
  const hoursRemaining = dayLimitFor(form.date) - hoursUsedOnDate;
  // Full-day approved leave on the selected date → whole form locked, no entry
  const leaveBlocked = !!leaveErrorFor(form.date);

  return (
    <AppLayout>
      <style>{styles}</style>

      {/* ── TOAST ── */}
      {toast && (
        <div className={`et-toast et-toast-${toast.type}`}>
          <i className={`bi ${toast.type === "success" ? "bi-check-circle" : "bi-exclamation-circle"}`} />
          {toast.msg}
          <button className="et-toast-close" onClick={() => setToast(null)}><i className="bi bi-x" /></button>
        </div>
      )}

      {/* ── PAGE HEADER ── */}
      <div className="et-page-header">
        <div>
          <h5 className="et-page-title">My Timesheets</h5>
          <nav className="et-breadcrumb">
            <Link to="/">Home</Link>
            <i className="bi bi-chevron-right" />
            <span>Employee</span>
            <i className="bi bi-chevron-right" />
            <span>Timesheets</span>
          </nav>
        </div>
        <button className="et-add-btn" onClick={() => openModal(prefillTaskId)}>
          <i className="bi bi-plus-lg" /> Add Timesheet
        </button>
      </div>

      {/* ── CARD ── */}
      <div className="et-card">
        {/* Toolbar */}
        <div className="et-toolbar">
          <div className="et-search-wrap">
            <i className="bi bi-search et-search-icon" />
            <input
              className="et-search"
              type="text"
              placeholder="Search by module, project, or status…"
              value={searchText}
              onChange={(e) => { setSearchText(e.target.value); setPage(1); }}
            />
            {searchText && (
              <button className="et-search-clear" title="Clear search" onClick={() => setSearchText("")}>
                <i className="bi bi-x" />
              </button>
            )}
          </div>
          <div className="et-status-filter">
            <SharedSelect
              value={statusFilter}
              onChange={(v) => { setStatusFilter(v || "all"); setPage(1); }}
              options={statusOptions}
              placeholder="All Statuses"
              isClearable={false}
            />
          </div>
          <span className="et-count">{filtered.length} of {data.length} records</span>
        </div>

        {/* Table */}
        <div className="et-table-wrap">
          <table className="et-table">
            <thead>
              <tr>
                <th className="et-th-sm">#</th>
                {[
                  { key: "timesheet_date", label: "Date" },
                  { key: "project_name",   label: "Project" },
                  { key: "task_name",      label: "Module" },
                  { key: "task_status",    label: "Status" },
                  { key: "work_description", label: "Work Description" },
                  { key: "man_hrs",        label: "Time" },
                  { key: "man_hrs",        label: "Hours" },
                ].map(({ key, label }, i) => (
                  <th key={`${label}-${i}`} className="et-th-sort" onClick={() => handleSort(key)}>
                    {label} <SortIcon field={key} />
                  </th>
                ))}
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} className="et-state-cell">
                  <div className="et-loading"><i className="bi bi-arrow-repeat et-spin" /> Loading timesheets…</div>
                </td></tr>
              ) : paginated.length === 0 ? (
                <tr><td colSpan={9} className="et-state-cell">
                  <div className="et-empty"><i className="bi bi-clock-history" /><span>
                    {data.length > 0
                      ? `No results${statusFilter !== "all" ? ` for status “${statusFilter}”` : ""}${searchText ? ` matching “${searchText}”` : ""}`
                      : "No timesheets found"}
                  </span></div>
                </td></tr>
              ) : paginated.map((row, idx) => {
                const rowStatus = getRowStatus(row);
                const sc = statusConfig[rowStatus.toLowerCase()];
                const rowHours = hoursForEntry(row);
                const startTime = row.start_time ? formatAMPM(row.start_time) : null;
                const endTime = row.end_time ? formatAMPM(row.end_time) : null;
                const rowProj = getRowProject(row);
                const rowMod = getRowModule(row);
                const rowDesc = getRowWorkDesc(row);
                return (
                  <tr key={row.timesheet_id || idx} className="et-tr" style={{ cursor: "pointer" }} onClick={() => setDetailTimesheetId(row.timesheet_id)}>
                    <td className="et-td-muted et-center">{(page - 1) * PAGE_SIZE + idx + 1}</td>
                    <td className="et-td-muted et-nowrap">
                      {row.timesheet_date
                        ? fmtDateShared(row.timesheet_date)
                        : "—"}
                    </td>
                    <td>
                      {rowProj
                        ? <span className="et-project-pill" style={isRowMeeting(row) ? { background: "rgba(14, 165, 233, 0.12)", color: "var(--info, #0284c7)" } : undefined}>{rowProj}</span>
                        : <span className="et-td-muted">—</span>}
                    </td>
                    <td className="et-task-cell" title={rowMod}>
                      {rowMod || "—"}
                    </td>
                    <td>
                      <span
                        className="et-status-pill"
                        style={sc
                          ? { background: sc.bg, color: sc.color, borderColor: sc.border }
                          : isRowMeeting(row)
                            ? { background: "rgba(34, 197, 94, 0.12)", color: "#16a34a", borderColor: "rgba(34, 197, 94, 0.25)" }
                            : { background: "var(--bg-muted)", color: "var(--t-muted)", borderColor: "var(--border)" }}
                      >
                        {sc ? sc.label : rowStatus}
                      </span>
                    </td>
                    <td className="et-td-muted" title={rowDesc} style={{ maxWidth: "180px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "12px" }}>
                      {rowDesc || "—"}
                    </td>
                    <td className="et-td-muted et-nowrap" style={{ fontSize: "12px" }}>
                      {startTime && endTime ? `${startTime} – ${endTime}` : "—"}
                    </td>
                    <td>
                      <span className="et-hrs-pill">
                        <i className="bi bi-stopwatch" />{fmtHrs(rowHours)}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                        <button
                          className="et-action-btn et-action-edit"
                          onClick={(e) => { e.stopPropagation(); handleEditTimesheet(row); }}
                          title="Edit"
                        >
                          <i className="bi bi-pencil" />
                        </button>
                        <button
                          className="et-action-btn et-action-delete"
                          onClick={(e) => { e.stopPropagation(); setDeleteConfirm(row); }}
                          title="Delete"
                        >
                          <i className="bi bi-trash" />
                        </button>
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
          <div className="et-pagination">
            <span className="et-page-info">
              Page {page} of {totalPages} · {filtered.length} results
            </span>
            <div className="et-page-btns">
              <button className="et-page-btn" title="First page" disabled={page === 1} onClick={() => setPage(1)}><i className="bi bi-chevron-double-left" /></button>
              <button className="et-page-btn" title="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}><i className="bi bi-chevron-left" /></button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const p = Math.max(1, Math.min(totalPages - 4, page - 2)) + i;
                return (
                  <button key={p} className={`et-page-btn ${p === page ? "active" : ""}`} onClick={() => setPage(p)}>{p}</button>
                );
              })}
              <button className="et-page-btn" title="Next page" disabled={page === totalPages} onClick={() => setPage(page + 1)}><i className="bi bi-chevron-right" /></button>
              <button className="et-page-btn" title="Last page" disabled={page === totalPages} onClick={() => setPage(totalPages)}><i className="bi bi-chevron-double-right" /></button>
            </div>
          </div>
        )}
      </div>

      {/* ── ADD TIMESHEET MODAL ── */}
      {showModal && (
        <div className="ul-overlay" onClick={() => setShowModal(false)}>
          <div className="ul-modal ul-modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="ul-modal-header">
              <div className="ul-modal-header-left">
                <div className="ul-modal-icon ul-modal-icon-success"><i className="bi bi-plus-circle" /></div>
                <div>
                  <h6 className="ul-modal-title">{editingId ? "Edit Timesheet" : "Add Timesheet"}</h6>
                  <p className="ul-modal-sub">{editingId ? "Modify your logged hours" : "Log your work hours"}</p>
                </div>
              </div>
              <button className="ul-modal-close" title="Close" onClick={() => setShowModal(false)}><i className="bi bi-x-lg" /></button>
            </div>

            <div className="ul-modal-divider" />

              <div className={`ul-modal-body ${leaveBlocked ? "et-body-locked" : ""}`}>
                {/* Leave day → entry not allowed */}
                {leaveBlocked && (
                  <div className="et-leave-block">
                    <i className="bi bi-calendar-x-fill" />
                    <div>
                      <strong>This day is Leave — timesheet entry is not allowed</strong>
                      <p>{leaveErrorFor(form.date)}</p>
                    </div>
                  </div>
                )}

                {/* 8-hour meter */}
                {form.date && !leaveBlocked && (
                  <div className="et-hrs-meter">
                    <div className="et-hrs-meter-top">
                      <span className="et-hrs-meter-label">
                        Hours used on {fmtDateShared(form.date)}
                      </span>
                      <span className="et-hrs-meter-val" style={{ color: hoursRemaining <= 0 ? "var(--danger)" : hoursRemaining <= 2 ? "var(--warning)" : "var(--success)" }}>
                        {fmtHrs(hoursUsedOnDate)} / {dayLimitFor(form.date)} hrs
                      </span>
                    </div>
                    <div className="et-hrs-bar-bg">
                      <div
                        className="et-hrs-bar-fill"
                        style={{
                          width: `${Math.min(100, (hoursUsedOnDate / dayLimitFor(form.date)) * 100)}%`,
                          background: hoursRemaining <= 0 ? "var(--danger)" : hoursRemaining <= 2 ? "var(--warning)" : "var(--success)",
                        }}
                      />
                    </div>
                {hoursRemaining <= 0
                  ? <p className="et-hrs-warning">No hours remaining for this date.</p>
                  : <p className="et-hrs-hint">{fmtHrs(hoursRemaining)} remaining</p>}
                  </div>
                )}

                {/* Error */}
                {formError && !leaveBlocked && (
                  <div className="et-form-error">
                    <i className="bi bi-exclamation-circle" /> {formError}
                  </div>
                )}

                <div className="et-form-grid">
                  <div className="et-field">
                    <label className="et-label">Date <span className="et-required">*</span></label>
                    <SharedDatePicker
                      value={form.date}
                      onChange={handleDateChange}
                      max={new Date().toISOString().split("T")[0]}
                      className="et-input"
                    />
                    {form.date && !leaveBlocked && leaveDates[form.date] && (
                      <p className="et-field-hint" style={{ color: leaveDates[form.date].half_day ? "var(--warning)" : "var(--danger)", fontWeight: 600 }}>
                        <i className="bi bi-exclamation-triangle" />{" "}
                        {leaveDates[form.date].half_day
                          ? "Half-day leave: max 4 hrs allowed."
                          : "Approved leave: no timesheet entry allowed."}
                      </p>
                    )}
                  </div>

                  <div className="et-field">
                    <label className="et-label">Type <span className="et-required">*</span></label>
                    <select
                      className="et-input"
                      value={form.entry_type}
                      onChange={(e) => {
                        const val = e.target.value;
                        let autoStart = "";
                        let autoEnd = "";
                        if (val === "break" || val === "permission") {
                          const now = new Date();
                          const roundMin = Math.ceil(now.getMinutes() / 5) * 5;
                          let sh = now.getHours(), sm = roundMin;
                          if (sm >= 60) { sh += 1; sm = 0; }
                          autoStart = `${String(sh).padStart(2, "0")}:${String(sm).padStart(2, "0")}`;
                          const endMin = sh * 60 + sm + 15;
                          const eh = Math.floor(endMin / 60);
                          const em = endMin % 60;
                          autoEnd = `${String(eh).padStart(2, "0")}:${String(em).padStart(2, "0")}`;
                        }
                        setForm((prev) => ({
                          ...prev,
                          entry_type: val,
                          project: "",
                          task: "",
                          work_description: "",
                          start_time: autoStart,
                          end_time: autoEnd,
                        }));
                        setTasks([]);
                        setFormError("");
                      }}
                    >
                      <option value="project">Project</option>
                      <option value="break">Break</option>
                      <option value="meeting">Meeting</option>
                    </select>
                  </div>

                  {form.entry_type === "project" && (
                    <div className="et-field">
                      <label className="et-label">Project</label>
                      <SharedSelect
                        value={form.project}
                        onChange={(val) => {
                          setForm((prev) => ({ ...prev, project: val, task: "" }));
                          if (val) loadTasks(val);
                          else setTasks([]);
                        }}
                        options={projects.map((p) => ({ value: p.id, label: p.company_name ? `${p.project_name} — ${p.company_name}` : p.project_name }))}
                        placeholder="— Select Project —"
                      />
                    </div>
                  )}

                  {form.entry_type === "project" && (
                    <div className="et-field">
                      <label className="et-label">Module <span className="et-required">*</span></label>
                      <SharedSelect
                        value={form.task}
                        onChange={(val) => setForm({ ...form, task: val })}
                        options={buildModuleOptions(tasks)}
                        placeholder="— Select Module —"
                        isDisabled={!form.project}
                      />
                      {!form.project && <p className="et-field-hint">Select a project first to load modules.</p>}
                    </div>
                  )}

                  <div className="et-field">
                    <label className="et-label">Start Time <span className="et-required">*</span></label>
                    <AmpmTimePicker
                      value={form.start_time}
                      onChange={(val) => {
                        const newForm = { ...form, start_time: val };
                        if ((form.entry_type === "break" || form.entry_type === "permission") && val) {
                          const [h, m] = val.split(":").map(Number);
                          let endMin = h * 60 + m + 15;
                          if (endMin >= 24 * 60) endMin = 24 * 60 - 1;
                          const eh = Math.floor(endMin / 60);
                          const em = endMin % 60;
                          newForm.end_time = `${String(eh).padStart(2, "0")}:${String(em).padStart(2, "0")}`;
                        }
                        setForm(newForm);
                        checkOverlapLive(form.date, val, newForm.end_time);
                      }}
                    />
                  </div>

                  <div className="et-field">
                    <label className="et-label">End Time <span className="et-required">*</span></label>
                    <AmpmTimePicker
                      value={form.end_time}
                      onChange={(val) => {
                        setForm((prev) => ({ ...prev, end_time: val }));
                        checkOverlapLive(form.date, form.start_time, val);
                      }}
                      minTime={form.start_time}
                      disabled={form.entry_type === "break" || form.entry_type === "permission"}
                    />
                    {(form.entry_type === "break" || form.entry_type === "permission") && form.start_time && (
                      <span style={{ fontSize: "11px", color: "var(--primary)", fontWeight: 600 }}>
                        Auto: Start + 15 min
                      </span>
                    )}
                  </div>
                </div>

                {!leaveBlocked && (form.entry_type === "project" || form.entry_type === "meeting") && (
                  <div className="et-field">
                    <label className="et-label">
                      {form.entry_type === "meeting" ? "Meeting Notes / Description" : "Work Description"}
                    </label>
                    <textarea
                      className="et-textarea"
                      rows={3}
                      placeholder={
                        form.entry_type === "meeting"
                          ? "Describe the meeting agenda, attendees, or key takeaways…"
                          : "Describe what you worked on..."
                      }
                      value={form.work_description}
                      onChange={(e) => setForm((prev) => ({ ...prev, work_description: e.target.value }))}
                    />
                  </div>
                )}
                {!leaveBlocked && form.entry_type === "meeting" && (
                  <div className="et-field-hint" style={{ color: "var(--info)", fontWeight: 600, fontSize: "12px", marginTop: "-6px" }}>
                    <i className="bi bi-info-circle me-1" /> Meeting mode: Project and Module are not required.
                  </div>
                )}

                {!leaveBlocked && (form.entry_type === "break" || form.entry_type === "permission") && (
                  <div className="et-field-hint" style={{ color: "var(--primary)", fontWeight: 600, fontSize: "12px" }}>
                    <i className="bi bi-info-circle" /> Break mode: 15 minutes auto-assigned
                  </div>
                )}

                {/* Live hours preview */}
                {!leaveBlocked && form.start_time && form.end_time && (
                  <div style={{ fontSize: "12px", color: calcHoursFromTimes(form.start_time, form.end_time) > 0 ? "var(--success)" : "var(--danger)", fontWeight: 600 }}>
                    <i className="bi bi-clock" /> {fmtHrs(calcHoursFromTimes(form.start_time, form.end_time))} will be logged
                  </div>
                )}
              </div>

              <div className="ul-modal-footer">
                <button className="ul-btn ul-btn-ghost" onClick={() => setShowModal(false)}>Cancel</button>
                <button className="ul-btn ul-btn-primary" onClick={handleSave} disabled={leaveBlocked}>
                  <i className="bi bi-send" /> {editingId ? "Update Timesheet" : "Save Timesheet"}
                </button>
              </div>
            </div>
          </div>
      )}

      {/* Timesheet Detail Modal */}
      {detailTimesheetId && (
        <TimesheetDetailModal
          timesheetId={detailTimesheetId}
          onClose={() => setDetailTimesheetId(null)}
          onNavigate={(type, id) => {
            setDetailTimesheetId(null);
            if (type === "project") navigate(`/admin/projects/${id}`);
            else if (type === "module") navigate(`/admin/modules/${id}`);
            else if (type === "user") navigate(`/admin/users/${id}`);
          }}
        />
      )}
      {/* ── DELETE CONFIRM MODAL ── */}
      {deleteConfirm && (
        <div className="ul-overlay" onClick={() => setDeleteConfirm(null)}>
          <div className="ul-modal ul-modal-sm ts-delete-modal" onClick={(e) => e.stopPropagation()}>
            <div className="ts-delete-body">
              <div className="ul-modal-icon ul-modal-icon-danger">
                <i className="bi bi-trash" />
              </div>
              <h6 className="ul-modal-title">Delete Timesheet</h6>
              <p className="ul-modal-sub">Are you sure you want to delete this timesheet?</p>
              <p className="ul-modal-sub" style={{ marginTop: 6 }}>
                <strong>{getRowModule(deleteConfirm) || getRowWorkDesc(deleteConfirm) || "Timesheet Entry"}</strong>
                {getRowProject(deleteConfirm) && getRowProject(deleteConfirm) !== (getRowModule(deleteConfirm) || getRowWorkDesc(deleteConfirm)) && (
                  <> — {getRowProject(deleteConfirm)}</>
                )}
              </p>
            </div>
            <div className="ul-modal-divider" />
            <div className="ul-modal-footer">
              <button className="ul-btn ul-btn-ghost" onClick={() => setDeleteConfirm(null)}>Cancel</button>
              <button className="ul-btn ul-btn-danger" onClick={() => handleDelete(deleteConfirm.timesheet_id)}>
                <i className="bi bi-trash" /> Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}

// ================= STYLES =================
const styles = `
  /* Toast */
  .et-toast {
    position: fixed; top: 20px; right: 20px; z-index: 1100;
    display: flex; align-items: center; gap: 10px;
    padding: 12px 16px; border-radius: var(--radius-lg);
    font-size: 13px; font-weight: 600; font-family: var(--font);
    box-shadow: 0 8px 24px rgba(0,0,0,0.12); animation: et-fade-in 0.2s ease;
  }
  .et-toast-success { background: var(--success-soft); color: var(--success); }
  .et-toast-error   { background: var(--danger-soft); color: var(--danger); }
  .et-toast-close { margin-left: 6px; background: none; border: none; cursor: pointer; color: inherit; font-size: 15px; display: flex; align-items: center; }

  /* Page header */
  .et-page-header {
    display: flex; align-items: flex-start; justify-content: space-between;
    margin-bottom: 20px; flex-wrap: wrap; gap: 12px;
  }
  .et-page-title { font-size: 24px; font-weight: 800; letter-spacing: -0.02em; color: var(--t-base); margin: 0; }
  .et-breadcrumb { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--t-muted); margin-top: 6px; }
  .et-breadcrumb a { color: var(--primary); text-decoration: none; font-weight: 500; }
  .et-breadcrumb a:hover { text-decoration: underline; }
  .et-breadcrumb i { font-size: 10px; opacity: 0.5; }
  .et-add-btn {
    display: flex; align-items: center; gap: 7px;
    padding: 9px 18px; background: var(--primary); color: var(--on-primary);
    border: none; border-radius: var(--radius); font-size: 13px; font-weight: 600;
    cursor: pointer; transition: background 0.15s, transform 0.15s;
    font-family: var(--font);
  }
  .et-add-btn:hover { background: var(--primary-dark); transform: translateY(-1px); }

  /* Card */
  .et-card { background: var(--bg-card); border-radius: var(--radius-lg); box-shadow: var(--shadow-card), 0 24px 60px -30px rgba(15, 23, 42, 0.20); overflow: hidden; }

  /* Toolbar */
  .et-toolbar { display: flex; align-items: center; justify-content: space-between; padding: 14px 20px; border-bottom: 1px solid var(--border-soft); gap: 12px; }
  .et-search-wrap { position: relative; display: flex; align-items: center; flex: 1; max-width: 360px; }
  .et-search-icon { position: absolute; left: 11px; color: var(--t-muted); font-size: 13px; pointer-events: none; }
  .et-search {
    width: 100%; padding: 8px 32px 8px 34px;
    border: none; border-radius: var(--radius);
    font-size: 13px; color: var(--t-base); background: var(--bg-muted);
    font-family: var(--font); outline: none;
    transition: box-shadow 0.15s;
  }
  .et-search:focus { box-shadow: 0 0 0 3px var(--primary-ring); }
  .et-search-clear { position: absolute; right: 8px; background: none; border: none; color: var(--t-muted); cursor: pointer; font-size: 14px; padding: 2px; display: flex; align-items: center; }
  .et-search-clear:hover { color: var(--t-base); }
  .et-count { font-size: 12px; font-weight: 600; color: var(--t-muted); background: var(--bg-card); box-shadow: var(--shadow-sm); border-radius: 20px; padding: 3px 10px; white-space: nowrap; }
  .et-status-filter { min-width: 165px; flex: 0 0 auto; }

  /* Table */
  .et-table-wrap { overflow-x: auto; }
  .et-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .et-table thead tr { border-bottom: 1px solid var(--border-soft); }
  .et-table th { padding: 10px 14px; font-size: 10.5px; font-weight: 700; color: var(--t-muted); text-transform: uppercase; letter-spacing: 0.06em; text-align: left; white-space: nowrap; background: var(--bg-card); }
  .et-th-sm { width: 48px; text-align: center; }
  .et-th-sort { cursor: pointer; user-select: none; }
  .et-th-sort:hover { color: var(--primary); }
  .et-sort-icon { margin-left: 4px; font-size: 9px; }
  .et-table td { padding: 11px 14px; border-bottom: 1px solid var(--border-soft); vertical-align: middle; }
  .et-tr { transition: background 0.1s; }
  .et-tr:hover td { background: var(--bg-hover); }
  .et-tr:last-child td { border-bottom: none; }
  .et-td-muted { color: var(--t-muted); font-size: 12.5px; }
  .et-center { text-align: center; }
  .et-nowrap { white-space: nowrap; }
  .et-task-cell { max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--t-base); font-weight: 500; }

  /* Chips */
  .et-project-pill { display: inline-block; font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 20px; background: var(--primary-soft); color: var(--primary); white-space: nowrap; }
  .et-status-pill { display: inline-block; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 20px; white-space: nowrap; }
  .et-hrs-pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 700; padding: 3px 9px; background: var(--orange-soft); color: var(--orange); border-radius: 20px; white-space: nowrap; }

  /* Actions */
  .et-action-btn { width: 30px; height: 30px; border-radius: var(--radius); border: none; display: flex; align-items: center; justify-content: center; font-size: 12px; cursor: pointer; transition: all 0.15s; }
  .et-action-edit { background: var(--primary-soft); color: var(--primary); }
  .et-action-edit:hover { background: var(--primary); color: #fff; }
  .et-action-delete { background: var(--danger-soft); color: var(--danger); }
  .et-action-delete:hover { background: var(--danger); color: #fff; }
  .et-hrs-pill i { font-size: 11px; }

  /* States */
  .et-state-cell { padding: 0 !important; border: none !important; }
  .et-loading, .et-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 56px 20px; color: var(--t-muted); font-size: 13px; }
  .et-empty i { font-size: 28px; opacity: 0.35; }
  .et-spin { animation: et-spin 0.7s linear infinite; display: inline-block; }
  @keyframes et-spin { to { transform: rotate(360deg); } }

  /* Pagination */
  .et-pagination { display: flex; align-items: center; justify-content: space-between; padding: 12px 20px; border-top: 1px solid var(--border-soft); flex-wrap: wrap; gap: 10px; }
  .et-page-info { font-size: 12px; color: var(--t-muted); }
  .et-page-btns { display: flex; gap: 4px; }
  .et-page-btn { width: 30px; height: 30px; border-radius: var(--radius); border: none; background: var(--bg-muted); color: var(--t-muted); font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.15s; display: flex; align-items: center; justify-content: center; font-family: var(--font); }
  .et-page-btn:hover:not(:disabled) { color: var(--primary); }
  .et-page-btn.active { background: var(--primary); color: var(--on-primary); }
  .et-page-btn:disabled { opacity: 0.35; cursor: not-allowed; }

  /* Form fields */
  .et-field { display: flex; flex-direction: column; gap: 6px; }
  .et-form-grid { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px 20px; }
  @media (max-width: 560px) { .et-form-grid { grid-template-columns: 1fr; } }
  .et-label { font-size: 11px; font-weight: 700; color: var(--t-muted); text-transform: uppercase; letter-spacing: 0.05em; }
  .et-required { color: var(--danger); }
  .et-input, .et-select {
    width: 100%; padding: 9px 12px;
    border: none; border-radius: var(--radius);
    background: var(--bg-muted); font-size: 13px; color: var(--t-base);
    font-family: var(--font); outline: none;
    transition: box-shadow 0.15s;
  }
  .et-input:focus, .et-select:focus { box-shadow: 0 0 0 3px var(--primary-ring); }
  .et-input:disabled, .et-select:disabled { background: var(--bg); color: var(--t-muted); cursor: not-allowed; opacity: 0.6; }
  .et-textarea {
    width: 100%; padding: 9px 12px;
    border: none; border-radius: var(--radius);
    background: var(--bg-muted); font-size: 13px; color: var(--t-base);
    font-family: var(--font); outline: none;
    transition: box-shadow 0.15s; resize: none; line-height: 1.5;
  }
  .et-textarea:focus { box-shadow: 0 0 0 3px var(--primary-ring); }
  .et-select {
    appearance: none;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236B7280' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat; background-position: right 12px center; padding-right: 32px;
  }
  .et-select-wrap { position: relative; display: flex; align-items: center; }
  .et-select-icon { position: absolute; left: 11px; color: var(--t-muted); font-size: 13px; pointer-events: none; z-index: 1; }
  .et-select-wrap .et-select { padding-left: 32px; }
  .et-field-hint { font-size: 11.5px; color: var(--t-muted); margin: 0; }
  /* Leave day block banner */
  .et-leave-block { display: flex; gap: 12px; align-items: flex-start; padding: 14px; background: var(--danger-soft); border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent); border-radius: var(--radius); }
  .et-leave-block i { font-size: 22px; line-height: 1; color: var(--danger); margin-top: 2px; }
  .et-leave-block strong { display: block; font-size: 13px; color: var(--danger); }
  .et-leave-block p { margin: 4px 0 0; font-size: 12.5px; color: var(--danger); font-weight: 600; }
  .et-body-locked .et-form-grid .et-field:not(:first-child) { opacity: 0.45; pointer-events: none; }
  .ul-btn:disabled { opacity: 0.55; cursor: not-allowed; }
  .et-form-error { display: flex; align-items: center; gap: 8px; padding: 10px 14px; background: var(--danger-soft); color: var(--danger); border-radius: var(--radius); font-size: 12.5px; font-weight: 600; }

  /* Hours picker */
  .et-hrs-options { display: flex; gap: 6px; flex-wrap: wrap; }
  .et-hrs-btn {
    width: 44px; height: 36px; border-radius: var(--radius);
    border: none; background: var(--bg-muted);
    color: var(--t-muted); font-size: 12.5px; font-weight: 600;
    cursor: pointer; transition: all 0.15s;
    font-family: var(--font);
  }
  .et-hrs-btn:hover:not(.disabled) { color: var(--primary); background: var(--primary-soft); }
  .et-hrs-btn.active { background: var(--primary); color: var(--on-primary); }
  .et-hrs-btn.disabled { opacity: 0.35; cursor: not-allowed; }

  /* Hours meter */
  .et-hrs-meter { background: var(--bg-muted); border-radius: var(--radius); padding: 12px 14px; display: flex; flex-direction: column; gap: 7px; }
  .et-hrs-meter-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .et-hrs-meter-label { font-size: 11.5px; color: var(--t-muted); font-weight: 500; }
  .et-hrs-meter-val { font-size: 12px; font-weight: 700; white-space: nowrap; }
  .et-hrs-bar-bg { width: 100%; height: 6px; background: var(--border); border-radius: 6px; overflow: hidden; }
  .et-hrs-bar-fill { height: 100%; border-radius: 6px; transition: width 0.3s ease, background 0.3s ease; }
  .et-hrs-hint { font-size: 11px; color: var(--t-muted); margin: 0; }
  .et-hrs-warning { font-size: 11px; color: var(--danger); font-weight: 600; margin: 0; }

  /* Delete confirm */
  .et-delete-warn { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 8px 0; text-align: center; }
  .et-delete-icon { width: 52px; height: 52px; border-radius: 50%; background: var(--danger-soft); color: var(--danger); font-size: 22px; display: flex; align-items: center; justify-content: center; }
  .et-delete-msg { font-size: 14px; font-weight: 600; color: var(--t-base); margin: 0; }
  .et-delete-detail { font-size: 12.5px; color: var(--t-muted); margin: 0; max-width: 280px; }

  
  /* Delete Confirmation Modal */
  .ts-delete-modal {
    width: min(500px, calc(100vw - 32px)) !important;
    min-height: 240px !important;
    padding: 0 !important;
  }
  .ts-delete-body {
    padding: 32px 28px 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }
  .ts-delete-body .ul-modal-icon {
    width: 52px;
    height: 52px;
    border-radius: 50%;
    margin: 0 auto 16px;
    font-size: 22px;
  }
  .ts-delete-body .ul-modal-title {
    font-size: 16px;
    font-weight: 700;
    margin-bottom: 6px;
    color: var(--t-base);
  }
  .ts-delete-body .ul-modal-sub {
    font-size: 13px;
    color: var(--t-muted);
    margin: 0;
  }
  .ts-delete-modal .ul-modal-footer {
    padding: 16px 28px;
    display: flex;
    justify-content: flex-end;
    gap: 10px;
  }

  .ul-modal { border: none; border-radius: var(--radius-lg); box-shadow: var(--shadow-card), 0 24px 60px -30px rgba(15, 23, 42, 0.20); }

  @keyframes et-fade-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
`;
