import { Controller, Get, Param, Res, StreamableFile } from "@nestjs/common";
import type { ServerResponse } from "node:http";
import { AtlasService } from "./atlas.service";

@Controller("api/atlas")
export class AtlasController {
  constructor(private readonly atlas: AtlasService) {}

  @Get(":domain/:variable")
  async grid(
    @Param("domain") domain: string,
    @Param("variable") variable: string,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { meta, bytes, expires } = await this.atlas.grid(domain, variable);
    const age = Math.max(0, Math.floor((expires - Date.now()) / 1000));
    response.setHeader("X-Atlas-Grid", JSON.stringify(meta));
    response.setHeader("Content-Encoding", "gzip");
    response.setHeader("Cache-Control", "private, max-age=" + age + ", no-transform");
    return new StreamableFile(bytes, { type: "application/octet-stream", length: bytes.length });
  }
}
