import {
  Body,
  Controller,
  Get,
  Post,
  Header,
  HttpCode,
  CanActivate,
  ExecutionContext,
  UseGuards,
} from "@nestjs/common";
import { AlertsService, evaluate, status } from "./alerts.service";
import { settingsOf, subscriptionOf } from "./rules";

// Le portail Google protège l'ensemble de l'API. Les écritures et les lectures privées
// exigent aussi un en-tête non simple, sans CORS, pour refuser les formulaires tiers.
class SameOrigin implements CanActivate {
  canActivate(ctx: ExecutionContext) {
    const { headers } = ctx.switchToHttp().getRequest();
    return (
      headers["x-hollyweather"] === "1" &&
      (!headers["sec-fetch-site"] || headers["sec-fetch-site"] === "same-origin") &&
      headers["content-type"]?.split(";")[0] === "application/json"
    );
  }
}

@Controller("api/alerts")
@UseGuards(SameOrigin)
export class AlertsController {
  constructor(private readonly service: AlertsService) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  key() {
    return { publicKey: this.service.registry.keys.publicKey };
  }
  @Post("state")
  @HttpCode(200)
  state(@Body("subscription") input: unknown) {
    return status(this.service.registry.find(subscriptionOf(input)));
  }
  @Post("preview")
  @HttpCode(200)
  preview(@Body("settings") input: unknown) {
    return evaluate(settingsOf(input), Date.now());
  }
  @Post("save")
  @HttpCode(200)
  save(@Body("subscription") sub: unknown, @Body("settings") settings: unknown) {
    return this.service.save(subscriptionOf(sub), settingsOf(settings));
  }
  @Post("test")
  @HttpCode(200)
  test(@Body("subscription") input: unknown) {
    return this.service.worker.test(subscriptionOf(input));
  }
  @Post("remove")
  @HttpCode(200)
  remove(@Body("subscription") input: unknown) {
    this.service.registry.remove(subscriptionOf(input));
    return { active: false };
  }
}
