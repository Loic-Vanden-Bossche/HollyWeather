import { Module } from "@nestjs/common";
import { ReadingsController } from "./api/readings.controller";
import { StationService } from "./station/station.service";

@Module({ controllers: [ReadingsController], providers: [StationService] })
export class AppModule {}
