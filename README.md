<h1 align="center">
  <img src="apps/frontend/app/icon.svg" width="56" alt=""><br>
  HollyWeather
</h1>

<p align="center">
  <strong>A self-hosted dashboard for your indoor environment.</strong><br>
  See air quality, temperature, humidity, pressure, light, sound levels, and presence from one ESP32-S3 station.
</p>

<p align="center">
  <code>ESP32-S3 + ESPHome</code> · <code>Wi-Fi / USB</code> · <code>MQTT + SSE</code> · <code>Yarn Berry</code>
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="#dashboard-tour">Dashboard tour</a> ·
  <a href="#sensors-and-wiring">Sensors and wiring</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#development">Development</a>
</p>

[![HollyWeather dashboard with live readings and charts](docs/screenshots/dashboard.webp)](docs/screenshots/dashboard.webp)

<small>The screenshot shows the current French interface with readings from the station.</small>

## Dashboard tour

- **Overview** shows the current room conditions, radar status, and nine live Canvas 2D charts with a synchronized time cursor. The bottom row tracks temperature and relative humidity from ALPSTUGA and air pressure from the BMP280. Choose a particulate size or sound metric, expand a chart, or change the time window.
- **Sensors** lists all 19 measurement and state channels, grouped by source. The overview uses ALPSTUGA for room temperature and humidity. The AHT20 keeps its own history for comparison.
- **History** lets you choose a rolling window from one minute to a year or set exact local dates and times with the calendar button. Fixed ranges stay in place as new data arrives. Select **Direct** to resume the last five minutes. Long charts show the last value in each interval. Statistics and UTC CSV exports include every reading in the selected range.

The [Canvas 2D renderer](apps/frontend/src/dashboard/plot) uses the station clock and raw samples for windows up to 24 hours. Longer ranges combine the last reading per bucket with the most recent raw samples at the live edge. Hover or drag across a chart to inspect readings. In a detail view, focus the chart and use the arrow keys, Home, End or Escape.

Live curves and their numeric readouts play about one sampling interval behind the station. Each sensor uses its recent median cadence so the marker can travel smoothly between two measured values. Radar states change immediately. Tooltips, statistics, saved readings and exports retain the original data. Disable **Animer les courbes** in settings or enable reduced motion on your device to see the latest values immediately.

### Export to pandas

Choose a period, open **Exporter les relevés** with the download icon, and select **pandas · CSV.gz**. You can export the chart window or the full history for one metric or all channels. Download the [starter notebook](apps/frontend/public/hollyweather-pandas.ipynb) from the same dialog. Keep both files together and run the notebook with pandas and matplotlib installed.

```python
import pandas as pd
from pathlib import Path

path = max(Path.cwd().glob("hollyweather-*.csv.gz"), key=lambda p: p.stat().st_mtime)
df = pd.read_csv(path, parse_dates=["received_at"], float_precision="round_trip")
```

Each row contains the server reception time in UTC, the device, a stable [metric key](packages/shared/src/metrics.ts), the numeric value and its unit. Binary state reports use `0` and `1` with unit `binary`. Rows are ordered by metric and then time. The notebook processes large downloads in chunks.

## Quick start

Run the dashboard on the computer connected to the station. You’ll need Git, **Node.js 24 with Corepack**, and an ESP32-S3 running the [station firmware](firmware/station.yaml). For USB collection, use the board’s **COM** port and close any serial monitor that already has it open.

```powershell
git clone https://github.com/Loic-Vanden-Bossche/HollyWeather.git
cd HollyWeather
corepack yarn install --immutable
corepack yarn build
corepack yarn start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The default serial port is `COM5` at 115,200 baud. Set `$env:SERIAL_PORT = 'COM7'` before starting if Windows assigned a different port. Set `API_PORT` to change the HTTP port.

Keep the backend running to collect readings while the browser is closed. The local database lives at `.data/readings.sqlite` and keeps readings indefinitely in standalone mode. Setting `PGHOST` enables PostgreSQL and drains the SQLite queue into it. Back up the local database before switching modes. After the first build, `corepack yarn start` is enough to start it again.

## Sensors and wiring

[![English HollyWeather wiring diagram with power rails and pin assignments](docs/hollyweather-wiring.svg)](docs/hollyweather-wiring.svg)

[English wiring diagram (SVG)](docs/hollyweather-wiring.svg) · [French wiring diagram (SVG)](docs/hollyweather-cablage.svg) · [Firmware setup guide (French)](firmware/README.md)

| Sensor | Measurements | Firmware cadence |
| --- | --- | --- |
| [AHT20](docs/aht20-bmp280.md) | Temperature and relative humidity | 15 s |
| [BMP280](docs/aht20-bmp280.md) | Atmospheric pressure | 15 s |
| [BH1750](docs/bh1750.md) | Illuminance in lux | 5 s |
| [SGP41](docs/sgp41.md) | VOC and NOₓ indices | 15 s |
| [INMP441](docs/microphone-i2s.md) | RMS and peak sound levels in dBFS | 2 s |
| [LD2410C](docs/radar-ld2410c.md) | Presence, movement, stationary target, and distance | States on change, distance about every second when a target is present |
| [IKEA ALPSTUGA / SEN63C](docs/alpstuga-repiquage.svg) | CO₂, PM1, PM2.5, PM4, PM10, temperature, and relative humidity | About 10 s |

The microphone processes audio on the ESP32 and publishes RMS and peak values only. Readings are relative digital levels in dBFS. The ALPSTUGA readings come from a passive tap on the SEN63C ribbon cable.

The station firmware uses the SEN63C temperature and humidity for SGP41 compensation. If updates stop for 30 seconds, ESPHome uses its default compensation values until readings resume. Radar distance is shown only for a current detection with a recent positive reading. Older exports may contain distances recorded without a target. Raw history has been preserved.

## Deployment

The [deployed dashboard](https://hollyweather.chbrx.com) requires an authorized Google account. The ESP32 publishes readings over Wi-Fi to an authenticated Mosquitto broker on the LAN using MQTT over TLS. NestJS queues incoming samples on disk, writes them to monthly PostgreSQL partitions and sends new readings to the browser over Server-Sent Events.

The archive job checks the UTC daily files every hour and writes new or updated Parquet files with Zstandard compression and SHA-256 manifests to a second disk. Timestamps record server reception. A Wi-Fi outage can leave gaps.

The [Terraform and Kubernetes guide (French)](infra/README.md) covers the pinned Docker image, nginx ingress, TLS, Google sign-in, and broker configuration. For Wi-Fi collection, use [the MQTT-enabled firmware](firmware/station-wifi.yaml). The USB cable can supply power while the station sends readings over Wi-Fi.

## Development

The application uses Yarn Berry 4.19.0. Run the following commands at the repository root.

| Task | Command |
| --- | --- |
| Install from the lockfile | `corepack yarn install --immutable` |
| Run the frontend and backend in watch mode | `corepack yarn dev` |
| Build all workspaces | `corepack yarn build` |
| Check TypeScript | `corepack yarn typecheck` |
| Test chart time projection, gaps and peak preservation | `node --test apps/frontend/tests/series.test.mjs` |
| Test serial decoding and SQLite history | `corepack yarn test` |
| Format the source | `corepack yarn format` |

The [development dashboard](http://127.0.0.1:3001) proxies `/api` to NestJS. If the production server is already running locally, stop it before starting a dev backend on the same port or serial device.

| Location | Role |
| --- | --- |
| [apps/frontend](apps/frontend) | Next.js routes, dashboard views, and the shared Canvas 2D renderer |
| [apps/backend](apps/backend) | NestJS API, serial and MQTT ingestion, SQLite, and PostgreSQL |
| [packages/shared](packages/shared) | Sensor definitions, units, and telemetry types |
| [firmware](firmware) | ESPHome configuration and the ALPSTUGA component |
| [infra](infra) | Terraform for Kubernetes, MQTT, and authentication |

<details>
<summary>HTTP API</summary>

| GET route | Response |
| --- | --- |
| `/api/status` | Connection state and the latest value for each channel |
| `/api/history?seconds=300` | Time series as pairs of Unix timestamps in milliseconds and readings. Use a [preset](packages/shared/src/telemetry.ts) in seconds or replace `seconds` with inclusive `from` and `until` epoch milliseconds on all three history routes. |
| `/api/chart?seconds=604800` | Chart series, bucket size in milliseconds, and the 12 most recent raw readings per metric |
| `/api/export?seconds=86400&metric=co2` | Streaming CSV. Omit `metric` to include all channels. |
| `/api/export?format=pandas&all=true` | Gzip-compressed CSV for pandas. Replace `all=true` with `seconds` or `from` and `until` for a time window. Optionally select a single `metric`. |
| `/api/stream` | Initial snapshot followed by live readings and connection updates over SSE |

</details>

## Credits

The ALPSTUGA component adapts [tuct/alpstuga-esphome](https://github.com/tuct/alpstuga-esphome) for passive listening on the ESP32-S3. [Component license](firmware/components/star_injector/LICENSE)

The dashboard panorama was generated with Imagegen. [Image and prompt](docs/visuel.md)
