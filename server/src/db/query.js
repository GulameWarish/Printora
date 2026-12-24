import { db } from './index.js';
import { getNeonPool } from './neon.js';

function isPostgres() {
  return Boolean(process.env.DATABASE_URL);
}

/**
 * Converts SQLite-style `?` placeholders to PostgreSQL `$1, $2, ...` placeholders.
 */
function toPgParams(sql) {
  let index = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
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

export async function queryOne(sql, params = []) {
  if (isPostgres()) {
    const pool = getNeonPool();
    const res = await pool.query(toPgParams(sql), params);
    return res.rows[0] || null;
  }
  return db.prepare(sql).get(...params) || null;
}

export async function queryAll(sql, params = []) {
  if (isPostgres()) {
    const pool = getNeonPool();
    const res = await pool.query(toPgParams(sql), params);
    return res.rows;
  }
  return db.prepare(sql).all(...params);
}

export async function execute(sql, params = []) {
  if (isPostgres()) {
    const pool = getNeonPool();
    const res = await pool.query(toPgParams(sql), params);
    return { changes: res.rowCount || 0 };
  }
  const info = db.prepare(sql).run(...params);
  return { changes: info.changes || 0 };
}

export async function withTransaction(fn) {
  if (isPostgres()) {
    const pool = getNeonPool();
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const tx = {
        queryOne: async (sql, params = []) => {
          const res = await client.query(toPgParams(sql), params);
          return res.rows[0] || null;
        },
        queryAll: async (sql, params = []) => {
          const res = await client.query(toPgParams(sql), params);
          return res.rows;
        },
        execute: async (sql, params = []) => {
          const res = await client.query(toPgParams(sql), params);
          return { changes: res.rowCount || 0 };
        },
      };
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

  // SQLite fallback
  const tx = {
    queryOne: async (sql, params = []) => db.prepare(sql).get(...params) || null,
    queryAll: async (sql, params = []) => db.prepare(sql).all(...params),
    execute: async (sql, params = []) => ({ changes: db.prepare(sql).run(...params).changes || 0 }),
  };
  return fn(tx);
}
