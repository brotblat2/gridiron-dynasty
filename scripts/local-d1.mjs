import { readdir, readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';

export async function createLocalD1() {
  const database = new DatabaseSync(':memory:');
  const migrations = new URL('../drizzle/', import.meta.url);
  for (const file of (await readdir(migrations)).filter(name => name.endsWith('.sql')).sort()) {
    database.exec(await readFile(new URL(file, migrations), 'utf8'));
  }

  function prepare(query) {
    const statement = database.prepare(query);
    const bind = (...args) => ({
      first: () => statement.get(...args) ?? null,
      run: () => {
        const result = statement.run(...args);
        return { success: true, meta: { changes: result.changes } };
      },
    });
    return { bind, ...bind() };
  }

  function batch(statements) {
    database.exec('BEGIN');
    try {
      const results = statements.map(statement => statement.run());
      database.exec('COMMIT');
      return results;
    } catch (error) {
      database.exec('ROLLBACK');
      throw error;
    }
  }

  return { prepare, batch };
}
