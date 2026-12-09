const express = require("express");
const db = require("../config/db");
const jwt = require("jsonwebtoken");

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

// LIST companies (with how many projects each one has)
router.get("/", verifyToken, (req, res) => {
  db.query(
    `SELECT c.id, c.company_name, c.created_at, COUNT(p.id) AS project_count
     FROM companies c
     LEFT JOIN projects p ON p.company_id = c.id
     GROUP BY c.id
     ORDER BY c.company_name ASC`,
    (err, rows) => {
      if (err) return res.status(500).json({ message: "Failed to fetch companies" });
      res.json(rows);
    }
  );
});

// CREATE company
router.post("/", verifyToken, adminOnly, (req, res) => {
  const name = String(req.body.company_name || "").trim();
  if (!name) return res.status(400).json({ message: "Company name is required" });
  db.query(
    "INSERT INTO companies (company_name, created_by) VALUES (?, ?)",
    [name, req.user.id],
    (err, result) => {
      if (err) {
        if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Company already exists" });
        return res.status(500).json({ message: "Failed to create company" });
      }
      res.json({ success: true, id: result.insertId, message: "Company created successfully" });
    }
  );
});

// UPDATE company
router.put("/:id", verifyToken, adminOnly, (req, res) => {
  const name = String(req.body.company_name || "").trim();
  if (!name) return res.status(400).json({ message: "Company name is required" });
  db.query("UPDATE companies SET company_name = ? WHERE id = ?", [name, req.params.id], (err, result) => {
    if (err) {
      if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Company already exists" });
      return res.status(500).json({ message: "Failed to update company" });
    }
    if (!result.affectedRows) return res.status(404).json({ message: "Company not found" });
    res.json({ success: true, message: "Company updated successfully" });
  });
});

// DELETE company (blocked while projects are linked to it)
router.delete("/:id", verifyToken, adminOnly, (req, res) => {
  db.query("SELECT COUNT(*) AS c FROM projects WHERE company_id = ?", [req.params.id], (err, rows) => {
    if (err) return res.status(500).json({ message: "Database error" });
    if (Number(rows[0].c) > 0) {
      return res.status(400).json({
        message: `This company has ${rows[0].c} project(s). Move or delete those projects first.`,
      });
    }
    db.query("DELETE FROM companies WHERE id = ?", [req.params.id], (err2) => {
      if (err2) return res.status(500).json({ message: "Failed to delete company" });
      res.json({ success: true, message: "Company deleted successfully" });
    });
  });
});

module.exports = router;
