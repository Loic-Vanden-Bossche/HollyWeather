import { Pool } from "pg";
import { keys, type Key, type Latest } from "@hollyweather/shared";

export type Sample = { metric: Key; time: number; value: number };
export const rollup = 300000;

export class Postgres {
  private pool = new Pool({ max: 5, connectionTimeoutMillis: 5000, statement_timeout: 60000 });
  private months = new Set<number>();

  constructor() {
    this.pool.on("error", () => console.error("Connexion PostgreSQL interrompue"));
  }

  async init(latest: Latest) {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS samples (
        metric text NOT NULL, time bigint NOT NULL, value double precision NOT NULL,
        PRIMARY KEY (metric, time)
      ) PARTITION BY RANGE (time);
      CREATE INDEX IF NOT EXISTS by_time ON samples USING brin(time);
      CREATE TABLE IF NOT EXISTS summary (
        metric text NOT NULL, bucket bigint NOT NULL, last_at bigint NOT NULL,
        last_value double precision NOT NULL, low double precision NOT NULL,
        high double precision NOT NULL, total double precision NOT NULL, n bigint NOT NULL,
        PRIMARY KEY (bucket, metric)
      );
    `);
    const result = await this.pool.query(
      `
      SELECT * FROM unnest($1::text[]) k(metric)
      CROSS JOIN LATERAL (
        SELECT time, value FROM samples WHERE metric=k.metric ORDER BY time DESC LIMIT 1
      ) s`,
      [keys],
    );
    for (const row of result.rows) {
      const key = row.metric as Key;
      if ((latest[key]?.[0] ?? 0) < Number(row.time)) latest[key] = [Number(row.time), row.value];
    }
  }

  async save(rows: Sample[]) {
    for (const { time } of rows) {
      const date = new Date(time);
      const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth());
      if (this.months.has(month)) continue;
      const end = Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1);
      await this.pool.query(`CREATE TABLE IF NOT EXISTS samples_${month} PARTITION OF samples
        FOR VALUES FROM (${month}) TO (${end})`);
      this.months.add(month);
    }
    // Une reprise après coupure peut rejouer le lot. Seules les insertions effectives alimentent les statistiques.
    await this.pool.query(
      `
      WITH inserted AS (
        INSERT INTO samples SELECT * FROM jsonb_to_recordset($1)
          AS r(metric text, time bigint, value double precision)
        ON CONFLICT DO NOTHING RETURNING *
      )
      INSERT INTO summary AS s
      SELECT metric, time / ${rollup} * ${rollup}, max(time),
        (array_agg(value ORDER BY time DESC))[1], min(value), max(value), sum(value), count(*)
      FROM inserted GROUP BY 1, 2
      ON CONFLICT (bucket, metric) DO UPDATE SET
        last_at = greatest(s.last_at, excluded.last_at),
        last_value = CASE WHEN s.last_at > excluded.last_at THEN s.last_value ELSE excluded.last_value END,
        low = least(s.low, excluded.low), high = greatest(s.high, excluded.high),
        total = s.total + excluded.total, n = s.n + excluded.n`,
      [JSON.stringify(rows)],
    );
  }

  async page(key: Key, after: number, until: number) {
    const { rows } = await this.pool.query(
      "SELECT time, value FROM samples WHERE metric=$1 AND time>$2 AND time<=$3 ORDER BY time LIMIT 4096",
      [key, after, until],
    );
    return rows;
  }

  async span(from: number, until: number) {
    const {
      rows: [row],
    } = await this.pool.query(
      `
      SELECT min(bucket) AS start, max(bucket) AS finish FROM summary WHERE bucket BETWEEN $1 AND $2`,
      [from - rollup + 1, until],
    );
    return row.start === null
      ? 0
      : Math.min(until, Number(row.finish) + rollup) - Math.max(from, Number(row.start));
  }

  async chart(from: number, until: number, step: number) {
    const start = Math.ceil(from / rollup) * rollup;
    const end = Math.floor((until + 1) / rollup) * rollup;
    // Découper les bords à la milliseconde. Les tranches complètes sont déjà calculées.
    const raw = `SELECT metric, time AS last_at, value AS last_value,
      value AS low, value AS high, value AS total, 1::bigint AS n FROM samples`;
    const source =
      step < rollup || start >= end
        ? raw + " WHERE time BETWEEN $1 AND $2"
        : `${raw} WHERE time >= $1 AND time < ${start}
         UNION ALL SELECT metric,last_at,last_value,low,high,total,n FROM summary
           WHERE bucket >= ${start} AND bucket < ${end}
         UNION ALL ${raw} WHERE time >= ${end} AND time <= $2`;
    const sql =
      step === 0
        ? source + " ORDER BY last_at"
        : `
      SELECT metric, max(last_at) AS last_at, (array_agg(last_value ORDER BY last_at DESC))[1] AS last_value,
        min(low) AS low, max(high) AS high, sum(total) AS total, sum(n) AS n
      FROM (${source}) t GROUP BY metric, last_at / ${step} ORDER BY last_at`;
    return (await this.pool.query(sql, [from, until])).rows;
  }

  async recent(from: number, until: number) {
    return (
      await this.pool.query(
        `
      SELECT * FROM unnest($1::text[]) k(metric)
      CROSS JOIN LATERAL (
        SELECT time, value FROM samples WHERE metric=k.metric AND time BETWEEN $2 AND $3 ORDER BY time DESC LIMIT 12
      ) s ORDER BY time`,
        [keys, from, until],
      )
    ).rows;
  }

  close() {
    return this.pool.end();
  }
}
