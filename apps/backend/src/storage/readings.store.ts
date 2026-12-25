import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { keys, Frame, Latest, Key, Point, ChartHistory, metrics } from "@hollyweather/shared";

import { Postgres, rollup, type Sample } from "./postgres";

function location() {
  const directory = process.env.DATA_DIR || join(__dirname, "../../../../.data");
  mkdirSync(directory, { recursive: true });
  return join(directory, "readings.sqlite");
}

export class Store {
  private db: DatabaseSync;
  private insert;
  readonly latest: Latest = {};

  private flushing?: Promise<void>;
  private initialized = false;
  constructor(
    filename = location(),
    private pg?: Postgres,
  ) {
    this.db = new DatabaseSync(filename);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS samples (
        metric TEXT NOT NULL, time INTEGER NOT NULL, value REAL NOT NULL,
        PRIMARY KEY(metric, time)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS by_time ON samples(time);
    `);
    this.insert = this.db.prepare("INSERT INTO samples VALUES (?, ?, ?)");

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

  flush() {
    this.flushing ??= this.drain().finally(() => {
      this.flushing = undefined;
    });
    return this.flushing;
  }

  private async drain() {
    if (!this.pg) return;
    if (!this.initialized) {
      await this.pg.init(this.latest);
      this.initialized = true;
    }
    const pending = this.db.prepare("SELECT * FROM samples ORDER BY time LIMIT 2048");
    const ack = this.db.prepare("DELETE FROM samples WHERE metric=? AND time=?");
    while (true) {
      const rows = pending.all() as Sample[];
      if (!rows.length) return;
      await this.pg.save(rows);
      this.db.exec("BEGIN");
      try {
        for (const row of rows) ack.run(row.metric, row.time);
        this.db.exec("COMMIT");
      } catch (error) {
        this.db.exec("ROLLBACK");
        throw error;
      }
    }
  }

  private async *pages(key: Key, from: number, until: number) {
    const query = this.db.prepare(`
      SELECT time, value FROM samples
      WHERE metric = ? AND time > ? AND time <= ? ORDER BY time LIMIT 2048
    `);

    let cursor = from - 1;
    while (true) {
      const rows = this.pg ? await this.pg.page(key, cursor, until) : query.all(key, cursor, until);
      if (rows.length === 0) break;
      const chunk: Point[] = rows.map((row) => [Number(row.time), Number(row.value)]);
      yield chunk;
      cursor = chunk[chunk.length - 1][0];
      await setImmediate();
    }
  }

  async *history(from: number, until: number) {
    await this.flush();
    yield "{";
    for (const key of keys) {
      yield (key === keys[0] ? "" : ",") + JSON.stringify(key) + ":[";
      let first = true;
      for await (const chunk of this.pages(key, from, until)) {
        yield (first ? "" : ",") + JSON.stringify(chunk).slice(1, -1);
        first = false;
      }
      yield "]";
    }
    yield "}";
  }

  async *csv(from: number, until: number, only?: Key, format: "csv" | "pandas" = "csv") {
    await this.flush();
    yield format === "pandas"
      ? "received_at,device,metric,value,unit\n"
      : "\uFEFFHorodatage UTC;Capteur;Mesure;Valeur;Unité\r\n";
    for (const key of only ? [only] : keys) {
      const { device, label, unit } = metrics[key];
      for await (const chunk of this.pages(key, from, until)) {
        yield chunk
          .map(([at, v]) => {
            const timestamp = new Date(at).toISOString();
            if (format === "pandas") {
              return [timestamp, device, key, v, unit || "binary"].join(",") + "\n";
            }
            return [timestamp, device, label, String(v).replace(".", ","), unit].join(";") + "\r\n";
          })
          .join("");
      }
    }
  }

  async chart(from: number, until: number): Promise<ChartHistory> {
    await this.flush();
    const span =
      until - from <= 3600000
        ? until - from
        : this.pg
          ? await this.pg.span(from, until)
          : Number(
              this.db
                .prepare("SELECT max(time)-min(time) AS span FROM samples WHERE time BETWEEN ? AND ?")
                .get(from, until)?.span,
            );
    const step =
      span <= 3600000
        ? 0
        : span <= 86400000
          ? Math.ceil(span / 1200000) * 1000
          : Math.ceil(span / (rollup * 1000)) * rollup;
    const history: ChartHistory = { series: {}, recent: {}, step, until };
    const rows = this.pg
      ? await this.pg.chart(from, until, step)
      : this.db
          .prepare(
            `
      WITH grouped AS (
        SELECT metric, max(time) last_at, min(value) low, max(value) high, sum(value) total, count(*) n
        FROM samples WHERE time BETWEEN ? AND ? GROUP BY metric, time / ${step || 1}
      )
      SELECT grouped.*, value last_value FROM grouped JOIN samples USING(metric)
      WHERE time=last_at ORDER BY last_at`,
          )
          .all(from, until);
    for (const row of rows) {
      const key = row.metric as Key;
      const at = Number(row.last_at),
        value = Number(row.last_value);
      (history.series[key] ??= []).push(
        step ? [at, value, Number(row.low), Number(row.high), Number(row.total), Number(row.n)] : [at, value],
      );
    }
    const recent = this.pg
      ? await this.pg.recent(from, until)
      : keys.flatMap((key) =>
          this.db
            .prepare(
              "SELECT * FROM samples WHERE metric=? AND time BETWEEN ? AND ? ORDER BY time DESC LIMIT 12",
            )
            .all(key, from, until)
            .reverse(),
        );
    for (const row of recent)
      (history.recent[row.metric as Key] ??= []).push([Number(row.time), Number(row.value)]);
    return history;
  }

  async close() {
    await this.flushing?.catch(() => {});
    await this.pg?.close();
    this.db.close();
  }
}
