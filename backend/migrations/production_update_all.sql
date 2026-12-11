-- ============================================================================
-- Production MySQL All-in-One Migration Script
-- Safe to import via phpMyAdmin or:
--   mysql -u <user> -p <database> < backend/migrations/production_update_all.sql
-- ============================================================================

-- 1. Companies table
CREATE TABLE IF NOT EXISTS companies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(150) NOT NULL UNIQUE,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- 2. Add projects.company_id if missing
SET @col_company_id := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects' AND COLUMN_NAME = 'company_id'
);
SET @sql_company_id := IF(
  @col_company_id = 0,
  'ALTER TABLE projects ADD COLUMN company_id INT NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql_company_id;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 3. Seed role_permissions for company & projects
INSERT IGNORE INTO role_permissions (role_id, menu_key, can_view, can_create, can_edit, can_delete)
SELECT r.id, k.menu_key, 1, 1, 1, 1
FROM roles r
JOIN (SELECT 'company' AS menu_key UNION SELECT 'projects') k
WHERE r.name = 'admin';

INSERT IGNORE INTO role_permissions (role_id, menu_key, can_view, can_create, can_edit, can_delete)
SELECT rp.role_id, 'projects', 1, 0, 0, 0
FROM role_permissions rp
WHERE rp.menu_key = 'task' AND rp.can_view = 1;

-- 4. Merge known similar-word duplicate projects (if present)
CREATE TEMPORARY TABLE IF NOT EXISTS _similar_project_merges (
  keep_name VARCHAR(255) NOT NULL,
  dup_name VARCHAR(255) NOT NULL
) COLLATE=utf8mb4_general_ci;
TRUNCATE TABLE _similar_project_merges;
INSERT INTO _similar_project_merges (keep_name, dup_name) VALUES
  ('Core VMCL', 'Core -VMCl'),
  ('EHS', 'EHS -project'),
  ('Test', 'Testing'),
  ('Vehicle Fleet Management System', 'vfms'),
  ('Warehouse Management System', 'Warehouse Management');

CREATE TEMPORARY TABLE IF NOT EXISTS _project_dedup_map (
  old_id INT NOT NULL,
  new_id INT NOT NULL
);
TRUNCATE TABLE _project_dedup_map;

INSERT INTO _project_dedup_map (old_id, new_id)
SELECT d.id AS old_id, k.id AS new_id
FROM _similar_project_merges m
JOIN projects k ON LOWER(TRIM(k.project_name)) COLLATE utf8mb4_general_ci = LOWER(m.keep_name) COLLATE utf8mb4_general_ci
JOIN projects d ON LOWER(TRIM(d.project_name)) COLLATE utf8mb4_general_ci = LOWER(m.dup_name) COLLATE utf8mb4_general_ci
WHERE d.id <> k.id;

-- Exact case-insensitive / whitespace duplicate projects
INSERT INTO _project_dedup_map (old_id, new_id)
SELECT p.id AS old_id, k.keep_id AS new_id
FROM projects p
JOIN (
  SELECT LOWER(TRIM(project_name)) AS norm_name, MIN(id) AS keep_id
  FROM projects
  GROUP BY LOWER(TRIM(project_name))
) k ON LOWER(TRIM(p.project_name)) = k.norm_name
WHERE p.id <> k.keep_id
  AND NOT EXISTS (
    SELECT 1 FROM _similar_project_merges m
    WHERE LOWER(TRIM(p.project_name)) COLLATE utf8mb4_general_ci = LOWER(m.dup_name) COLLATE utf8mb4_general_ci
  );

UPDATE task t
JOIN _project_dedup_map m ON t.project_id = m.old_id
SET t.project_id = m.new_id;

UPDATE timesheet ts
JOIN _project_dedup_map m ON ts.project_id = m.old_id
SET ts.project_id = m.new_id;

DELETE p FROM projects p
JOIN _project_dedup_map m ON p.id = m.old_id;

DROP TEMPORARY TABLE IF EXISTS _project_dedup_map;
DROP TEMPORARY TABLE IF EXISTS _similar_project_merges;

UPDATE projects SET project_name = TRIM(project_name) WHERE project_name <> TRIM(project_name);

-- 5. Add UNIQUE key on projects.project_name if missing
SET @uniq_proj := (
  SELECT COUNT(*) FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'projects'
    AND COLUMN_NAME = 'project_name' AND NON_UNIQUE = 0
);
SET @sql_uniq_proj := IF(
  @uniq_proj = 0,
  'ALTER TABLE projects ADD UNIQUE KEY uq_projects_project_name (project_name)',
  'SELECT 1'
);
PREPARE stmt FROM @sql_uniq_proj;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- 6. Calendar Year 2027 Holidays (including 2027-01-14 with 2027-01-09 replacement)
INSERT INTO holidays (name, date, has_compensation, replacement_date)
SELECT v.name, v.date, v.has_compensation, v.replacement_date
FROM (
  SELECT 'Additional Holiday' AS name, '2027-01-14' AS date, 1 AS has_compensation, '2027-01-09' AS replacement_date
  UNION ALL SELECT 'Pongal', '2027-01-15', 1, NULL
  UNION ALL SELECT 'Thiruvalluvar Day', '2027-01-16', 1, NULL
  UNION ALL SELECT 'Uzhavar Thirunal', '2027-01-17', 1, NULL
  UNION ALL SELECT 'Republic Day', '2027-01-26', 1, NULL
  UNION ALL SELECT 'Ramzan', '2027-03-10', 1, NULL
  UNION ALL SELECT 'Tamil New Year', '2027-04-14', 1, NULL
  UNION ALL SELECT 'May Day', '2027-05-01', 1, NULL
  UNION ALL SELECT 'Independence Day', '2027-08-15', 1, NULL
  UNION ALL SELECT 'Vinayagar Chaturthi', '2027-09-04', 1, NULL
  UNION ALL SELECT 'Gandhi Jayanthi', '2027-10-02', 1, NULL
  UNION ALL SELECT 'Ayutha Pooja', '2027-10-08', 1, NULL
  UNION ALL SELECT 'Deepavali', '2027-10-28', 1, NULL
  UNION ALL SELECT 'Deepavali', '2027-10-29', 1, NULL
  UNION ALL SELECT 'Christmas', '2027-12-25', 1, NULL
) v
WHERE NOT EXISTS (
  SELECT 1 FROM holidays h WHERE DATE(h.date) = DATE(v.date)
);

-- 7. Add users.is_active if missing and mark Vimal SR inactive
SET @col_active := (
  SELECT COUNT(*) FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'is_active'
);
SET @sql_active := IF(
  @col_active = 0,
  'ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1',
  'SELECT 1'
);
PREPARE stmt FROM @sql_active;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

UPDATE users SET is_active = 0 WHERE LOWER(TRIM(name)) = 'vimal sr';

-- 8. Allow custom roles in users.role (convert ENUM to VARCHAR if needed)
SET @role_type := (
  SELECT DATA_TYPE FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'role'
  LIMIT 1
);
SET @sql_role := IF(
  @role_type = 'enum',
  'ALTER TABLE users MODIFY COLUMN role VARCHAR(100) NOT NULL DEFAULT ''employee''',
  'SELECT 1'
);
PREPARE stmt FROM @sql_role;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
