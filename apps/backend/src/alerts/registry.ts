import { DatabaseSync } from "node:sqlite";
import { mkdirSync, chmodSync } from "node:fs";
import { join } from "node:path";
import { ConflictException, HttpException } from "@nestjs/common";
import { generateVAPIDKeys, type VapidKeys, type PushSubscription } from "web-push";
import type { AlertSettings, AlertHistory, AlertCheck } from "@hollyweather/shared";

export type Device = {
  subscription: PushSubscription;
  settings: AlertSettings;
  history: AlertHistory[];
  check?: AlertCheck;
  failed?: number;
  lastTest?: number;
};
function path() {
  const dir = process.env.DATA_DIR || join(__dirname, "../../../../.data");
  mkdirSync(dir, { recursive: true });
  return join(dir, "alerts.sqlite");
}

// La même instance que la station, avec un fichier séparé sur le volume persistant.
// Ne jamais inclure les abonnements ni les clés dans les exports des mesures.
export class Registry {
  private readonly db: DatabaseSync;
  readonly keys: VapidKeys;
  constructor(file = path()) {
    this.db = new DatabaseSync(file);
    if (file !== ":memory:") chmodSync(file, 0o600);
    this.db.exec(`
     PRAGMA secure_delete=ON;
     CREATE TABLE IF NOT EXISTS identity (id INTEGER PRIMARY KEY,keys TEXT NOT NULL);
     CREATE TABLE IF NOT EXISTS devices (endpoint TEXT PRIMARY KEY, data TEXT NOT NULL);
   `);
    const saved = this.db.prepare("SELECT keys FROM identity WHERE id=1").get();
    this.keys = saved ? JSON.parse(String(saved.keys)) : generateVAPIDKeys();
    if (!saved) this.db.prepare("INSERT INTO identity VALUES (1,?)").run(JSON.stringify(this.keys));
  }
  list(): Device[] {
    return this.db
      .prepare("SELECT data FROM devices")
      .all()
      .map((row) => JSON.parse(String(row.data)));
  }
  find(sub: PushSubscription): Device | undefined {
    const row = this.db.prepare("SELECT data FROM devices WHERE endpoint=?").get(sub.endpoint);
    if (!row) return;
    const device: Device = JSON.parse(String(row.data));
    const keys = device.subscription.keys;
    if (keys.auth !== sub.keys.auth || keys.p256dh !== sub.keys.p256dh) throw new ConflictException();
    return device;
  }
  register(subscription: PushSubscription, settings: AlertSettings) {
    const old = this.find(subscription);
    if (!old && this.list().length >= 20) throw new HttpException("Trop d’appareils", 429);
    const p = old?.settings.place;
    const same = p?.lat === settings.place.lat && p.lon === settings.place.lon;
    const device: Device = {
      subscription,
      settings,
      history: same ? old!.history : [],
      lastTest: old?.lastTest,
      failed: old?.failed,
    };
    this.write(device);
    return device;
  }
  write(device: Device) {
    this.db
      .prepare("INSERT OR REPLACE INTO devices VALUES(?,?)")
      .run(device.subscription.endpoint, JSON.stringify(device));
  }
  remove(subscription: PushSubscription) {
    if (this.find(subscription))
      this.db.prepare("DELETE FROM devices WHERE endpoint=?").run(subscription.endpoint);
  }
  close() {
    this.db.close();
  }
}
