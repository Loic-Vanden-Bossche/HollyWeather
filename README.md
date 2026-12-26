<h1 align="center">
  <img src="apps/frontend/app/icon.svg" width="56" alt=""><br>
  HollyWeather
</h1>

<p align="center">
  <strong>Local weather and live indoor conditions on one screen.</strong><br>
  Explore forecasts and precipitation radar alongside measurements from an ESP32-S3 station.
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

<small>The screenshot shows the original indoor view. Live sensor charts are now below the weather panels.</small>

## Dashboard tour

- **Local weather** opens on Conflans-Sainte-Honorine. Select the city to search by name or postal code. Inspect hourly trends for 24, 48 or 72 hours or choose a day. The 14-day outlook includes a daily breakdown. The separate precipitation chart covers the next six hours in 15-minute steps.
- **Indoor conditions** stay tied to the physical station when you switch cities. Select the room name to jump to nine live Canvas 2D charts with a synchronized time cursor. The bottom row tracks temperature and relative humidity from ALPSTUGA and air pressure from the BMP280. Choose a particulate size or sound metric, expand a chart, or change the time window.
- **Sensors** lists all 19 measurement and state channels, grouped by source. The overview uses ALPSTUGA for room temperature and humidity. The AHT20 keeps its own history for comparison.
- **Visual thresholds** appear on the indoor charts when a reading approaches the configured upper limit (amber) or reaches it (red). The dashed line marks the limit. The chart checks the maximum for the visible period, including peaks in aggregated data. The room and sensor lists highlight only fresh readings. In **Réglages**, choose **Toujours afficher les seuils** to keep the lines visible, edit individual values, or clear a value to turn it off. Settings stay in this browser.
- **History** lets you choose a rolling window from one minute to a year or set exact local dates and times with the calendar button. Fixed ranges stay in place as new data arrives. Select **Direct** to resume the last five minutes. Long charts show the last value in each interval. Statistics and UTC CSV exports include every reading in the selected range.

The [Canvas 2D renderer](apps/frontend/src/dashboard/plot) uses the station clock and raw samples for windows up to 24 hours. Longer ranges combine the last reading per bucket with the most recent raw samples at the live edge. Hover or drag across a chart to inspect readings. In a detail view, focus the chart and use the arrow keys, Home, End or Escape.

The [13 initial thresholds](apps/frontend/src/dashboard/thresholds.ts) are adjustable display preferences. Set your own limits for illuminance, pressure and radar distance if needed. Binary presence states have no upper limit. The CO₂ marker is a [ventilation reference](https://www.inrs.fr/dam/inrs/CataloguePapier/HST/TI-NT-92.pdf). The PM2.5 and PM10 markers flag individual peaks, whereas the [WHO air quality guidelines](https://www.who.int/publications/i/item/9789240034228) use 24-hour and annual averages. Microphone levels are digital dBFS and gas indices are relative. These indicators do not assess health risk or trigger push notifications.

Live curves and their numeric readouts play about one sampling interval behind the station. Each sensor uses its recent median cadence so the marker can travel smoothly between two measured values. Presence states change immediately. Tooltips, statistics, saved readings and exports retain the original data. Disable **Animer les courbes et la météo** in settings or enable reduced motion on your device to see the latest values immediately.

### Station display

Select **Mode station** for full screen. Press Escape to return to the dashboard. For a dedicated display, open [the station URL](https://hollyweather.chbrx.com/?mode=station) with an authenticated browser profile. Launch Chromium in kiosk mode to hide browser controls at startup. The dedicated URL disables page interactions and scrolling. Open the regular URL to change settings. The display always shows the latest five minutes of indoor measurements and adapts to portrait and landscape screens.

### Weather sources

The browser requests model estimates from [Open-Meteo](https://open-meteo.com/en/docs) every 15 minutes. [CAMS ENSEMBLE via Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) supplies outdoor air quality, with seasonal pollen data where available. [GeoNames](https://www.geonames.org/) powers location search. The browser remembers the selected city and caches up to three recent forecasts for up to 24 hours. An outdated forecast shows its last update time. Only station measurements enter the sensor archive and CSV exports.

The map uses [OpenStreetMap](https://www.openstreetmap.org/copyright) and [RainViewer](https://www.rainviewer.com/api/weather-maps-api.html). It replays observed radar frames from the past two hours. Check the timestamp when comparing them to the forecast. Weather services receive the requested place or map area directly from the browser. The display does not send indoor readings to these services.

Open **Radar 3D** to enlarge the dashboard map. The same map stays mounted, keeping the camera, selected layers, probe and playback position. Pick a scale, use **Survol** to orbit the scene, or click the map to inspect a point. The **Carte** tab controls terrain, buildings, labels, roads, borders, distance rings and the optional 2024 satellite mosaic. Station mode shows this map without controls. Devices without WebGL 2 can display a 2D precipitation radar.

The **Couches** tab combines observed radar, wind at 10 m and one of 48 model layers. The time slider moves the radar only. Panning, rotating and zooming keep model samples at the same geographic coordinates. During a layer change, the last frame stays visible while new tiles load. Wind trails follow geographically anchored vectors with a stylized animation speed. Read the probe for wind speed and direction.

The server reads selected variables from [Open-Meteo spatial files](https://github.com/open-meteo/open-data) using HTTP byte ranges. The browser samples those grids at Web Mercator pixel centers. Where available, Météo-France AROME takes priority over ARPÈGE and CAMS Europe over CAMS Global, independently of zoom. The probe identifies the model, grid spacing and valid time. The 15-minute precipitation, rain and snow maps use [AROME HD](https://open-meteo.com/en/docs/meteofrance-api) within its coverage. Other global layers use GFS or ECMWF IFS.

CAMS Global publishes some pollutants at three-hour intervals. The server selects the closest available forecast time for each variable within three hours. When valid times differ, the legend shows both times. Each domain can load independently, so a failed global request still leaves European coverage available. A model value may differ from the forecast card when the point API uses a different resolution.

**Estimation régionale** marks fields sampled on nested grids centered on the selected city. This also serves as a fallback if all native domains fail. For these layers **Modèle au point** uses a separate Open-Meteo query at the selected coordinates. **Grille interpolée** marks the estimate while that query loads or if it fails. Select another city to move the estimation area. Zooming in cannot resolve street-level differences. Missing values and gaps in radar coverage do not imply dry conditions.

The 3D view uses [MapLibre GL JS](https://maplibre.org/), [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/) and [Mapzen elevation data](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The optional [EOxCloudless](https://cloudless.eox.at/) basemap by [EOX IT Services GmbH](https://eox.at/) contains modified Copernicus Sentinel data from 2024 and is served by [EOX::Maps](https://maps.eox.at/) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

### Install the app and get alerts

Open [Notifications météo](https://hollyweather.chbrx.com/?alerts=1) using the bell in the header. Choose **Installer HollyWeather** in a compatible browser. On iPhone or iPad, use Safari’s Share menu, choose **Add to Home Screen**, and open the installed app before enabling [Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/). If the network goes down, the offline screen shows the last outdoor forecast for the selected place, up to 24 hours old. It displays the retrieval time and keeps private station data out of the service worker cache.

Select **Activer les notifications** on each device and grant permission, then choose **Envoyer un test**. Each installation monitors one saved place. Looking up another city on the dashboard does not move your alerts. Use the bell to switch them to that city and save. **Suivi** shows the current checks and up to 60 recent sends for the monitored place. A send records acceptance by the push service. Delivery depends on the device, network and OS settings.

- The server checks [Open-Meteo](https://open-meteo.com/en/docs) every five minutes for rain, thunderstorms, snow, gusts, frost, heat and UV. Choose a look-ahead window from 15 minutes to two hours. Rain uses the forecast accumulation over each 15-minute interval. An interval can already be in progress. These are forecasts with uncertain timing.
- [Météo-France](https://vigilance.meteofrance.fr/) provides departmental warnings for metropolitan France for today and tomorrow. They use the [public vigilance feed](https://www.data.gouv.fr/datasets/vigilance-meteorologique) independently of the forecast window. The feed and push delivery can lag. Consult official warnings directly for safety decisions.
- Schedule a daily summary and quiet hours in the monitored city's local time. Selected orange and red warnings can bypass quiet hours. **Désactiver** removes this device's server subscription and send history.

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

The [deployed dashboard](https://hollyweather.chbrx.com) requires an authorized Google account. The HollyWeather portal takes you to Google to sign in and returns you to the requested view. Each successful background renewal extends the session by 90 days. You can sign out from **Réglages → Se déconnecter**.

The ESP32 publishes readings over Wi-Fi to an authenticated Mosquitto broker on the LAN using MQTT over TLS. NestJS queues incoming samples on disk, writes them to monthly PostgreSQL partitions and sends new readings to the browser over Server-Sent Events.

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
| Test charts, weather data and local times | `node --test apps/frontend/tests/*.test.mjs` |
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
