-- Applied automatically on server start (backend/utils/companyProject.js).
-- Kept here for manual / production deployments.

CREATE TABLE IF NOT EXISTS companies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_name VARCHAR(150) NOT NULL UNIQUE,
  created_by INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

ALTER TABLE projects ADD COLUMN company_id INT NULL;

-- Menu permissions for the admin role (new "company" and "projects" menus)
INSERT IGNORE INTO role_permissions (role_id, menu_key, can_view, can_create, can_edit, can_delete)
SELECT r.id, k.menu_key, 1, 1, 1, 1
FROM roles r
JOIN (SELECT 'company' AS menu_key UNION SELECT 'projects') k
WHERE r.name = 'admin';
