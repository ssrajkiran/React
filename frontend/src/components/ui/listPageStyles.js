// Shared look for simple list pages (Companies, All Projects) - mirrors the Module List styling.
const listPageStyles = `
  .lp-page-header { display:flex; align-items:flex-start; justify-content:space-between; margin-bottom:20px; flex-wrap:wrap; gap:12px; }
  .lp-page-title { font-size:24px; font-weight:800; color:var(--t-base); margin:0; letter-spacing:-0.02em; }
  .lp-breadcrumb { display:flex; align-items:center; gap:6px; font-size:12px; color:var(--t-muted); flex-wrap:wrap; }
  .lp-breadcrumb a { color:var(--primary); text-decoration:none; font-weight:500; }
  .lp-breadcrumb a:hover { text-decoration:underline; }
  .lp-breadcrumb i { font-size:10px; opacity:.5; }
  .lp-add-btn { display:flex; align-items:center; gap:7px; padding:9px 18px; background:var(--primary); color:var(--on-primary);
    border:none; border-radius:var(--radius); font-size:13px; font-weight:600; cursor:pointer; font-family:var(--font);
    transition:background .15s, transform .15s; }
  .lp-add-btn:hover { background:var(--primary-dark); transform:translateY(-1px); }

  .lp-card { background:var(--bg-card); border-radius:var(--radius-lg);
    box-shadow:var(--shadow-card), 0 24px 60px -30px rgba(15,23,42,.20); overflow:hidden; }
  .lp-toolbar { display:flex; align-items:center; justify-content:space-between; padding:14px 20px;
    border-bottom:1px solid var(--border-soft); gap:12px; flex-wrap:wrap; }
  .lp-toolbar-left { display:flex; align-items:center; gap:12px; flex:1; flex-wrap:wrap; min-width:0; }
  .lp-search-wrap { position:relative; display:flex; align-items:center; flex:1; max-width:340px; min-width:180px; }
  .lp-search-icon { position:absolute; left:11px; color:var(--t-muted); font-size:13px; pointer-events:none; }
  .lp-search { width:100%; padding:8px 32px 8px 34px; border:none; border-radius:var(--radius); font-size:13px;
    color:var(--t-base); background:var(--bg-muted); font-family:var(--font); outline:none; transition:box-shadow .15s; }
  .lp-search:focus { box-shadow:0 0 0 3px var(--primary-ring); }
  .lp-search-clear { position:absolute; right:8px; background:none; border:none; color:var(--t-muted); cursor:pointer;
    font-size:14px; padding:2px; display:flex; align-items:center; justify-content:center; }
  .lp-filter { min-width:200px; flex:0 0 auto; }
  .lp-count { font-size:12px; font-weight:600; color:var(--t-muted); background:var(--bg-card); box-shadow:var(--shadow-sm);
    border-radius:20px; padding:3px 10px; white-space:nowrap; }

  .lp-table-wrap { overflow-x:auto; }
  .lp-table { width:100%; border-collapse:collapse; font-size:13px; }
  .lp-table thead tr { border-bottom:1px solid var(--border-soft); }
  .lp-table th { padding:10px 14px; font-size:10.5px; font-weight:700; color:var(--t-muted); text-transform:uppercase;
    letter-spacing:.06em; text-align:left; white-space:nowrap; background:var(--bg-card); }
  .lp-th-sno { width:70px; text-align:center !important; }
  .lp-th-act { width:110px; }
  .lp-table td { padding:11px 14px; border-bottom:1px solid var(--border-soft); vertical-align:middle; color:var(--t-base); }
  .lp-tr { transition:background .1s; }
  .lp-tr:hover td { background:var(--bg-hover); }
  .lp-tr:last-child td { border-bottom:none; }
  .lp-td-sno { text-align:center; color:var(--t-muted); font-size:12.5px; }
  .lp-name { font-weight:600; }
  .lp-pill { display:inline-block; font-size:11.5px; font-weight:700; padding:3px 10px; border-radius:20px;
    background:var(--primary-soft); color:var(--primary); }
  .lp-pill-muted { background:var(--bg-muted); color:var(--t-muted); }
  .lp-actions { display:flex; gap:6px; }
  .lp-action-btn { width:30px; height:30px; border:none; border-radius:8px; display:flex; align-items:center; justify-content:center;
    cursor:pointer; font-size:13px; transition:background .15s, color .15s; }
  .lp-action-edit { background:var(--primary-soft); color:var(--primary); }
  .lp-action-edit:hover { background:var(--primary); color:var(--on-primary); }
  .lp-action-delete { background:var(--danger-soft); color:var(--danger); }
  .lp-action-delete:hover { background:var(--danger); color:#fff; }
  .lp-state { padding:36px 16px !important; text-align:center; color:var(--t-muted); border:none !important; }
  .lp-state i { font-size:28px; opacity:.35; display:block; margin-bottom:8px; }
  .lp-hint { font-size:11.5px; color:var(--t-muted); display:flex; align-items:center; gap:5px; margin-top:4px; }
  .lp-hint a { color:var(--primary); font-weight:600; }
  .lp-action-view { background:var(--bg-muted); color:var(--t-muted); }
  .lp-action-view:hover { background:var(--primary); color:var(--on-primary); }

  /* Delete confirm - centered */
  .lp-del-modal { padding:28px; text-align:center; align-items:center; min-height:0 !important; }
  .lp-del-modal .ul-modal-icon { width:56px; height:56px; border-radius:50%; font-size:22px; margin:0 auto 14px; }
  .lp-del-modal .ul-modal-title { margin:0 0 6px; }
  .lp-del-modal .ul-modal-sub { margin:0 0 20px; }
  .lp-del-modal .ul-modal-divider { width:100%; }
  .lp-del-modal .ul-modal-footer { justify-content:center; width:100%; border-top:none; padding:18px 0 0; gap:10px; }

  /* View modal */
  .lp-view-row { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:12px 14px;
    background:var(--bg-muted); border-radius:var(--radius); margin-bottom:16px; }
  .lp-view-label { font-size:10.5px; font-weight:700; color:var(--t-muted); text-transform:uppercase; letter-spacing:.06em; }
  .lp-view-value { font-size:14px; font-weight:700; color:var(--t-base); }
  .lp-view-list { list-style:none; margin:0; padding:0; max-height:280px; overflow-y:auto; }
  .lp-view-list li { display:flex; align-items:center; gap:12px; padding:9px 4px; border-bottom:1px solid var(--border-soft); font-size:13px; }
  .lp-view-list li:last-child { border-bottom:none; }
  .lp-view-no { width:26px; color:var(--t-muted); font-size:12px; text-align:center; flex-shrink:0; }
  .lp-view-empty { text-align:center; color:var(--t-muted); padding:22px 0; font-size:13px; }

  /* Company select + add button */
  .lp-select-row { display:flex; align-items:center; gap:8px; }
  .lp-select-row > .lp-select-grow { flex:1; min-width:0; }
  .lp-plus-btn { width:38px; height:38px; flex-shrink:0; border:none; border-radius:var(--radius); cursor:pointer;
    background:var(--primary); color:var(--on-primary); font-size:18px; display:flex; align-items:center; justify-content:center;
    transition:background .15s, transform .15s; }
  .lp-plus-btn:hover { background:var(--primary-dark); transform:translateY(-1px); }
`;

export default listPageStyles;
