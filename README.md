# HollyWeather

Station intérieure sur ESP32-S3. Le tableau de bord suit **19 mesures et états de 7 modules**.
Le serveur reçoit les mesures via MQTT sur le cluster ou par USB en local, conserve les dernières 24 heures dans SQLite
et diffuse chaque relevé au navigateur par Server-Sent Events (SSE).

L’instance du serveur est disponible sur [hollyweather.chbrx.com](https://hollyweather.chbrx.com).
Le [guide du déploiement](infra/README.md) décrit Terraform, nginx, Mosquitto et la configuration Wi-Fi de la carte.

## Démarrer sur le PC de la station

Utiliser Node.js 24 et Corepack. Le dépôt fixe Yarn Berry à la version 4.19.0.
Pour la collecte locale par USB, brancher le port **COM** de la carte et
fermer tout moniteur série qui occupe déjà le port Windows `COM5`.

```powershell
corepack enable
yarn install --immutable
yarn build
yarn start
```

Ouvrir [HollyWeather](http://127.0.0.1:3000). Après la première compilation,
`yarn start` suffit. Le serveur écoute uniquement sur ce PC. Il doit rester
actif pour enregistrer les mesures, même si le navigateur est fermé.
Arrêter avec Ctrl+C dans le terminal qui l'a lancé pour libérer le port série.
Pour choisir un autre port, définir `$env:SERIAL_PORT = 'COM7'` avant le démarrage.
La variable `API_PORT` permet de changer le port HTTP.

## Utiliser le tableau de bord

- **Vue d’ensemble** affiche le climat, le radar et six courbes ECharts. Cliquer sur une valeur ou sur l’icône d’agrandissement pour en voir le détail. Les sélecteurs des particules et du micro changent la grandeur tracée.
- **Capteurs** donne accès aux 19 canaux, y compris les sondes de température et d’humidité distinctes de l’AHT20 et de l’ALPSTUGA.
- **Historique** affiche les relevés bruts et les statistiques de la période. Le CSV contient tous les canaux depuis la vue d’ensemble et seulement le canal sélectionné depuis le détail. Ses horodatages sont en UTC. Les graphiques utilisent l’heure locale.
- Les flèches indiquent la variation absolue entre le premier et le dernier point visible. Le sens de la flèche ne constitue pas un jugement sur la qualité de l’air.
- Les réglages de la pièce, du thème et des animations sont enregistrés dans le navigateur.

## Acquisition

| Module | Données | Cadence du firmware en place |
|---|---|---|
| LD2410C | Présence, mouvement, cible immobile, distance | États sur changement, distance environ chaque seconde en présence d’une cible |
| INMP441 | RMS et crête en dBFS | 2 s |
| BH1750 | Luminosité | 5 s |
| ALPSTUGA / SEN63C | CO₂, PM1, PM2,5, PM4, PM10, température, humidité | Environ 10 s |
| AHT20 | Température et humidité du bandeau | 15 s |
| BMP280 | Pression du bandeau | 15 s |
| SGP41 | Indices COV et NOₓ | 15 s |

Le navigateur reçoit les nouvelles valeurs dès leur arrivée sur le PC.
L’application affiche uniquement les relevés disponibles depuis la mise en service.
Les interruptions de collecte peuvent produire des trous dans les courbes.
Après une reconnexion, les états binaires du radar peuvent attendre leur prochaine
transition. Les derniers états connus restent datés dans **Capteurs**.
Le microphone fournit des niveaux numériques relatifs. Aucun enregistrement audio
n’est effectué.

En mode local, l’API accepte les trames ESPHome à 115 200 bauds et tente de
rouvrir le port toutes les deux secondes. Les données restent dans
`.data/readings.sqlite` sur ce PC. Sur le cluster, les mesures arrivent via
MQTT sur TLS et SQLite utilise le volume persistant du namespace
`hollyweather`. Les secrets, les journaux, les binaires et les bases sont exclus de Git.

## Organisation du monorepo

| Dossier | Responsabilité |
|---|---|
| [apps/frontend](apps/frontend) | Routes et layout Next.js dans `app/`. Dashboard, graphiques et styles dans `src/` |
| [apps/backend](apps/backend) | API HTTP et SSE dans `src/api/`, collecte USB et MQTT dans `src/station/`, historique SQLite dans `src/storage/` |
| [packages/shared](packages/shared) | Catalogue des mesures et contrat de télémétrie communs au frontend et au backend |
| [firmware](firmware) | Configuration ESPHome et composant local de l’ALPSTUGA |
| [infra](infra) | Déploiement Terraform sur Kubernetes |
| [docs](docs) | Guides matériels et cahier des charges |

## Développer

Lancer `yarn dev` à la racine pour démarrer les workspaces et la recompilation
à chaque modification. Le serveur de développement du
[frontend](http://127.0.0.1:3001) relaie les appels `/api` vers NestJS.
Arrêter toute autre instance locale qui utilise le même port HTTP ou série.

| Commande | Usage |
|---|---|
| `yarn build` | Compiler les workspaces dans l’ordre de leurs dépendances |
| `yarn typecheck` | Vérifier les types |
| `yarn test` | Tester le décodage série et le stockage |
| `yarn format` | Formater les sources avec Prettier |

| Route GET | Contenu |
|---|---|
| `/api/status` | État du port et dernière valeur de chaque canal |
| `/api/history?seconds=300` | Séries de paires [horodatage Unix en ms, valeur]. Durées acceptées en secondes 60, 300, 900, 3600 et 86400 |
| `/api/stream` | Instantané initial puis événements SSE de mesure et de connexion |

## Carte et câblage

- [Schéma complet du câblage en SVG](docs/hollyweather-cablage.svg)

Pour reconstruire la version complète de la station, utiliser
[`firmware/station.yaml`](firmware/station.yaml) comme configuration dans le guide.
Elle inclut la base `hollyweather.yaml` et le composant local issu de
[tuct/alpstuga-esphome](https://github.com/tuct/alpstuga-esphome)
([licence MIT](firmware/components/star_injector/LICENSE)), adapté à l’écoute
passive de la nappe et à la publication des valeurs sur le port série.
Le lancement du tableau de bord ne reflashe pas la carte.

- [Guide de mise en service sous Windows et résultats des tests](firmware/README.md)
- [Phase 2 · LD2410C](docs/radar-ld2410c.md)
- [Phase 2 · AHT20 + BMP280](docs/aht20-bmp280.md)
- [Phase 2 · BH1750](docs/bh1750.md)
- [Phase 2 · Microphone I²S](docs/microphone-i2s.md)
- [Phase 2 · SGP41](docs/sgp41.md)
- [Cahier des charges original et feuille de route](docs/cahier-des-charges.md)
- [Consignes de collaboration](AGENTS.md)

## Visuel

Le [panorama du bandeau](apps/frontend/public/forest.webp) a été généré avec
l’outil Imagegen intégré, puis encodé en WebP. [Prompt utilisé](docs/visuel.md).
