import { Module } from "@nestjs/common";
import { AtlasController } from "./api/atlas.controller";
import { AtlasService } from "./api/atlas.service";
import { ReadingsController } from "./api/readings.controller";
import { StationService } from "./station/station.service";
import { AlertsController } from "./alerts/alerts.controller";
import { AlertsService } from "./alerts/alerts.service";

@Module({
  controllers: [ReadingsController, AlertsController, AtlasController],
  providers: [StationService, AlertsService, AtlasService],
})
export class AppModule {}
