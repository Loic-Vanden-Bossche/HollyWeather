import { Injectable, OnModuleDestroy, OnModuleInit, HttpException, NotFoundException } from "@nestjs/common";
import type { AlertSettings, WeatherNotice, AlertCheck } from "@hollyweather/shared";
import { sendNotification, type PushSubscription, type VapidKeys } from "web-push";
import { forecast } from "./forecast";
import { vigilance } from "./vigilance";
import { canSend } from "./rules";
import { Registry, type Device } from "./registry";

export async function evaluate(settings: AlertSettings, at: number) {
  const weather = settings.enabled.some((k) => k !== "vigilance");
  const official = settings.enabled.includes("vigilance");
  const [model, warnings] = await Promise.allSettled([
    weather ? forecast(settings, at) : [],
    official ? vigilance(settings, at) : [],
  ]);
  const check: AlertCheck = {
    at,
    forecast: !weather ? "off" : model.status === "rejected" ? "error" : "ok",
    vigilance: !official
      ? "off"
      : warnings.status === "rejected"
        ? "error"
        : warnings.value === null
          ? "unsupported"
          : "ok",
  };
  const notices: WeatherNotice[] = [
    ...(warnings.status === "fulfilled" ? (warnings.value ?? []) : []),
    ...(model.status === "fulfilled" ? model.value : []),
  ];
  return { check, notices: notices.filter((n) => n.expires > at && settings.enabled.includes(n.kind)) };
}

export async function sendPush(
  sub: PushSubscription,
  keys: VapidKeys,
  place: string,
  notice?: WeatherNotice,
) {
  const critical = (notice?.level ?? 0) >= 3;
  const ttl = notice
    ? Math.max(1, Math.min(critical ? 3600 : 900, Math.floor((notice.expires - Date.now()) / 1000)))
    : 120;
  const payload = notice
    ? {
        title: notice.title + " · " + place,
        body: notice.body,
        tag: notice.key,
        kind: notice.kind,
        expires: notice.expires,
      }
    : {
        title: "HollyWeather · Test",
        body: "Les notifications sont actives pour " + place + ".",
        tag: "test",
        kind: "test",
      };
  await sendNotification(sub, JSON.stringify(payload), {
    vapidDetails: { ...keys, subject: "https://hollyweather.chbrx.com/" },
    TTL: ttl,
    timeout: 10000,
    urgency: critical || notice?.kind === "rain" || notice?.kind === "storm" ? "high" : "normal",
  });
}

export function status(device?: Device) {
  if (!device) return { active: false };
  const { settings, history, check, failed } = device;
  return { active: true, settings, history, check, failed };
}

// Un seul ordonnanceur par volume. Une désactivation ou un changement de ville invalide le calcul en cours.
export class Scheduler {
  private running = new Set<string>();
  private pending = new Set<string>();
  private stopped = false;
  constructor(
    readonly registry: Registry,
    private readonly check = evaluate,
    private readonly push = sendPush,
  ) {}

  stop() {
    this.stopped = true;
  }
  async tick() {
    await Promise.all(this.registry.list().map((d) => this.refresh(d)));
  }
  async refresh(device: Device, settingsChanged = false) {
    const sub = device.subscription;
    if (this.stopped) return;
    if (this.running.has(sub.endpoint)) {
      if (settingsChanged) this.pending.add(sub.endpoint);
      return;
    }
    this.running.add(sub.endpoint);
    try {
      const { check, notices } = await this.check(device.settings, Date.now());
      const current = () => (this.stopped ? undefined : this.registry.find(sub));
      let d = current();
      if (!d || JSON.stringify(d.settings) !== JSON.stringify(device.settings)) return;
      d.check = check;
      this.registry.write(d);
      for (const n of notices) {
        d = current();
        if (!d || JSON.stringify(d.settings) !== JSON.stringify(device.settings)) return;
        if (!canSend(n, d.settings, d.history, Date.now())) continue;
        if (!(await this.deliver(d, n))) break;
      }
    } finally {
      this.running.delete(sub.endpoint);
      if (this.pending.delete(sub.endpoint) && !this.stopped) {
        const latest = this.registry.find(sub);
        if (latest) await this.refresh(latest);
      }
    }
  }

  private async deliver(d: Device, n?: WeatherNotice) {
    const sub = d.subscription;
    try {
      await this.push(sub, this.registry.keys, d.settings.place.name, n);
    } catch (error) {
      if (this.stopped) return false;
      const code = (error as { statusCode?: number })?.statusCode;
      if (code === 404 || code === 410) {
        this.registry.remove(sub);
        return false;
      }
      const current = this.registry.find(sub);
      if (current) this.registry.write({ ...current, failed: Date.now() });
      return false;
    }
    if (this.stopped) return false;
    const current = this.registry.find(sub);
    if (!current) return false;
    if (
      n &&
      d.settings.place.lat === current.settings.place.lat &&
      d.settings.place.lon === current.settings.place.lon
    ) {
      current.history.unshift({ sent: Date.now(), notice: n });
      current.history.length = Math.min(60, current.history.length);
    }
    this.registry.write({ ...current, failed: undefined });
    return true;
  }

  async test(sub: PushSubscription) {
    const device = this.registry.find(sub);
    if (!device) throw new NotFoundException();
    if (Date.now() - (device.lastTest ?? 0) < 30000)
      throw new HttpException("Patiente 30 secondes entre deux essais.", 429);
    device.lastTest = Date.now();
    this.registry.write(device);
    if (!(await this.deliver(device)))
      throw new HttpException("Envoi différé", this.registry.find(sub) ? 503 : 410);
    return { ok: true };
  }
}

@Injectable()
export class AlertsService implements OnModuleInit, OnModuleDestroy {
  readonly registry = new Registry();
  readonly worker = new Scheduler(this.registry);
  private timer?: NodeJS.Timeout;
  onModuleInit() {
    const tick = () => this.worker.tick().catch(() => console.warn("Contrôle des alertes différé"));
    void tick();
    this.timer = setInterval(tick, 5 * 60000);
  }
  save(sub: PushSubscription, settings: AlertSettings) {
    const device = this.registry.register(sub, settings);
    void this.worker.refresh(device, true).catch(() => console.warn("Contrôle des alertes différé"));
    return status(device);
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.worker.stop();
    this.registry.close();
  }
}
