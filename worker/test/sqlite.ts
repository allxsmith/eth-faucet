import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { D1Like, D1StatementLike } from '../src/env';

const MIGRATIONS = new URL('../migrations/', import.meta.url);

/** An in-memory SQLite database behind the D1 calls the worker uses, with every real migration applied in order. */
export function createTestDb(): { db: D1Like; raw: DatabaseSync } {
  const raw = new DatabaseSync(':memory:');
  for (const file of readdirSync(MIGRATIONS).filter(name => name.endsWith('.sql')).sort()) {
    raw.exec(readFileSync(new URL(file, MIGRATIONS), 'utf8'));
  }

  const db: D1Like = {
    prepare(sql) {
      const make = (values: unknown[]): D1StatementLike => ({
        bind: (...next) => make(next),
        run: async () => {
          const result = raw.prepare(sql).run(...(values as SQLInputValue[]));
          return { meta: { changes: Number(result.changes) } };
        },
        first: async <T>() => (raw.prepare(sql).get(...(values as SQLInputValue[])) ?? null) as T | null,
        all: async <T>() => ({ results: raw.prepare(sql).all(...(values as SQLInputValue[])) as T[] }),
      });
      return make([]);
    },
  };
  return { db, raw };
}
