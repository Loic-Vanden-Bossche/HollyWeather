<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/logo-dark.png">
    <img src="docs/screenshots/logo-light.png" width="360" alt="HollyWeather">
  </picture>
</h1>

<p align="center">
  <strong>A self-hosted weather dashboard for your city and your home</strong><br>
  Track rain on a 3D map, check the next 14 days and follow live readings from an ESP32-S3.
</p>

<p align="center">
  <a href="https://esphome.io/"><img height="18" src="https://img.shields.io/badge/ESPHome-ESP32--S3-132335?style=flat-square&amp;logo=esphome&amp;logoColor=58E3B9" alt="ESPHome on ESP32-S3"></a>
  <a href="https://nextjs.org/"><img height="18" src="https://img.shields.io/badge/Next.js-16-132335?style=flat-square&amp;logo=nextdotjs&amp;logoColor=FFFFFF" alt="Next.js 16"></a>
  <a href="https://nestjs.com/"><img height="18" src="https://img.shields.io/badge/NestJS-11-132335?style=flat-square&amp;logo=nestjs&amp;logoColor=FF839F" alt="NestJS 11"></a>
  <a href="https://maplibre.org/"><img height="18" src="https://img.shields.io/badge/MapLibre-GL_JS-132335?style=flat-square&amp;logo=maplibre&amp;logoColor=77C8FF" alt="MapLibre GL JS"></a>
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="#dashboard-tour">Dashboard tour</a> ·
  <a href="#features">Features</a> ·
  <a href="#sensors-and-wiring">Wiring</a> ·
  <a href="#deployment">Deployment</a> ·
  <a href="#development">Development</a>
</p>

[![HollyWeather showing light rain near Paris, wind gusts on the map, six indoor readings and the hourly temperature forecast](docs/screenshots/dashboard.webp)](docs/screenshots/dashboard.webp)

## Dashboard tour

Start with a city to explore forecasts, radar and outdoor air quality. Connect a station to add live indoor charts and a measurement archive. You can check the weather in another city while your alerts keep monitoring your saved location.

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/radar.webp"><img src="docs/screenshots/radar.webp" width="100%" alt="Wind gusts and wind trails across France, with a radar timeline and a probe near Paris"></a>
      <h3>Follow a passing front</h3>
      Replay two hours of radar observations. Overlay wind and one of 48 model layers, then click a point to check its value, source and time.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/station.webp"><img src="docs/screenshots/station.webp" width="100%" alt="Landscape station display with radar, hourly and daily forecasts and six indoor graphs"></a>
      <h3>Set up a wall display</h3>
      Keep the clock, local forecast, radar and six live charts on one screen. Station mode fits the available space and locks scrolling and controls.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/indoor.webp"><img src="docs/screenshots/indoor.webp" width="100%" alt="Nine live charts for air quality, light, sound, temperature, humidity and pressure"></a>
      <h3>See what changed indoors</h3>
      Move across one chart to compare all nine at the same instant. Dashed lines mark your limits, with amber and red highlights as readings approach or cross them.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/history.webp"><img src="docs/screenshots/history.webp" width="100%" alt="CO₂ history showing a peak above the 800 ppm marker, five-minute statistics and a reading guide"></a>
      <h3>Investigate a peak</h3>
      Pick a channel and a time range. Check the minimum, average and maximum, read the sensor guide or export the original samples to pandas.
    </td>
  </tr>
</table>

_Screenshots from the running French interface. Outdoor forecasts and maps use live services. Indoor readings are simulated for this tour. Select any screenshot to open it at full size._

## Quick start

Install Git and **Node.js 24 with Corepack**. You can try the weather views without an ESP32. Forecasts and map tiles need an internet connection.

```sh
git clone https://github.com/Loic-Vanden-Bossche/HollyWeather.git
cd HollyWeather
corepack yarn install --immutable
corepack yarn build
corepack yarn start
```

Open [the dashboard](http://127.0.0.1:3000). Select **Conflans-Sainte-Honorine** to search for another city by name or postal code. **Hors ligne** refers to the indoor station. The server keeps trying to connect while you explore the weather.

| To use | What to do |
| --- | --- |
| USB collection | Use the [station firmware](firmware/station-wifi.yaml) and the board’s **COM** port. Close any serial monitor. With `MQTT_URL` unset, the server reads `COM5` at 115,200 baud. Set `$env:SERIAL_PORT = 'COM7'` in PowerShell before starting if needed. |
| Wi-Fi collection | Configure the station and server for the same MQTT broker using the [deployment guide](infra/README.md). |
| A dedicated display | Open [station mode](http://127.0.0.1:3000/?mode=station) in a kiosk browser. Return to the regular URL to change settings. |

Leave the backend running to collect samples with the browser closed. After the first build, run `corepack yarn start` to restart it. Set `API_PORT` to change the listening port.

## Features

### Mobile app and alerts

<table>
  <tr>
    <td width="33%" valign="top">
      <a href="docs/screenshots/portal.webp"><img src="docs/screenshots/portal.webp" width="100%" alt="HollyWeather’s private welcome page with a Google sign-in button"></a>
      <h4>Sign in on a trusted device</h4>
      The hosted portal returns you to the view you opened. Active sessions renew in the background.
    </td>
    <td width="33%" valign="top">
      <a href="docs/screenshots/mobile.webp"><img src="docs/screenshots/mobile.webp" width="100%" alt="Portrait station display with weather, a gust map and all six indoor charts"></a>
      <h4>Turn the screen upright</h4>
      The station rearranges its forecast and charts to fit a portrait screen.
    </td>
    <td width="33%" valign="top">
      <a href="docs/screenshots/alerts.webp"><img src="docs/screenshots/alerts.webp" width="100%" alt="Weather notification settings for rain, thunderstorms, snow, gusts and frost"></a>
      <h4>Get a heads-up before rain</h4>
      Pick a rain threshold, set a warning window and choose which conditions should trigger a notification.
    </td>
  </tr>
</table>

<details>
<summary><strong>Install the app and get alerts</strong> · Web Push, quiet hours and offline forecasts</summary>

Open the bell and choose **Installer HollyWeather** in a compatible browser. On iPhone or iPad, use Safari’s **Share → Add to Home Screen**, then open the installed app before enabling [Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

1. Choose **Activer les notifications** on each device, grant permission and select **Envoyer un test**.
2. Save the place to monitor. To move the alerts, select another city on the dashboard and confirm the change in the bell menu.
3. Pick a lead time from 15 minutes to two hours. The server checks forecasts every five minutes for rain, thunderstorms, snow, gusts, frost, heat and UV. Rain uses the accumulation during each 15-minute interval, which may already have started.
4. Schedule a daily summary and quiet hours in the monitored city’s time zone. Selected orange and red warnings can bypass quiet hours.

For metropolitan France, the [Météo-France vigilance feed](https://www.data.gouv.fr/datasets/vigilance-meteorologique) covers departmental warnings for today and tomorrow independently of the forecast window. **Suivi** shows checks and up to 60 recent sends. A send means the push service accepted the message. Delivery can lag, so check [official warnings](https://vigilance.meteofrance.fr/) directly. **Désactiver** removes the subscription and send history for that device.

Offline, the app shows the last outdoor forecast for the saved place with its retrieval time, for up to 24 hours. Private station readings stay out of the service worker cache.

</details>

### Forecasts and radar

<details>
<summary><strong>Plan the next few hours</strong> · Rain, hourly trends and the 14-day outlook</summary>

- **Next six hours.** Inspect precipitation in 15-minute intervals. Compare the forecast with the timestamp on the latest observed radar frame.
- **Next three days.** Choose 24, 48 or 72 hours, or start on a specific day. Compare temperature with how it feels. Switch to precipitation, wind, humidity, pressure, UV, cloud cover, visibility and CAPE.
- **Next two weeks.** Select a day to see its temperature range, rain probability, gusts, UV and sunshine. The outdoor air panel includes pollutant estimates and seasonal pollen where available.

The browser remembers your city and caches up to three recent forecasts for up to 24 hours. An older forecast shows its last update time. Only indoor station readings enter the sensor archive and CSV exports.

</details>

<details>
<summary><strong>Explore the map</strong> · Camera controls, observations and model layers</summary>

Open **Radar 3D** to expand the map. The preview and full view share the same camera, layers, probe and playback position. Choose a scale, use **Survol** to orbit or select a point to see its values. Devices without WebGL 2 can display a 2D precipitation radar.

| Control | What it changes |
| --- | --- |
| **Couches** | Combine radar and 10 m wind with a model layer from atmosphere, precipitation, sky, soil, air quality or pollen. |
| **Carte** | Toggle relief, buildings, labels, roads, borders, distance rings or the 2024 satellite mosaic. |
| **Timeline** | Replay observed radar frames from the last two hours. Model layers keep their own valid times. |
| **Map probe** | Inspect the value, model, grid spacing and valid time at a location. Wind trails follow geographic coordinates. Read the probe for speed and direction. |

Zooming preserves the sampling grid. The last frame stays visible while new tiles load. Missing coverage does not imply dry weather.

</details>

<details>
<summary><strong>Read the map legend</strong> · Model resolution, timestamps and regional estimates</summary>

The server reads selected variables from [Open-Meteo spatial files](https://github.com/open-meteo/open-data) using HTTP byte ranges. The browser samples those grids at Web Mercator pixel centers. Where available, Météo-France AROME takes priority over ARPÈGE and CAMS Europe over CAMS Global, independently of zoom. The probe identifies the model, grid spacing and valid time. The 15-minute precipitation, rain and snow maps use [AROME HD](https://open-meteo.com/en/docs/meteofrance-api) within its coverage. Other global layers use GFS or ECMWF IFS.

CAMS Global publishes some pollutants at three-hour intervals. The server selects the closest available forecast time for each variable within three hours. When valid times differ, the legend shows both times. Each domain can load independently, so a failed global request still leaves European coverage available. A model value may differ from the forecast card when the point API uses a different resolution.

**Estimation régionale** marks fields sampled on nested grids centered on the selected city. This also serves as a fallback if all native domains fail. For these layers **Modèle au point** uses a separate Open-Meteo query at the selected coordinates. **Grille interpolée** marks the estimate while that query loads or if it fails. Select another city to move the estimation area. Zooming in cannot resolve street-level differences. Missing values and gaps in radar coverage do not imply dry conditions.

</details>

### Indoor measurements

<details>
<summary><strong>Read the live charts</strong> · Sampling, motion and synchronized cursors</summary>

Select the room name to jump to the nine live charts. Switch particle sizes or sound metrics, expand a chart or drag across the plots to inspect one instant. In a detail view, focus the chart and use the arrow keys, Home, End or Escape.

Live curves and their numeric readouts play about one sampling interval behind the station. Each sensor uses its recent median cadence so the marker can travel smoothly between two measured values. Presence states change immediately. Tooltips, statistics, saved readings and exports retain the original data. Disable **Animer les courbes et la météo** in settings or enable reduced motion on your device to see the latest values immediately.

The [Canvas 2D renderer](apps/frontend/src/dashboard/plot) uses raw samples for windows up to 24 hours. Longer views use the last reading per interval and the most recent raw samples at the live edge. Statistics and exports include every reading in the selected range.

</details>

<details>
<summary><strong>Set upper limits</strong> · 16 numeric channels and 13 initial thresholds</summary>

In **Réglages**, edit or clear a limit. Turn on **Toujours afficher les seuils** to keep the dashed lines visible. Otherwise, a line appears when the visible maximum approaches the limit (amber) or reaches it (red), including peaks inside aggregated intervals. The room summary and sensor list highlight fresh values only. Settings stay in this browser.

The [13 initial thresholds](apps/frontend/src/dashboard/thresholds.ts) are adjustable display preferences. Set your own limits for illuminance, pressure and radar distance if needed. Binary presence states have no upper limit. The CO₂ marker is a [ventilation reference](https://www.inrs.fr/dam/inrs/CataloguePapier/HST/TI-NT-92.pdf). The PM2.5 and PM10 markers flag individual peaks, whereas the [WHO air quality guidelines](https://www.who.int/publications/i/item/9789240034228) use 24-hour and annual averages. Microphone levels are digital dBFS and gas indices are relative. These indicators do not assess health risk or trigger push notifications.

</details>

<details>
<summary><strong>Station display</strong> · Full screen, kiosk startup and portrait mode</summary>

Select **Mode station** for full screen. Press Escape to return. For an unattended screen, launch a kiosk browser with `?mode=station` on your own deployment or open the [private station URL](https://hollyweather.chbrx.com/?mode=station) with an authenticated profile. Direct kiosk links disable page interactions and scrolling. Open the regular URL to change settings.

The six charts show the last five minutes of temperature, relative humidity, pressure, CO₂, PM2.5 and illuminance. The display adapts to portrait and landscape screens.

</details>

### Export to pandas

In **Historique**, choose a rolling window from one minute to a year, or set exact local dates and times with the calendar. A fixed range stays in place as readings arrive. **Direct** returns to the last five minutes.

Open **Exporter les relevés** and choose **pandas · CSV.gz**. Download one metric or all channels for the selected window or the full archive. The standard CSV uses French labels and semicolon separators. The compressed version uses stable [metric keys](packages/shared/src/metrics.ts), comma separators and UTC timestamps.

```python
from pathlib import Path

import pandas as pd

path = max(Path.cwd().glob("hollyweather-*.csv.gz"), key=lambda p: p.stat().st_mtime)
df = pd.read_csv(path, parse_dates=["received_at"], float_precision="round_trip")
co2 = df.loc[df["metric"] == "co2"].set_index("received_at")["value"]
print(co2.resample("1h").mean().tail(24))
```

For large archives, download the [starter notebook](apps/frontend/public/hollyweather-pandas.ipynb) from the export dialog. Keep it beside the compressed file and run it with pandas and matplotlib. It reads in chunks. Each row gives the server reception time, device, metric, value and unit. Binary reports use `0` and `1` with unit `binary`. Rows are ordered by metric, then time.

## Sensors and wiring

The ESP32-S3 collects 19 measurements and states from seven instruments. The room summary uses ALPSTUGA temperature and humidity. The AHT20 keeps a separate history for comparison.

[![English HollyWeather wiring diagram with power rails and pin assignments](docs/hollyweather-wiring.svg)](docs/hollyweather-wiring.svg)

[English wiring diagram (SVG)](docs/hollyweather-wiring.svg) · [French wiring diagram (SVG)](docs/hollyweather-cablage.svg) · [Firmware setup guide (French)](firmware/README.md)

| Sensor | Measurements | Firmware cadence |
| --- | --- | --- |
| [AHT20](docs/aht20-bmp280.md) | Temperature and relative humidity | 15 s |
| [BMP280](docs/aht20-bmp280.md) | Atmospheric pressure | 15 s |
| [BH1750](docs/bh1750.md) | Illuminance in lux | 5 s |
| [SGP41](docs/sgp41.md) | VOC and NOₓ indices | 15 s |
| [INMP441](docs/microphone-i2s.md) | RMS and peak sound levels in dBFS | 2 s |
| [LD2410C](docs/radar-ld2410c.md) | Presence, movement, stationary target, and distance | States on change, distance up to once a second with a target |
| [IKEA ALPSTUGA / SEN63C](docs/alpstuga-repiquage.svg) | CO₂, PM1, PM2.5, PM4, PM10, temperature, and relative humidity | About 10 s |

<details>
<summary><strong>View all 19 channels</strong> · Sensor list, signal processing and calibration notes</summary>

[![Sensor list grouped by the seven physical instruments and showing the latest reading and timestamp for each channel](docs/screenshots/sensors.webp)](docs/screenshots/sensors.webp)

The microphone processes audio on the ESP32 and publishes RMS and peak values only. Readings are relative digital levels in dBFS. The ALPSTUGA readings come from a passive tap on the SEN63C ribbon cable.

The station firmware uses the SEN63C temperature and humidity for SGP41 compensation. If updates stop for 30 seconds, ESPHome uses its default compensation values until readings resume. Radar distance is shown only for a current detection with a recent positive reading. Older exports may contain distances recorded without a target. Raw history has been preserved.

</details>

## Deployment

The [hosted dashboard](https://hollyweather.chbrx.com) is private. The [HollyWeather portal](infra/portal) opens Google sign-in and returns the authorized user to the requested view. Each successful background renewal extends the session by 90 days. Sign out from **Réglages → Se déconnecter**. The local quick start runs on loopback without the hosted authentication layer.

The ESP32 publishes readings over Wi-Fi to an authenticated Mosquitto broker on the LAN using MQTT over TLS. NestJS queues incoming samples on disk, writes them to monthly PostgreSQL partitions and sends new readings to the browser over Server-Sent Events.

The [Terraform and Kubernetes guide (French)](infra/README.md) covers the pinned Docker image, nginx ingress, TLS, Google sign-in, and broker configuration. For Wi-Fi collection, use [the MQTT-enabled firmware](firmware/station-wifi.yaml). The USB cable can supply power while the station sends readings over Wi-Fi.

<details>
<summary><strong>Storage and backups</strong> · Local SQLite, PostgreSQL and the Parquet archive</summary>

- **Standalone.** The server keeps readings indefinitely in `.data/readings.sqlite`. Set `DATA_DIR` to move the storage directory.
- **Notifications.** Preserve `.data/alerts.sqlite` separately. It holds private Web Push keys, subscriptions, settings and send history. Keep it out of Git and sensor exports.
- **PostgreSQL.** Back up the local database before setting `PGHOST`. Once connected, the server drains the SQLite queue into PostgreSQL.
- **Deployed archive.** The archive job checks the UTC daily files every hour and writes new or updated Parquet files with Zstandard compression and SHA-256 manifests to a second disk. Timestamps record server reception. A Wi-Fi outage can leave gaps.

</details>

## Development

The application uses Yarn Berry 4.19.0. Run the following commands at the repository root.

| Task | Command |
| --- | --- |
| Install from the lockfile | `corepack yarn install --immutable` |
| Run the frontend and backend in watch mode | `corepack yarn dev` |
| Build all workspaces | `corepack yarn build` |
| Check TypeScript | `corepack yarn typecheck` |
| Test charts, maps, PWA and session handling | `node --test apps/frontend/tests/*.test.mjs` |
| Test ingestion, storage, forecast grids and alerts | `corepack yarn test` |
| Format the source | `corepack yarn format` |

The [development dashboard](http://127.0.0.1:3001) proxies `/api` to NestJS. If the production server is already running locally, stop it before starting a dev backend on the same port or serial device.

| Location | Role |
| --- | --- |
| [apps/frontend](apps/frontend) | Next.js dashboard, MapLibre radar, Canvas 2D charts and PWA |
| [apps/backend](apps/backend) | NestJS API, serial and MQTT ingestion, storage, model grids and Web Push |
| [packages/shared](packages/shared) | Sensor definitions, telemetry types and notification settings |
| [firmware](firmware) | ESPHome configuration and the ALPSTUGA component |
| [infra](infra) | Terraform for Kubernetes, MQTT, and authentication |

<details>
<summary><strong>HTTP API</strong> · Telemetry, exports, model grids and alerts</summary>

| GET route | Response |
| --- | --- |
| `/api/status` | Connection state and the latest value for each channel |
| `/api/history?seconds=300` | Time series as pairs of Unix timestamps in milliseconds and readings. Use a [preset](packages/shared/src/telemetry.ts) in seconds or replace `seconds` with inclusive `from` and `until` epoch milliseconds on all three history routes. |
| `/api/chart?seconds=604800` | Chart series, bucket size in milliseconds, and the 12 most recent raw readings per metric |
| `/api/export?seconds=86400&metric=co2` | Streaming CSV. Omit `metric` to include all channels. |
| `/api/export?format=pandas&all=true` | Gzip-compressed CSV for pandas. Replace `all=true` with `seconds` or `from` and `until` for a time window. Optionally select a single `metric`. |
| `/api/stream` | Initial snapshot followed by live readings and connection updates over SSE |
| `/api/atlas/:domain/:variable` | Compressed model grid with metadata in the `X-Atlas-Grid` header |

The [alerts controller](apps/backend/src/alerts/alerts.controller.ts) exposes the Web Push public key and device actions for previewing, saving, testing and removing a subscription.

</details>

## Troubleshooting

| Symptom | First check |
| --- | --- |
| Forecasts work, but the station shows **Hors ligne** | Check the COM port and close any serial monitor, or check the MQTT connection if `MQTT_URL` is set. |
| The graph stopped moving | Check the selected range. **Direct** resumes the live window. Reduced motion also disables interpolation. |
| The map and forecast card disagree | Check the model, grid resolution and valid time. The radar playback slider affects observations only. |
| Alerts still use the previous city | Open the bell menu, switch the monitored place and save the change on that device. |
| The screen ignores clicks | If you entered full screen from the dashboard, press Escape. For a dedicated display, reopen the URL without `?mode=station`. |

## Weather sources

- **Forecasts and air quality.** The browser requests [Open-Meteo](https://open-meteo.com/en/docs) forecasts every 15 minutes. [CAMS ENSEMBLE via Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) supplies air quality estimates. [GeoNames](https://www.geonames.org/) powers location search.
- **Radar and basemaps.** [RainViewer](https://www.rainviewer.com/api/weather-maps-api.html) provides radar observations. The 3D view uses [MapLibre GL JS](https://maplibre.org/), [OpenFreeMap](https://openfreemap.org/), [OpenMapTiles](https://openmaptiles.org/), [OpenStreetMap](https://www.openstreetmap.org/copyright) and [Mapzen elevation data](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). The optional [EOxCloudless](https://cloudless.eox.at/) basemap by [EOX IT Services GmbH](https://eox.at/) contains modified Copernicus Sentinel data from 2024 and is served by [EOX::Maps](https://maps.eox.at/) under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

Weather services receive the requested place or map area. The dashboard keeps indoor readings separate from those requests.

## Credits

The ALPSTUGA component adapts [tuct/alpstuga-esphome](https://github.com/tuct/alpstuga-esphome) for passive listening on the ESP32-S3. [Component license](firmware/components/star_injector/LICENSE)

The dashboard panorama was generated with Imagegen. [Image and prompt](docs/visuel.md)
