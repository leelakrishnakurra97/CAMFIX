const { Pool } = require('pg');
const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');
const fs = require('fs');

let pgPool = null;
let sqliteDb = null;
let useSQLite = false;

/**
 * Replace SQL tokens only outside single-quoted string literals.
 */
function transformSqlOutsideQuotes(sql, transformer) {
  let result = '';
  let i = 0;
  while (i < sql.length) {
    if (sql[i] === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'" && sql[j + 1] === "'") {
          j += 2;
        } else if (sql[j] === "'") {
          j += 1;
          break;
        } else {
          j += 1;
        }
      }
      result += sql.slice(i, j);
      i = j;
    } else {
      let j = i;
      while (j < sql.length && sql[j] !== "'") {
        j += 1;
      }
      result += transformer(sql.slice(i, j));
      i = j;
    }
  }
  return result;
}

function adaptSqlForSqlite(sql) {
  return transformSqlOutsideQuotes(sql, (chunk) =>
    chunk
      .replace(/\$(\d+)/g, '?')
      .replace(/\bNOW\(\)/gi, 'CURRENT_TIMESTAMP')
      .replace(/\bSERIAL PRIMARY KEY\b/gi, 'INTEGER PRIMARY KEY AUTOINCREMENT')
      .replace(/\bTIMESTAMP DEFAULT CURRENT_TIMESTAMP\b/gi, 'TEXT DEFAULT CURRENT_TIMESTAMP')
      .replace(/\bTIMESTAMP\b/gi, 'TEXT')
      .replace(/\bNUMERIC\(\d+,\s*\d+\)/gi, 'REAL')
      .replace(/\bBOOLEAN\b/gi, 'INTEGER')
      .replace(/\bTRUE\b/gi, '1')
      .replace(/\bFALSE\b/gi, '0')
  );
}

function adaptParamsForSqlite(params) {
  return params.map((p) => {
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

async function initDb() {
  if (pgPool || sqliteDb) {
    return;
  }

  const forceSqlite = process.env.DB_CLIENT === 'sqlite' || Boolean(process.env.SQLITE_PATH);
  const connectionString = forceSqlite ? '' : process.env.DATABASE_URL;
  const pgUser = process.env.PGUSER || 'postgres';
  const pgPassword = process.env.PGPASSWORD;
  const pgHost = process.env.PGHOST || 'localhost';
  const pgPort = process.env.PGPORT || 5432;
  const pgDatabase = process.env.PGDATABASE || 'camfix_db';

  if (!forceSqlite && (connectionString || (pgUser && pgPassword))) {
    const config = connectionString
      ? { connectionString, connectionTimeoutMillis: 4000 }
      : {
          user: pgUser,
          password: pgPassword,
          host: pgHost,
          port: parseInt(pgPort, 10),
          database: pgDatabase,
          connectionTimeoutMillis: 4000
        };

    const candidatePool = new Pool(config);
    try {
      await candidatePool.query('SELECT NOW()');
      pgPool = candidatePool;
      useSQLite = false;
      console.log('Connected to PostgreSQL database.');
      return;
    } catch (err) {
      await candidatePool.end().catch(() => {});
      if (process.env.REQUIRE_POSTGRES === 'true' || process.env.NODE_ENV === 'production') {
        throw new Error(`PostgreSQL connection failed: ${err.message}`);
      }
      console.warn('Could not connect to PostgreSQL:', err.message);
      console.warn('Falling back to SQLite for local development.');
    }
  }

  useSQLite = true;
  const dbPath = process.env.SQLITE_PATH || path.join(__dirname, '..', 'database', 'camfix.sqlite');
  if (dbPath !== ':memory:') {
    const dbDir = path.dirname(dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
  }

  sqliteDb = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  await sqliteDb.run('PRAGMA foreign_keys = ON;');
  console.log(`Initialized SQLite database at ${dbPath}`);
}

async function query(sql, params = []) {
  if (!useSQLite && pgPool) {
    let paramIndex = 1;
    const pgSql = transformSqlOutsideQuotes(sql, (chunk) =>
      chunk.replace(/\?/g, () => `$${paramIndex++}`)
    );
    const result = await pgPool.query(pgSql, params);
    return { rows: result.rows, rowCount: result.rowCount };
  }

  if (sqliteDb) {
    const sqliteSql = adaptSqlForSqlite(sql);
    const sqliteParams = adaptParamsForSqlite(params);
    const trimmed = sqliteSql.trim().toUpperCase();
    const hasReturning = /\bRETURNING\b/i.test(
      transformSqlOutsideQuotes(sqliteSql, (chunk) => chunk)
    );

    if (
      trimmed.startsWith('SELECT') ||
      trimmed.startsWith('PRAGMA') ||
      trimmed.startsWith('WITH') ||
      hasReturning
    ) {
      const rows = await sqliteDb.all(sqliteSql, sqliteParams);
      return { rows: rows || [], rowCount: (rows || []).length };
    }

    const result = await sqliteDb.run(sqliteSql, sqliteParams);
    return {
      rows: result.lastID ? [{ id: result.lastID }] : [],
      rowCount: result.changes || 0,
      lastID: result.lastID
    };
  }

  throw new Error('Database not initialized.');
}

async function exec(sqlScript) {
  if (!useSQLite && pgPool) {
    await pgPool.query(sqlScript);
    return;
  }

  if (sqliteDb) {
    const converted = adaptSqlForSqlite(sqlScript);
    await sqliteDb.exec(converted);
    return;
  }

  throw new Error('Database not initialized.');
}

async function closeDb() {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (sqliteDb) {
    await sqliteDb.close();
    sqliteDb = null;
  }
  useSQLite = false;
}

module.exports = {
  initDb,
  query,
  exec,
  closeDb,
  isSQLite: () => useSQLite,
  adaptSqlForSqlite
};
