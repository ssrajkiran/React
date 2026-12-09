-- Add is_active column to users and mark Vimal SR as inactive (0).
-- Applied automatically on server start (backend/utils/companyProject.js).

ALTER TABLE users ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1;
UPDATE users SET is_active = 0 WHERE LOWER(TRIM(name)) = 'vimal sr';
