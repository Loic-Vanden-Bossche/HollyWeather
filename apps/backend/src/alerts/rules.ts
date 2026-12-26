import { BadRequestException } from "@nestjs/common";
import { alertKinds, type AlertSettings, type WeatherNotice, type AlertHistory } from "@hollyweather/shared";
import type { PushSubscription } from "web-push";
import { createPublicKey } from "node:crypto";

function check(valid: unknown): asserts valid {
  if (!valid) throw new BadRequestException("Configuration des alertes invalide");
}

const label = (s: unknown) => typeof s === "string" && s.length <= 120 && !/[\u0000-\u001f\u007f]/.test(s);
export function settingsOf(input: unknown): AlertSettings {
  const s = input as AlertSettings;
  const p = s?.place;
  check(p && label(p.name) && p.name.trim() && label(p.country) && (p.region == null || label(p.region)));
  check(Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180);
  check(label(p.timezone) && p.timezone);
  try {
    new Intl.DateTimeFormat("fr", { timeZone: p.timezone });
  } catch {
    check(false);
  }
  check(
    Array.isArray(s.enabled) &&
      s.enabled.length > 0 &&
      s.enabled.length <= alertKinds.length &&
      s.enabled.every((k) => alertKinds.includes(k)),
  );
  check([15, 30, 45, 60, 90, 120].includes(s.lead) && [0.1, 0.2, 0.5, 1, 2, 5].includes(s.rainMm));
  check([2, 3, 4].includes(s.level) && [40, 50, 60, 70, 80, 90, 100, 120].includes(s.gust));
  check([25, 28, 30, 32, 35, 38, 40].includes(s.heat) && [3, 5, 6, 7, 8, 9, 10, 11].includes(s.uv));
  check(
    typeof s.quiet === "boolean" && typeof s.urgent === "boolean" && (!s.quiet || s.fromHour !== s.toHour),
  );
  check([s.fromHour, s.toHour, s.dailyHour].every((h) => Number.isInteger(h) && h >= 0 && h <= 23));
  return {
    place: {
      name: p.name,
      country: p.country,
      region: p.region ?? undefined,
      lat: p.lat,
      lon: p.lon,
      timezone: p.timezone,
    },
    enabled: [...new Set(s.enabled)],
    lead: s.lead,
    rainMm: s.rainMm,
    level: s.level,
    gust: s.gust,
    heat: s.heat,
    uv: s.uv,
    quiet: s.quiet,
    fromHour: s.fromHour,
    toHour: s.toHour,
    urgent: s.urgent,
    dailyHour: s.dailyHour,
  };
}

// Seuls les services de push des navigateurs peuvent être destinataires d'un envoi.
export function subscriptionOf(input: unknown): PushSubscription {
  const s = input as PushSubscription;
  check(typeof s?.endpoint === "string" && s.endpoint.length <= 2048 && URL.canParse(s.endpoint));
  const u = new URL(s.endpoint);
  check(u.protocol === "https:" && !u.port && !u.username && !u.password && !u.hash && u.href === s.endpoint);
  check(
    (u.hostname === "fcm.googleapis.com" && /^\/(fcm\/send|wp\/[^/]+)\/.+/.test(u.pathname)) ||
      (u.hostname === "updates.push.services.mozilla.com" && u.pathname.startsWith("/wpush/")) ||
      (u.hostname === "web.push.apple.com" && u.pathname.length > 1) ||
      (/^[a-z0-9.-]+\.notify\.windows\.com$/.test(u.hostname) &&
        u.pathname === "/w" &&
        u.searchParams.has("token")),
  );
  const keys = s.keys;
  check(
    typeof keys?.auth === "string" &&
      /^[\w-]{22}$/.test(keys.auth) &&
      typeof keys.p256dh === "string" &&
      /^[\w-]{87}$/.test(keys.p256dh),
  );
  const point = Buffer.from(keys.p256dh, "base64url");
  check(point.length === 65 && point[0] === 4);
  try {
    createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33).toString("base64url"),
      },
    });
  } catch {
    check(false);
  }
  return { endpoint: u.href, keys: { auth: keys.auth, p256dh: keys.p256dh } };
}

export function canSend(n: WeatherNotice, s: AlertSettings, history: AlertHistory[], now: number) {
  if (n.expires <= now || !s.enabled.includes(n.kind)) return false;
  if (s.quiet && !(s.urgent && n.kind === "vigilance" && (n.level ?? 0) >= 3)) {
    const h = Number(
      new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", hourCycle: "h23", timeZone: s.place.timezone })
        .formatToParts(now)
        .find((p) => p.type === "hour")!.value,
    );
    if (s.fromHour < s.toHour ? h >= s.fromHour && h < s.toHour : h >= s.fromHour || h < s.toHour)
      return false;
  }
  // Une révision de l'heure de début ne doit pas faire vibrer l'appareil à chaque calcul.
  return !history.some(
    ({ notice, sent }) =>
      notice.key === n.key ||
      (n.kind === "vigilance" &&
        notice.kind === n.kind &&
        notice.expires > Math.max(now, Number(n.key.slice(n.key.lastIndexOf(":") + 1))) &&
        notice.key.slice(0, notice.key.lastIndexOf(":")) === n.key.slice(0, n.key.lastIndexOf(":"))) ||
      (n.kind !== "vigilance" &&
        notice.kind === n.kind &&
        now - sent < (n.kind === "rain" ? 60 : 180) * 60000),
  );
}
