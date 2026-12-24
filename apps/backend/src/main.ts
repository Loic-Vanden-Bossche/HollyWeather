import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { NestExpressApplication } from "@nestjs/platform-express";
import { join } from "node:path";
import { AppModule } from "./app.module";

async function start() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  app.useStaticAssets(join(__dirname, "../../frontend/out"));
  app.enableShutdownHooks();
  await app.listen(Number(process.env.API_PORT || 3000), process.env.API_HOST || "127.0.0.1");
}
void start();
