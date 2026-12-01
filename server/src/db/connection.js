require('dotenv').config();
const path = require('node:path');
const fs = require('node:fs');

const databaseUrl =
  process.env.DATABASE_URL ||
  process.env.SUPABASE_DB_URL ||
  process.env.POSTGRES_URL ||
  '';

const isPostgres = Boolean(databaseUrl);

/**
 * Converte placeholders '?' (SQLite) para '$1, $2, ...' (PostgreSQL),
 * ignorando eventuais '?' dentro de literais de string entre aspas simples.
 */
function convertPlaceholders(sql) {
  let index = 0;
  let inSingleQuote = false;
  let out = '';

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      index += 1;
      out += `$${index}`;
    } else {
      out += ch;
    }
  }
  return out;
}

if (isPostgres) {
  const { Pool } = require('pg');

  const pool = new Pool({
    connectionString: databaseUrl,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000
  });

  const makeRunner = (clientOrPool) => ({
    async queryAll(sql, ...params) {
      const pgSql = convertPlaceholders(sql);
      const res = await clientOrPool.query(pgSql, params);
      return res.rows;
    },
    async queryGet(sql, ...params) {
      const pgSql = convertPlaceholders(sql);
      const res = await clientOrPool.query(pgSql, params);
      return res.rows[0] || undefined;
    },
    async execRun(sql, ...params) {
      const pgSql = convertPlaceholders(sql);
      const res = await clientOrPool.query(pgSql, params);
      return {
        changes: res.rowCount || 0,
        rows: res.rows
      };
    },
    async execSql(sql) {
      await clientOrPool.query(sql);
    }
  });

  const rootRunner = makeRunner(pool);

  async function withTransaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const tx = makeRunner(client);
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  module.exports = {
    isPostgres: true,
    pool,
    db: null,
    dbPath: null,
    ...rootRunner,
    withTransaction
  };
} else {
  const { DatabaseSync } = require('node:sqlite');

  const dataDir = path.resolve(__dirname, '../../../data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  const dbPath = path.join(dataDir, 'sisverao.sqlite');
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');

  const sqliteRunner = {
    async queryAll(sql, ...params) {
      return db.prepare(sql).all(...params);
    },
    async queryGet(sql, ...params) {
      return db.prepare(sql).get(...params);
    },
    async execRun(sql, ...params) {
      const info = db.prepare(sql).run(...params);
      return {
        changes: info.changes || 0,
        lastInsertRowid: info.lastInsertRowid
      };
    },
    async execSql(sql) {
      db.exec(sql);
    }
  };

  async function withTransaction(fn) {
    db.exec('BEGIN TRANSACTION;');
    try {
      const result = await fn(sqliteRunner);
      db.exec('COMMIT;');
      return result;
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  module.exports = {
    isPostgres: false,
    pool: null,
    db,
    dbPath,
    ...sqliteRunner,
    withTransaction
  };
}
