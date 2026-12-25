import { BadRequestException, Controller, Get, Query, Sse, StreamableFile } from "@nestjs/common";
import { Readable, pipeline } from "node:stream";
import { createGzip } from "node:zlib";
import { concat, map, of } from "rxjs";
import { periods, keys, type Key, type StreamEvent } from "@hollyweather/shared";
import { StationService } from "../station/station.service";

type RangeQuery = { seconds?: string; from?: string; until?: string; metric?: string };

export function range(query: RangeQuery) {
  if (query.seconds !== undefined && query.from === undefined && query.until === undefined) {
    const seconds = Number(query.seconds);
    if (!Object.values<number>(periods).includes(seconds)) throw new BadRequestException();
    const until = Date.now();
    return { from: until - seconds * 1000, until };
  }
  const from = Number(query.from),
    until = Number(query.until);
  if (
    query.seconds !== undefined ||
    !/^\d+$/.test(query.from ?? "") ||
    !/^\d+$/.test(query.until ?? "") ||
    !Number.isSafeInteger(from) ||
    !Number.isSafeInteger(until) ||
    from >= until ||
    until > Date.now() + 60000
  )
    throw new BadRequestException("Période invalide");
  return { from, until };
}

@Controller("api")
export class ReadingsController {
  constructor(private station: StationService) {}

  @Get("status")
  status() {
    return { status: this.station.status, latest: this.station.latest };
  }

  @Get("history")
  history(@Query() query: RangeQuery) {
    const { from, until } = range(query);
    const stream = Readable.from(this.station.store.history(from, until));
    return new StreamableFile(stream, { type: "application/json" });
  }

  @Get("chart")
  chart(@Query() query: RangeQuery) {
    const { from, until } = range(query);
    return this.station.store.chart(from, until);
  }

  @Get("export")
  export(@Query() query: RangeQuery & { format?: string; all?: string }) {
    const format = query.format ?? "csv";
    if (format !== "csv" && format !== "pandas") throw new BadRequestException("Format invalide");
    if (
      query.all !== undefined &&
      (query.all !== "true" ||
        query.seconds !== undefined ||
        query.from !== undefined ||
        query.until !== undefined)
    )
      throw new BadRequestException("Période invalide");
    const { from, until } = query.all ? { from: 0, until: Date.now() } : range(query);
    const metric = query.metric as Key | undefined;
    if (metric !== undefined && !keys.includes(metric)) throw new BadRequestException();
    const csv = Readable.from(this.station.store.csv(from, until, metric, format));
    const compressed = format === "pandas";
    const filename = `hollyweather-${metric ?? "all"}-${from}-${until}.csv`;
    // pipeline arrête aussi le curseur si le client annule le téléchargement.
    // Nest reçoit les erreurs via le flux renvoyé par StreamableFile.
    const stream = compressed ? pipeline(csv, createGzip({ level: 1 }), () => {}) : csv;
    return new StreamableFile(stream, {
      type: compressed ? "application/gzip" : "text/csv; charset=utf-8",
      disposition: `attachment; filename="${filename}${compressed ? ".gz" : ""}"`,
    });
  }

  @Sse("stream")
  stream() {
    const snapshot: StreamEvent = {
      type: "snapshot",
      at: Date.now(),
      latest: this.station.latest,
      status: this.station.status,
    };
    return concat(of(snapshot), this.station.events).pipe(map((data) => ({ data })));
  }
}
