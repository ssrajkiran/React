-- Allow custom roles from the roles table in users.role (previously ENUM('employee', 'admin'))
ALTER TABLE users MODIFY COLUMN role VARCHAR(100) NOT NULL DEFAULT 'employee';
