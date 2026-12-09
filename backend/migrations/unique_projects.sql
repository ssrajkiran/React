-- Deduplicate existing projects (case-insensitive, trimmed) and enforce UNIQUE(project_name).
-- Applied automatically on server start (backend/utils/companyProject.js).
-- Kept here for manual / production deployments.

-- 1. Trim whitespace on project names (only when it doesn't collide, or handled via temp mapping)
CREATE TEMPORARY TABLE IF NOT EXISTS _project_dedup_map AS
SELECT
  p.id AS old_id,
  k.keep_id AS new_id
FROM projects p
JOIN (
  SELECT LOWER(TRIM(project_name)) AS norm_name, MIN(id) AS keep_id
  FROM projects
  GROUP BY LOWER(TRIM(project_name))
) k ON LOWER(TRIM(p.project_name)) = k.norm_name
WHERE p.id <> k.keep_id;

-- 2. Reassign task and timesheet references to the canonical project id
UPDATE task t
JOIN _project_dedup_map m ON t.project_id = m.old_id
SET t.project_id = m.new_id;

UPDATE timesheet ts
JOIN _project_dedup_map m ON ts.project_id = m.old_id
SET ts.project_id = m.new_id;

-- 3. Remove duplicate project rows
DELETE p FROM projects p
JOIN _project_dedup_map m ON p.id = m.old_id;

DROP TEMPORARY TABLE IF EXISTS _project_dedup_map;

-- 4. Trim remaining project names
UPDATE projects SET project_name = TRIM(project_name) WHERE project_name <> TRIM(project_name);

-- 5. Enforce unique project_name
ALTER TABLE projects ADD UNIQUE KEY uq_projects_project_name (project_name);
