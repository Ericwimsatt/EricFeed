import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';

export function localStorage(root = '.ericfeed') {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(resolve(root, 'library.sqlite'));
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS local_schema (name TEXT PRIMARY KEY)');
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const name of ['0001_article_library.sql', '0002_reader.sql']) {
      if (db.prepare('SELECT 1 FROM local_schema WHERE name=?').get(name)) continue;
      db.exec(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'));
      db.prepare('INSERT INTO local_schema VALUES (?)').run(name);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  const copyRoot = resolve(root, 'copies');
  function path(key) {
    const file = resolve(copyRoot, key);
    if (!file.startsWith(copyRoot + sep)) throw new Error('Invalid object key');
    return file;
  }
  return {
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        function bind(...args) {
          return {
            first: async () => statement.get(...args) ?? null,
            all: async () => ({ results: statement.all(...args) }),
            execute: () => statement.run(...args),
            run: async () => statement.run(...args),
          };
        }
        return { bind, ...bind() };
      },
      async batch(statements) {
        db.exec('BEGIN IMMEDIATE');
        try {
          const results = statements.map(statement => statement.execute());
          db.exec('COMMIT');
          return results;
        } catch (error) {
          db.exec('ROLLBACK');
          throw error;
        }
      },
    },
    COPIES: {
      async put(key, data, { httpMetadata }) {
        const file = path(key);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, data);
        await writeFile(file + '.type', httpMetadata.contentType);
      },
      async get(key) {
        const file = path(key);
        try {
          const [bytes, contentType] = await Promise.all([readFile(file), readFile(file + '.type', 'utf8')]);
          return { json: async () => JSON.parse(bytes.toString()), body: bytes, httpMetadata: { contentType } };
        } catch (error) {
          if (error.code === 'ENOENT') return null;
          throw error;
        }
      },
      async delete(keys) {
        for (const key of Array.isArray(keys) ? keys : [keys]) {
          await rm(path(key), { force: true });
          await rm(path(key) + '.type', { force: true });
        }
      },
    },
  };
}

export async function initProfile(env, subject = 'local-reader') {
  await env.DB.prepare('INSERT OR IGNORE INTO profiles (id,google_subject,created_at) VALUES (?,?,?)')
    .bind('owner', subject, Date.now()).run();
}
