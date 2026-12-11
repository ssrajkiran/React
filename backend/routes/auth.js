const router = require("express").Router();
const db = require("../config/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const sessions = require("../utils/sessions");

require("dotenv").config();

const nodemailer = require("nodemailer");

// ================= Shared: Normalize Date of Birth =================
function normalizeDob(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, "0");
    const d = String(value.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  const str = String(value).trim();
  if (!str) return null;

  let year, month, day;
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
  if (isoMatch) {
    [, year, month, day] = isoMatch;
  } else {
    const dmyMatch = str.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
    if (!dmyMatch) return null;
    [, day, month, year] = dmyMatch;
  }

  const yNum = Number(year);
  const mNum = Number(month);
  const dNum = Number(day);
  const check = new Date(Date.UTC(yNum, mNum - 1, dNum));
  if (
    check.getUTCFullYear() !== yNum ||
    check.getUTCMonth() !== mNum - 1 ||
    check.getUTCDate() !== dNum
  ) {
    return null;
  }

  return `${year}-${month}-${day}`;
}

// ================= Shared: Create Transporter =================
function createTransporter() {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: Number(process.env.EMAIL_PORT),
    secure: process.env.EMAIL_SECURE === "true",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
    tls: { rejectUnauthorized: false },
  });
}

// ================= Shared: HTML Email Builder =================
function buildEmailHtml({ recipientName, title, statusLabel, statusColor, statusBg, rows, footerNote }) {
  const rowsHtml = rows.map(({ label, value }) => `
    <tr>
      <td style="color:#6b7280;padding:6px 0;width:40%;font-size:14px;font-family:Arial,sans-serif;">${label}</td>
      <td style="font-weight:500;padding:6px 0;font-size:14px;font-family:Arial,sans-serif;color:#111827;">${value}</td>
    </tr>
  `).join("");

  return `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:32px 16px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e5e7eb;">

        <!-- Header -->
        <tr>
          <td style="background:#185FA5;padding:28px 32px 24px;">
            <table cellpadding="0" cellspacing="0">
              <tr>
                <td style="vertical-align:middle;">
                  <div style="width:36px;height:36px;border-radius:50%;background:rgba(255,255,255,0.2);display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:500;color:#ffffff;font-family:Arial,sans-serif;text-align:center;line-height:36px;margin-right:10px;">ERP</div>
                </td>
                <td style="vertical-align:middle;">
                  <span style="font-size:13px;color:rgba(255,255,255,0.75);font-family:Arial,sans-serif;">ERP Management System</span>
                </td>
              </tr>
            </table>
            <h1 style="margin:12px 0 0;font-size:22px;font-weight:500;color:#ffffff;font-family:Arial,sans-serif;">${title}</h1>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:28px 32px;">

            <p style="margin:0 0 20px;font-size:15px;color:#111827;line-height:1.7;font-family:Arial,sans-serif;">
              Hi <strong style="font-weight:500;">${recipientName}</strong>, ${footerNote || "your account has been set up and is ready to use."}
            </p>

            <!-- Info card -->
            <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;border-radius:8px;padding:16px 20px;margin-bottom:20px;">
              <tr><td>
                <table width="100%" cellpadding="0" cellspacing="0">
                  ${rowsHtml}
                  <tr>
                    <td style="color:#6b7280;padding:6px 0;width:40%;font-size:14px;font-family:Arial,sans-serif;">Status</td>
                    <td style="padding:6px 0;">
                      <span style="background:${statusBg};color:${statusColor};font-size:12px;font-weight:500;padding:3px 12px;border-radius:999px;font-family:Arial,sans-serif;">${statusLabel}</span>
                    </td>
                  </tr>
                </table>
              </td></tr>
            </table>

            <p style="font-size:14px;color:#6b7280;margin:0 0 20px;line-height:1.7;font-family:Arial,sans-serif;">
              If you have any questions, please reach out to your administrator.
            </p>

            <!-- Footer -->
            <table width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e5e7eb;padding-top:16px;margin-top:4px;">
              <tr>
                <td style="font-size:12px;color:#9ca3af;font-family:Arial,sans-serif;">This is an automated message — do not reply.</td>
                <td align="right" style="font-size:12px;color:#9ca3af;font-family:Arial,sans-serif;">Sent via erp.notification</td>
              </tr>
            </table>

          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

/* ==============================
   AUTH MIDDLEWARE
=============================== */
const verifyToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];

  if (!authHeader) {
    return res.status(401).json({ message: "Token missing" });
  }

  const token = authHeader.split(" ")[1];

  jwt.verify(token, "secret", (err, decoded) => {
    if (err) {
      return res.status(403).json({ message: "Invalid token" });
    }

    req.user = decoded;
    next();
  });
};

/* ==============================
   ROLE CHECK (ADMIN)
=============================== */
const isAdmin = (req, res, next) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admins only" });
  }
  next();
};

/* ==============================
   PROFILE
=============================== */
router.get("/profile", verifyToken, (req, res) => {
  db.query(
    "SELECT id, name, email, role, DATE_FORMAT(dob, '%Y-%m-%d') AS dob FROM users WHERE id=?",
    [req.user.id],
    (err, result) => {
      if (err) return res.sendStatus(500);
      if (!result.length) return res.sendStatus(404);
      res.json(result[0]);
    }
  );
});

/* ==============================
   GET CURRENT USER PERMISSIONS
=============================== */
router.get("/permissions", verifyToken, (req, res) => {
  db.query(
    `SELECT rp.menu_key, rp.can_view, rp.can_create, rp.can_edit, rp.can_delete 
     FROM role_permissions rp 
     JOIN roles r ON rp.role_id = r.id 
     WHERE r.name = ?`,
    [req.user.role],
    (err, dbPermissions) => {
      if (err) return res.status(500).json({ message: "Database query failed" });

      const ALL_MENU_KEYS = [
        "dashboard", "leave_dashboard", "timesheet_dashboard",
          "attendance", "attendance_report", "report",
        "task", "task_report",
        "timesheet", "ai_summary",
        "users", "holidays", "roles", "todo", "profile", "company", "projects"
      ];
      const permMap = {};
      (dbPermissions || []).forEach((p) => { permMap[p.menu_key] = p; });
      const permissions = ALL_MENU_KEYS.map((key) => {
        const existing = permMap[key];
        return {
          menu_key: key,
          can_view: existing ? !!existing.can_view : false,
          can_create: existing ? !!existing.can_create : false,
          can_edit: existing ? !!existing.can_edit : false,
          can_delete: existing ? !!existing.can_delete : false,
        };
      });

      res.json(permissions);
    }
  );
});

/* ==============================
   TODAY'S BIRTHDAYS
=============================== */
router.get("/birthdays/today", verifyToken, (req, res) => {
  db.query(
    `SELECT id, name FROM users
     WHERE is_active = 1 AND dob IS NOT NULL AND (
       (MONTH(dob) = MONTH(CURDATE()) AND DAY(dob) = DAY(CURDATE()))
       OR (
         MONTH(dob) = 2 AND DAY(dob) = 29
         AND MONTH(CURDATE()) = 2 AND DAY(CURDATE()) = 28
         AND NOT (YEAR(CURDATE()) % 4 = 0 AND (YEAR(CURDATE()) % 100 != 0 OR YEAR(CURDATE()) % 400 = 0))
       )
     )`,
    (err, rows) => {
      if (err) return res.status(500).json({ message: "Database query failed" });
      res.json({
        birthdays: rows || [],
        mine: (rows || []).some((r) => r.id === req.user.id),
      });
    }
  );
});

router.put("/profile", verifyToken, (req, res) => {
  const { name, email, dob } = req.body;

  const updates = ["name=?", "email=?"];
  const params = [name, email];

  if (dob !== undefined) {
    updates.push("dob=?");
    params.push(normalizeDob(dob));
  }

  params.push(req.user.id);

  db.query(
    `UPDATE users SET ${updates.join(", ")} WHERE id=?`,
    params,
    (err) => {
      if (err) return res.sendStatus(500);
      res.json({ message: "Profile updated successfully" });
    }
  );
});

/* ==============================
   DELETE USER
=============================== */
router.delete("/:id", verifyToken, (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admins only" });
  }

  db.query(
    "DELETE FROM users WHERE id=?",
    [req.params.id],
    (err, result) => {
      if (err) return res.status(500).json({ message: "Delete failed" });

      if (result.affectedRows === 0) {
        return res.status(404).json({ message: "User not found" });
      }

      res.json({ message: "User deleted successfully" });
    }
  );
});

/* ==============================
   LOGIN
   prevToken (optional): the token this browser is currently using.
   It is revoked here, so when another account logs in on the same
   browser the previous account's session is destroyed everywhere.
=============================== */
router.post("/login", (req, res) => {
  const { email, password, prevToken } = req.body;

  db.query("SELECT * FROM users WHERE email=?", [email], (err, result) => {
    if (err) return res.sendStatus(500);
    if (!result.length) return res.sendStatus(401);

    const valid = bcrypt.compareSync(password, result[0].password);
    if (!valid) return res.sendStatus(401);
    if (result[0].is_active === 0) {
      return res.status(403).json({ message: "Your account is inactive. Please contact Admin." });
    }

    sessions.cleanupExpired(db);
    sessions.revokeToken(db, prevToken, () => {
      db.query(
        `SELECT rp.menu_key, rp.can_view, rp.can_create, rp.can_edit, rp.can_delete 
         FROM role_permissions rp 
         JOIN roles r ON rp.role_id = r.id 
         WHERE r.name = ?`,
        [result[0].role],
        (err2, dbPermissions) => {
          const token = sessions.issueToken({
            id: result[0].id,
            name: result[0].name,
            role: result[0].role,
          });

        // Merge with full menu key list to ensure all keys are present
        const ALL_MENU_KEYS = [
          "dashboard", "leave_dashboard", "timesheet_dashboard",
        "attendance", "attendance_report", "report",
          "task", "task_report",
           "timesheet", "ai_summary",
           "users", "holidays", "roles", "todo", "profile", "company", "projects"
        ];
        const permMap = {};
        (dbPermissions || []).forEach((p) => { permMap[p.menu_key] = p; });
        const permissions = ALL_MENU_KEYS.map((key) => {
          const existing = permMap[key];
          return {
            menu_key: key,
            can_view: existing ? !!existing.can_view : false,
            can_create: existing ? !!existing.can_create : false,
            can_edit: existing ? !!existing.can_edit : false,
            can_delete: existing ? !!existing.can_delete : false,
          };
        });

        res.json({
          token,
          role: result[0].role,
          permissions,
        });
        }
      );
    });
  });
});

/* ==============================
   LOGOUT — revokes the session token so it dies server-side too
=============================== */
router.post("/logout", (req, res) => {
  const header = req.headers.authorization || "";
  const raw = header.startsWith("Bearer ") ? header.slice(7) : null;
  sessions.revokeToken(db, raw, (err) => {
    if (err) return res.status(500).json({ error: "Could not end session" });
    res.json({ ok: true });
  });
});

/* ==============================
   REGISTER (+ Welcome Email)
=============================== */
router.post("/register", (req, res) => {
  const { name, email, password, role, dob } = req.body;
  const cleanName = typeof name === "string" ? name.trim() : "";
  const cleanEmail = typeof email === "string" ? email.trim() : "";
  const cleanPassword = typeof password === "string" ? password : "";

  if (!cleanName || !cleanEmail || !cleanPassword) {
    return res.status(400).json({ message: "Name, email, and password are required" });
  }

  const hash = bcrypt.hashSync(cleanPassword, 10);
  const dobValue = normalizeDob(dob);
  const roleValue = typeof role === "string" && role.trim() ? role.trim() : "employee";

  db.query(
    "INSERT INTO users(name,email,password,plain_password,role,dob) VALUES(?,?,?,?,?,?)",
    [cleanName, cleanEmail, hash, cleanPassword, roleValue, dobValue],
    async (err) => {
      if (err) {
        if (err.code === "ER_DUP_ENTRY" || err.errno === 1062) {
          return res.status(409).json({ message: "User already exists" });
        }
        console.error("Register user error:", err.code, err.sqlMessage || err.message);
        return res.status(500).json({ message: err.sqlMessage || "Failed to create user" });
      }

      // Send welcome email (non-blocking — won't fail registration if mail errors)
      try {
        await createTransporter().sendMail({
          from: process.env.EMAIL_USER,
          to: cleanEmail,
          subject: "Welcome to ERP — Your account is ready",
          html: buildEmailHtml({
            recipientName: cleanName,
            title: "Welcome aboard!",
            statusLabel: "Active",
            statusColor: "#065f46",
            statusBg: "#d1fae5",
            footerNote: "your account has been created successfully. Here are your login credentials — please keep them safe.",
            rows: [
              { label: "Full Name", value: cleanName },
              { label: "Email",     value: cleanEmail },
              { label: "Password",  value: cleanPassword },
              { label: "Role",      value: roleValue },
            ],
          }),
        });
        console.log(`✅ Welcome email sent to ${cleanEmail}`);
      } catch (mailErr) {
        console.error("❌ Failed to send welcome email:", mailErr.message);
      }

      res.json({ message: "Registered successfully" });
    }
  );
});

/* ==============================
   GET ALL USERS (ADMIN)
=============================== */
router.get("/users", verifyToken, (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admins only" });
  }

  db.query(
    "SELECT id, name, email, role, DATE_FORMAT(dob, '%Y-%m-%d') AS dob FROM users WHERE is_active = 1 ORDER BY created_at DESC, id DESC",
    (err, result) => {
      if (err) {
        return res.status(500).json({ message: "Database query failed" });
      }

      res.json(result);
    }
  );
});

/* ==============================
   CHANGE PASSWORD
=============================== */
router.put("/change-password", verifyToken, (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({ message: "All fields are required" });
  }

  if (currentPassword === newPassword) {
    return res.status(400).json({ message: "New password must be different" });
  }

  db.query(
    "SELECT password FROM users WHERE id=?",
    [req.user.id],
    (err, result) => {
      if (err) return res.sendStatus(500);
      if (!result.length) return res.sendStatus(404);

      const valid = bcrypt.compareSync(currentPassword, result[0].password);

      if (!valid) {
        return res.status(400).json({ message: "Wrong current password" });
      }

      const hash = bcrypt.hashSync(newPassword, 10);

      db.query(
        "UPDATE users SET password=?, plain_password=? WHERE id=?",
        [hash, newPassword, req.user.id],
        (err2, result2) => {
          if (err2) return res.sendStatus(500);

          if (result2.affectedRows === 0) {
            return res.status(400).json({ message: "Password not updated" });
          }

          res.json({ message: "Password updated successfully" });
        }
      );
    }
  );
});

/* ==============================
   UPDATE USER (ADMIN)
=============================== */
router.put("/:id", verifyToken, (req, res) => {
  if (req.user.role !== "admin") {
    return res.status(403).json({ message: "Admins only" });
  }

  const userId = req.params.id;
  const { name, email, role, password, dob } = req.body;

  const updates = [];
  const params = [];

  if (name) {
    updates.push("name=?");
    params.push(name);
  }

  if (email) {
    updates.push("email=?");
    params.push(email);
  }

  if (role) {
    updates.push("role=?");
    params.push(role);
  }

  if (dob !== undefined) {
    updates.push("dob=?");
    params.push(normalizeDob(dob));
  }

  if (password) {
    const hash = bcrypt.hashSync(password, 10);
    updates.push("password=?, plain_password=?");
    params.push(hash, password);
  }

  if (!updates.length) {
    return res.status(400).json({ message: "No fields to update" });
  }

  params.push(userId);

  const sql = `UPDATE users SET ${updates.join(", ")} WHERE id=?`;

  db.query(sql, params, (err, result) => {
    if (err) {
      if (err.code === "ER_DUP_ENTRY" || err.errno === 1062) {
        return res.status(409).json({ message: "Email already exists" });
      }
      console.error("Update user error:", err.code, err.sqlMessage || err.message);
      return res.status(500).json({ message: err.sqlMessage || "Failed to update user" });
    }

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.json({ message: "User updated successfully" });
  });
});

/* ==============================
   EXPORT
=============================== */
module.exports = router;
