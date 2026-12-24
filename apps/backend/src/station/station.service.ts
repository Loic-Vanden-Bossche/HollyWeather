import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { readFileSync } from "node:fs";
import { connect } from "mqtt";
import { Subject } from "rxjs";
import { SerialPort, ReadlineParser } from "serialport";
import type { Status, StreamEvent, Values } from "@hollyweather/shared";
import { Store } from "../storage/readings.store";
import { parseLine } from "./serial.parser";
import { parseMqtt, mqttPrefix } from "./mqtt.parser";

@Injectable()
export class StationService implements OnModuleInit, OnModuleDestroy {
  readonly store = new Store();
  readonly events = new Subject<StreamEvent>();
  readonly status: Status = {
    port: process.env.MQTT_URL ? "Wi-Fi · MQTT" : process.env.SERIAL_PORT || "COM5",
    open: false,
    last: null,
    since: null,
  };
  private cleanup?: () => void;
  private timers: NodeJS.Timeout[] = [];

  onModuleInit() {
    this.timers.push(
      setInterval(() => this.publishStatus(), 5000),
      setInterval(() => this.store.prune(), 300000),
    );
    if (process.env.MQTT_URL) this.startMqtt(process.env.MQTT_URL);
    else this.startSerial();
  }

  private publishStatus() {
    this.events.next({ type: "status", at: Date.now(), status: { ...this.status } });
  }

  private setOnline(open: boolean) {
    if (open === this.status.open) return;
    this.status.open = open;
    this.status.since = open ? Date.now() : null;
    if (open) this.status.last = null;
    this.publishStatus();
  }

  private ingest(values: Values) {
    const frame = { at: Date.now(), values };
    this.store.append(frame);
    this.status.last = frame.at;
    this.events.next({ type: "sample", frame });
  }

  private startMqtt(url: string) {
    const client = connect(url, {
      username: process.env.MQTT_USERNAME,
      password: process.env.MQTT_PASSWORD,
      ca: process.env.MQTT_CA_FILE ? readFileSync(process.env.MQTT_CA_FILE) : undefined,
      reconnectPeriod: 1500,
    });
    client.on("connect", () => client.subscribe(mqttPrefix + "/#"));
    client.on("close", () => this.setOnline(false));
    client.on("error", () => this.setOnline(false));
    client.on("message", (topic, body, packet) => {
      if (topic === mqttPrefix + "/status") {
        this.setOnline(body.toString() === "online");
        return;
      }
      const values = parseMqtt(topic, body.toString(), packet.retain);
      if (this.status.open && values) this.ingest(values);
    });
    this.cleanup = () => client.end(true);
  }

  private startSerial() {
    const port = new SerialPort({ path: this.status.port, baudRate: 115200, autoOpen: false });
    port.on("open", () => {
      port.set({ dtr: false, rts: false });
      this.setOnline(true);
    });
    port.on("close", () => this.setOnline(false));
    port.on("error", () => {
      if (port.isOpen) port.close();
    });
    port.pipe(new ReadlineParser({ delimiter: "\n" })).on("data", (line: string) => {
      const values = parseLine(line);
      if (values) this.ingest(values);
    });
    const connect = () => {
      if (!port.isOpen && !port.opening)
        port.open(() => {
          /* nouvelle tentative automatique */
        });
    };
    connect();
    this.timers.push(setInterval(connect, 2000));
    this.cleanup = () => {
      if (port.isOpen) port.close();
    };
  }

  onModuleDestroy() {
    this.timers.forEach(clearInterval);
    this.events.complete();
    this.cleanup?.();
    this.store.close();
  }
}
