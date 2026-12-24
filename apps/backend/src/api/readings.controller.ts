import { BadRequestException, Controller, Get, Query, Sse, StreamableFile } from "@nestjs/common";
import { Readable } from "node:stream";
import { concat, map, of } from "rxjs";
import { periods, type StreamEvent } from "@hollyweather/shared";
import { StationService } from "../station/station.service";

@Controller("api")
export class ReadingsController {
  constructor(private station: StationService) {}

  @Get("status")
  status() {
    return { status: this.station.status, latest: this.station.store.latest };
  }

  @Get("history")
  history(@Query("seconds") seconds: string) {
    const duration = Number(seconds);
    if (!Object.values<number>(periods).includes(duration)) throw new BadRequestException();
    const now = Date.now();
    const stream = Readable.from(this.station.store.history(now - duration * 1000, now));
    return new StreamableFile(stream, { type: "application/json" });
  }

  @Sse("stream")
  stream() {
    const snapshot: StreamEvent = {
      type: "snapshot",
      at: Date.now(),
      latest: this.station.store.latest,
      status: this.station.status,
    };
    return concat(of(snapshot), this.station.events).pipe(map((data) => ({ data })));
  }
}
