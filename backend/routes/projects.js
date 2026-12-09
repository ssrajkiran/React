const express = require("express");
const db = require("../config/db");
const jwt = require("jsonwebtoken");
const { normalizeProjectKey } = require("../utils/companyProject");

const router = express.Router();

const verifyToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  if (!authHeader) return res.status(401).json({ message: "Token missing" });
  const token = authHeader.split(" ")[1];
  jwt.verify(token, "secret", (err, decoded) => {
    if (err) return res.status(403).json({ message: "Invalid token" });
    req.user = decoded;
    next();
  });
};

const adminOnly = (req, res, next) => {
  if (req.user.role !== "admin") return res.status(403).json({ message: "Admin access required" });
  next();
};

// LIST projects, optionally filtered by ?company_id=
router.get("/", verifyToken, (req, res) => {
  const params = [];
  let where = "";
  if (req.query.company_id) {
    where = "WHERE p.company_id = ?";
    params.push(req.query.company_id);
  }
  db.query(
    `SELECT p.id, p.project_name, p.company_id, c.company_name
     FROM projects p
     LEFT JOIN companies c ON c.id = p.company_id
     ${where}
     ORDER BY p.id DESC`,
    params,
    (err, rows) => {
      if (err) return res.status(500).json({ message: "Failed to fetch projects" });
      res.json(rows);
    }
  );
});

const companyExists = (companyId, cb) =>
  db.query("SELECT id FROM companies WHERE id = ?", [companyId], (err, rows) =>
    cb(err, !!(rows && rows.length))
  );

// CREATE project (linked to a company)
router.post("/", verifyToken, adminOnly, (req, res) => {
  const name = String(req.body.project_name || "").trim();
  const companyId = Number(req.body.company_id);
  if (!companyId) return res.status(400).json({ message: "Please select a company" });
  if (!name) return res.status(400).json({ message: "Project name is required" });

  companyExists(companyId, (err, ok) => {
    if (err) return res.status(500).json({ message: "Database error" });
    if (!ok) return res.status(400).json({ message: "Selected company does not exist" });

    db.query(
      "SELECT id, project_name FROM projects",
      (err2, existing) => {
        if (err2) return res.status(500).json({ message: "Database error" });
        const key = normalizeProjectKey(name);
        const dup = (existing || []).find((r) => normalizeProjectKey(r.project_name) === key);
        if (dup) return res.status(409).json({ message: `A similar project ("${dup.project_name}") already exists` });
        db.query(
          "INSERT INTO projects (project_name, company_id) VALUES (?, ?)",
          [name, companyId],
          (err3, result) => {
            if (err3) {
              if (err3.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "A project with that name already exists" });
              return res.status(500).json({ message: "Failed to create project" });
            }
            res.json({ success: true, id: result.insertId, message: "Project created successfully" });
          }
        );
      }
    );
  });
});

// UPDATE project
router.put("/:id", verifyToken, adminOnly, (req, res) => {
  const name = String(req.body.project_name || "").trim();
  const companyId = Number(req.body.company_id);
  if (!companyId) return res.status(400).json({ message: "Please select a company" });
  if (!name) return res.status(400).json({ message: "Project name is required" });

  companyExists(companyId, (err, ok) => {
    if (err) return res.status(500).json({ message: "Database error" });
    if (!ok) return res.status(400).json({ message: "Selected company does not exist" });
    db.query(
      "SELECT id, project_name FROM projects WHERE id <> ?",
      [req.params.id],
      (err2, existing) => {
        if (err2) return res.status(500).json({ message: "Database error" });
        const key = normalizeProjectKey(name);
        const dup = (existing || []).find((r) => normalizeProjectKey(r.project_name) === key);
        if (dup) return res.status(409).json({ message: `A similar project ("${dup.project_name}") already exists` });
        db.query(
          "UPDATE projects SET project_name = ?, company_id = ? WHERE id = ?",
          [name, companyId, req.params.id],
          (err3, result) => {
            if (err3) {
              if (err3.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "A project with that name already exists" });
              return res.status(500).json({ message: "Failed to update project" });
            }
            if (!result.affectedRows) return res.status(404).json({ message: "Project not found" });
            res.json({ success: true, message: "Project updated successfully" });
          }
        );
      }
    );
  });
});

// DELETE project (blocked once modules or timesheet entries exist)
router.delete("/:id", verifyToken, adminOnly, (req, res) => {
  db.query(
    `SELECT
       (SELECT COUNT(*) FROM task WHERE project_id = ?) AS tasks,
       (SELECT COUNT(*) FROM timesheet WHERE project_id = ?) AS entries`,
    [req.params.id, req.params.id],
    (err, rows) => {
      if (err) return res.status(500).json({ message: "Database error" });
      const { tasks, entries } = rows[0];
      if (Number(tasks) > 0 || Number(entries) > 0) {
        return res.status(400).json({
          message: `Cannot delete: this project has ${tasks} module(s) and ${entries} timesheet entr${Number(entries) === 1 ? "y" : "ies"}.`,
        });
      }
      db.query("DELETE FROM projects WHERE id = ?", [req.params.id], (err2) => {
        if (err2) return res.status(500).json({ message: "Failed to delete project" });
        res.json({ success: true, message: "Project deleted successfully" });
      });
    }
  );
});

module.exports = router;
