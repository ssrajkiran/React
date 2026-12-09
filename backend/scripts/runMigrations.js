require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });

const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

const MIGRATIONS_DIR = path.join(__dirname, "..", "migrations");

// MySQL error codes that indicate a DDL/seed statement was already applied manually
const IDEMPOTENT_ERROR_NUMBERS = new Set([
  1050, // ER_TABLE_EXISTS_ERROR
  1060, // ER_DUP_FIELDNAME
  1061, // ER_DUP_KEYNAME
  1062, // ER_DUP_ENTRY
  1068, // ER_MULTIPLE_PRI_KEY
  1091, // ER_CANT_DROP_FIELD_OR_KEY
]);

/**
 * Split a SQL file into individual statements while respecting quotes and comments.
 */
function splitSqlStatements(sql) {
  const statements = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let inBacktick = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (!inSingle && !inDouble && !inBacktick) {
      if (ch === "-" && next === "-" && (sql[i + 2] === " " || sql[i + 2] === "\t" || sql[i + 2] === "\r" || sql[i + 2] === "\n")) {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === "#") {
        inLineComment = true;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i++;
        continue;
      }
    }

    if (ch === "'" && !inDouble && !inBacktick) {
      if (inSingle && next === "'") {
        current += "''";
        i++;
        continue;
      }
      if (sql[i - 1] !== "\\") inSingle = !inSingle;
    } else if (ch === '"' && !inSingle && !inBacktick) {
      if (sql[i - 1] !== "\\") inDouble = !inDouble;
    } else if (ch === "`" && !inSingle && !inDouble) {
      inBacktick = !inBacktick;
    }

    if (ch === ";" && !inSingle && !inDouble && !inBacktick) {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = "";
    } else {
      current += ch;
    }
  }

  const tail = current.trim();
  if (tail) statements.push(tail);
  return statements;
}

async function runMigrations() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "localhost",
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASS || "",
    database: process.env.DB_NAME || "leave_system",
    multipleStatements: true,
  });

  try {
    await connection.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id INT AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const [appliedRows] = await connection.query("SELECT filename FROM schema_migrations");
    const applied = new Set(appliedRows.map((r) => r.filename));

    if (!fs.existsSync(MIGRATIONS_DIR)) {
      console.log("No migrations directory found, skipping.");
      return;
    }

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      if (applied.has(file)) {
        console.log(`[skip] ${file} (already recorded)`);
        continue;
      }

      const fullPath = path.join(MIGRATIONS_DIR, file);
      const sql = fs.readFileSync(fullPath, "utf8");
      const statements = splitSqlStatements(sql);

      console.log(`[run]  ${file} (${statements.length} statement(s))`);
      let hadDupEntryInFile = false;
      for (const stmt of statements) {
        try {
          await connection.query(stmt);
        } catch (err) {
          if (IDEMPOTENT_ERROR_NUMBERS.has(err.errno)) {
            if (err.errno === 1062) hadDupEntryInFile = true;
            console.log(`       -> already applied (${err.code}: ${err.sqlMessage})`);
            continue;
          }
          if (err.errno === 1452 && hadDupEntryInFile) {
            console.log(`       -> skipped dependent seed (${err.code})`);
            continue;
          }
          throw new Error(`Migration failed in ${file}: ${err.message}`);
        }
      }

      await connection.query("INSERT IGNORE INTO schema_migrations (filename) VALUES (?)", [file]);
      console.log(`[done] ${file}`);
    }

    console.log("All migrations are up to date.");
  } finally {
    await connection.end();
  }
}

runMigrations().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
