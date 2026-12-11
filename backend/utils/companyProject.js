const db = require("../config/db");

const q = (sql, params = []) =>
  new Promise((resolve, reject) =>
    db.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)))
  );

const SIMILAR_PROJECT_MERGES = [
  { keepName: "Core VMCL", dupNames: ["Core -VMCl"] },
  { keepName: "EHS", dupNames: ["EHS -project"] },
  { keepName: "Test", dupNames: ["Testing"] },
  { keepName: "Vehicle Fleet Management System", dupNames: ["vfms"] },
  { keepName: "Warehouse Management System", dupNames: ["Warehouse Management"] },
];

// Normalized key for detecting similar-word project names (ignores spaces, hyphens, underscores, and trailing "project")
const normalizeProjectKey = (name) =>
  String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "")
    .replace(/project$/, "");

// Deduplicate projects (exact case-insensitive + known similar-word variants) and enforce UNIQUE(project_name)
async function deduplicateProjects() {
  for (const m of SIMILAR_PROJECT_MERGES) {
    const [keepRow] = await q("SELECT id FROM projects WHERE LOWER(TRIM(project_name)) = LOWER(?) LIMIT 1", [m.keepName]);
    if (!keepRow) continue;
    for (const d of m.dupNames) {
      const [dupRow] = await q("SELECT id FROM projects WHERE LOWER(TRIM(project_name)) = LOWER(?) LIMIT 1", [d]);
      if (!dupRow || dupRow.id === keepRow.id) continue;
      await q("UPDATE task SET project_id = ? WHERE project_id = ?", [keepRow.id, dupRow.id]);
      await q("UPDATE timesheet SET project_id = ? WHERE project_id = ?", [keepRow.id, dupRow.id]);
      await q("DELETE FROM projects WHERE id = ?", [dupRow.id]);
      console.log(`Migration: merged similar project "${d}" -> "${m.keepName}"`);
    }
  }

  const uniqIdx = await q(
    `SELECT COUNT(*) AS c FROM information_schema.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects'
       AND COLUMN_NAME = 'project_name' AND NON_UNIQUE = 0`
  );
  if (!Number(uniqIdx[0] && uniqIdx[0].c)) {
    const dups = await q(
      `SELECT p.id AS old_id, k.keep_id AS new_id
       FROM projects p
       JOIN (
         SELECT LOWER(TRIM(project_name)) AS norm_name, MIN(id) AS keep_id
         FROM projects
         GROUP BY LOWER(TRIM(project_name))
       ) k ON LOWER(TRIM(p.project_name)) = k.norm_name
       WHERE p.id <> k.keep_id`
    );
    if (dups.length) {
      for (const { old_id, new_id } of dups) {
        await q("UPDATE task SET project_id = ? WHERE project_id = ?", [new_id, old_id]);
        await q("UPDATE timesheet SET project_id = ? WHERE project_id = ?", [new_id, old_id]);
        await q("DELETE FROM projects WHERE id = ?", [old_id]);
      }
      console.log(`Migration: merged ${dups.length} duplicate project row(s)`);
    }
    await q("UPDATE projects SET project_name = TRIM(project_name) WHERE project_name <> TRIM(project_name)");
    await q("ALTER TABLE projects ADD UNIQUE KEY uq_projects_project_name (project_name)");
    console.log("Migration: added UNIQUE key uq_projects_project_name on projects.project_name");
  }
}

// One-time, idempotent schema migration:
//  1. companies table
//  2. projects.company_id (links every project to a company)
//  3. role permissions for the new "company" and "projects" menus (admin role)
//  4. deduplicate projects & enforce UNIQUE(project_name)
async function runCompanyProjectMigrations() {
  await q(`
    CREATE TABLE IF NOT EXISTS companies (
      id INT AUTO_INCREMENT PRIMARY KEY,
      company_name VARCHAR(150) NOT NULL UNIQUE,
      created_by INT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    )
  `);

  const cols = await q(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'company_id'`
  );
  if (!Number(cols[0] && cols[0].c)) {
    await q("ALTER TABLE projects ADD COLUMN company_id INT NULL");
    console.log("Migration: added projects.company_id column");
  }

  // Give the admin role full access to the new menus, and give view access to
  // "projects" for any role that already has "task" view access (existing rows untouched).
  try {
    await q(
      `INSERT IGNORE INTO role_permissions (role_id, menu_key, can_view, can_create, can_edit, can_delete)
       SELECT r.id, k.menu_key, 1, 1, 1, 1
       FROM roles r
       JOIN (SELECT 'company' AS menu_key UNION SELECT 'projects') k
       WHERE r.name = 'admin'`
    );
    await q(
      `INSERT IGNORE INTO role_permissions (role_id, menu_key, can_view, can_create, can_edit, can_delete)
       SELECT rp.role_id, 'projects', 1, 0, 0, 0
       FROM role_permissions rp
       WHERE rp.menu_key = 'task' AND rp.can_view = 1`
    );
  } catch (e) {
    console.error("Company/project permission seed failed:", e.message || e);
  }

  await deduplicateProjects();

  // Add users.is_active column and mark Vimal SR as inactive
  const activeCol = await q(
    `SELECT COUNT(*) AS c FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_active'`
  );
  if (!Number(activeCol[0] && activeCol[0].c)) {
    await q("ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1");
    await q("UPDATE users SET is_active = 0 WHERE LOWER(TRIM(name)) = 'vimal sr'");
    console.log("Migration: added users.is_active column and marked Vimal SR inactive");
  }

  // Allow custom roles from the roles table (convert users.role from ENUM to VARCHAR if needed)
  const roleCol = await q(
    `SELECT DATA_TYPE AS data_type FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'`
  );
  if (roleCol[0] && String(roleCol[0].data_type).toLowerCase() === "enum") {
    await q("ALTER TABLE users MODIFY COLUMN role VARCHAR(100) NOT NULL DEFAULT 'employee'");
    console.log("Migration: converted users.role from ENUM to VARCHAR(100)");
  }
}

module.exports = { runCompanyProjectMigrations, normalizeProjectKey };
