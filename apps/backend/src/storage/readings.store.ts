import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { keys, Frame, Latest, Key } from "@hollyweather/shared";

function location() {
  const directory = process.env.DATA_DIR || join(__dirname, "../../../../.data");
  mkdirSync(directory, { recursive: true });
  return join(directory, "readings.sqlite");
}

export class Store {
  private db: DatabaseSync;
  private insert;
  readonly latest: Latest = {};

  constructor(filename = location()) {
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS samples (
        metric TEXT NOT NULL, time INTEGER NOT NULL, value REAL NOT NULL,
        PRIMARY KEY(metric, time)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS by_time ON samples(time);
    `);
    this.insert = this.db.prepare("INSERT OR REPLACE INTO samples VALUES (?, ?, ?)");
    this.prune();
    const last = this.db.prepare(
      "SELECT time, value FROM samples WHERE metric = ? ORDER BY time DESC LIMIT 1",
    );
    for (const key of keys) {
      const row = last.get(key);
      if (row) this.latest[key] = [Number(row.time), Number(row.value)];
    }
  }

  append({ at, values }: Frame) {
    this.db.exec("BEGIN");
    try {
      for (const [k, value] of Object.entries(values)) {
        this.insert.run(k, at, value);
      }
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    for (const [k, value] of Object.entries(values)) this.latest[k as Key] = [at, value];
  }

  // Livrer les longues séries par blocs pour laisser la boucle série et SSE
  // traiter les nouvelles mesures même pendant un export de 24 heures.
  async *history(from: number, until: number) {
    const query = this.db.prepare(`
      SELECT time, value FROM samples
      WHERE metric = ? AND time > ? AND time <= ? ORDER BY time LIMIT 2048
    `);
    yield "{";
    for (const key of keys) {
      yield (key === keys[0] ? "" : ",") + JSON.stringify(key) + ":[";
      let cursor = from - 1;
      while (true) {
        const rows = query.all(key, cursor, until);
        if (rows.length === 0) break;
        const chunk = rows.map((row) => [Number(row.time), Number(row.value)]);
        yield (cursor < from ? "" : ",") + JSON.stringify(chunk).slice(1, -1);
        cursor = chunk[chunk.length - 1][0];
        await setImmediate();
      }
      yield "]";
    }
    yield "}";
  }

  prune() {
    this.db.prepare("DELETE FROM samples WHERE time < ?").run(Date.now() - 86400000);
  }

  close() {
    this.db.close();
  }
}
