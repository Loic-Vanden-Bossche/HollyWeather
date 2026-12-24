# HollyWeather — Station environnementale IoT self-hosted

## Contexte

Je souhaite construire une station environnementale intérieure DIY nommée **HollyWeather**, capable de collecter des données en temps réel et de les transmettre à mon infrastructure Kubernetes self-hosted.

Je suis développeur full-stack expérimenté en TypeScript, NestJS, React, Next.js, PostgreSQL, Docker et Kubernetes. En revanche, je suis totalement débutant en électronique, microcontrôleurs, câblage et soudure.

Tu dois donc m'accompagner progressivement, particulièrement pour les manipulations physiques.

## Objectifs

- Collecter les données environnementales de ma chambre.
- Transmettre les mesures via Wi-Fi et MQTT.
- Historiser les données en base.
- Développer un dashboard web personnalisé.
- Fonctionner entièrement en local, sans cloud propriétaire.
- Ne pas dépendre de Home Assistant.
- Permettre les mises à jour OTA du firmware.
- Concevoir une architecture extensible et maintenable.

## 1. Matériel disponible

J'ai reçu les composants suivants.

| Composant | Fonction | Interface |
|---|---|---|
| ESP32-S3 DevKitC-1 | Microcontrôleur, Wi-Fi | USB |
| IKEA ALPSTUGA | Qualité de l'air, capteur Sensirion SEN63C | I²C interne |
| AHT20 + BMP280 | Température, humidité et pression atmosphérique | I²C |
| SGP41 | Indices COV et NOx | I²C |
| BH1750 GY-302 | Luminosité | I²C |
| HLK-LD2410C | Radar de présence humaine 24 GHz | UART |
| INMP441 compatible | Niveau sonore ambiant | I²S |
| Breadboard | Prototypage électronique | — |
| Câbles Dupont | Connexions électriques | — |

La variante prévue de l'ESP32-S3 est N16R8, avec 16 Mo de Flash et 8 Mo de PSRAM. Elle doit être confirmée à partir du matériel réel.

Le microphone INMP441 a été commandé sans connecteurs soudés. Il pourrait s'agir d'un composant compatible MS3625 : sa référence réelle devra être vérifiée.

Je ne souhaite pas ajouter de capteur de pression différentielle ni de thermomètre infrarouge.

## 2. État d'avancement actuel

- Tous les composants ont été reçus.
- L'ESP32 dispose de deux ports USB-C, marqués COM et USB.
- L'ESP32 est actuellement branché sur le port COM.
- Windows reconnaît correctement la carte :
  - Périphérique : USB-Enhanced-SERIAL CH343.
  - Port série : COM5.
- Aucun capteur n'est encore connecté.
- Aucun firmware personnalisé n'a encore été installé.
- L'ALPSTUGA n'a pas encore été démonté.
- L'environnement de développement ESPHome reste à installer.

Commence donc par la vérification de Python et l'installation de l'environnement de développement sur Windows.

## 3. Données à collecter

### Qualité de l'air

- CO₂ en ppm.
- PM1 en µg/m³.
- PM2.5 en µg/m³.
- PM4 en µg/m³.
- PM10 en µg/m³.
- Indice VOC.
- Indice NOx.

### Conditions atmosphériques

- Température en °C.
- Humidité relative en %.
- Pression atmosphérique en hPa.

### Environnement

- Luminosité en lux.
- Niveau sonore RMS et maximal.
- Présence humaine.
- Présence statique.
- Présence en mouvement.
- Distance de détection.

### Indicateurs calculés

À calculer ultérieurement côté serveur :

- Point de rosée.
- Humidité absolue.
- Humidex.
- Indice de qualité de l'air basé sur les particules.
- Tendance de pression atmosphérique.
- Estimation du renouvellement de l'air à partir du CO₂, lorsque les conditions le permettent.

## 4. Firmware embarqué

Utiliser préférentiellement :

- ESPHome.
- Framework ESP-IDF.
- Configuration YAML.
- Composants C++ personnalisés lorsque nécessaire.
- Wi-Fi 2,4 GHz.
- MQTT.
- OTA.
- Logs série.
- Interface web locale de diagnostic pendant le développement.

Ne pas installer Home Assistant.

Valider chaque configuration avec ESPHome avant de compiler ou de flasher le firmware.

Vérifier la documentation officielle actuelle et ne pas inventer d'options de configuration.

Documentation : https://esphome.io/

## 5. Plan de câblage prévisionnel

Ce brochage est une proposition et doit être vérifié avant toute connexion physique.

| Fonction | GPIO ESP32-S3 |
|---|---|
| I²C SDA des capteurs | GPIO8 |
| I²C SCL des capteurs | GPIO9 |
| UART TX du radar | GPIO17 |
| UART RX du radar | GPIO18 |
| I²S SCK du microphone | GPIO4 |
| I²S WS du microphone | GPIO5 |
| I²S SD du microphone | GPIO6 |
| Écoute SDA ALPSTUGA | GPIO11 |
| Écoute SCL ALPSTUGA | GPIO12 |

### Bus I²C principal

| Capteur | Adresse attendue |
|---|---|
| AHT20 | 0x38 |
| BMP280 | 0x76 ou 0x77 |
| BH1750 | 0x23 |
| SGP41 | 0x59 |

### Radar LD2410C

- Alimentation : 5 V.
- Logique UART : 3,3 V.
- Débit : 256000 bauds.
- TX du radar vers RX de l'ESP32.
- RX du radar vers TX de l'ESP32.

### Microphone INMP441

- Alimentation : 3,3 V.
- Interface I²S.
- Canal gauche avec L/R connecté à GND, sous réserve de confirmation du module réel.
- Traitement local des échantillons audio.
- Ne transmettre que des métriques numériques.
- Ne jamais enregistrer ni transmettre les conversations.
- Les mesures sonores absolues en dBA nécessiteront une calibration.

### Contraintes électriques

- Ne jamais appliquer 5 V aux GPIO de l'ESP32.
- Relier les masses des composants communicants.
- Débrancher l'alimentation avant de modifier le câblage.
- Vérifier les tensions d'alimentation et de logique des modules.
- Vérifier les résistances pull-up I²C.
- Éviter les GPIO réservés à la Flash, à la PSRAM, à l'USB et au démarrage.
- Vérifier la capacité de l'alimentation avant de connecter tous les capteurs.
- Éloigner le microphone du ventilateur de l'ALPSTUGA.
- Éloigner les capteurs de température des composants produisant de la chaleur.

## 6. Modification de l'IKEA ALPSTUGA

L'ALPSTUGA contient un capteur Sensirion SEN63C permettant de mesurer le CO₂, les particules fines, la température et l'humidité.

L'objectif est d'exploiter ses mesures sans utiliser Matter, Thread, une passerelle commerciale ou le cloud IKEA.

Un projet open source documente une méthode de modification matérielle :

https://github.com/tuct/alpstuga-esphome

Étudier ce dépôt en profondeur.

Le projet utilise un ESP32-C3 et un composant ESPHome personnalisé nommé `star_injector` pour observer le bus I²C interne de la station et, dans certaines configurations, envoyer des commandes au capteur.

Je possède un ESP32-S3. Il faut donc :

- Analyser et valider la compatibilité du composant personnalisé avec l'architecture ESP32-S3.
- Adapter le brochage et la configuration du firmware.
- Conserver le fonctionnement de l'écran IKEA.
- Privilégier initialement une écoute passive du bus, sans modifier la calibration ni envoyer de commandes au capteur.
- Utiliser des connexions séparées de celles du bus I²C des capteurs supplémentaires.
- Vérifier les tensions réelles et l'orientation du connecteur interne.
- Éviter toute alimentation simultanée dangereuse ou rétroalimentation électrique.
- Ne réaliser aucune soudure avant validation du câblage et de la compatibilité logicielle.

Le composant `star_injector` d'origine programme une correction de température au démarrage. La configuration d'essai utilise une copie adaptée avec SDA et SCL en entrées, sans résistances internes, et une boucle dédiée à la lecture des trames.

La configuration d'essai dans `firmware/.esphome/alpstuga-passive-check/station-test.yaml` a été validée et compilée pour l'ESP32-S3 avec les modules de HollyWeather. La compilation a utilisé un chemin court pour l'environnement de construction sous Windows. La version d'essai a été transférée sur la station par OTA. COM5 a confirmé la lecture de la réponse du SEN63C à la commande `0x0471`, puis trois mesures consécutives avec zéro erreur de trame. Le dernier relevé était à 381 ppm de CO₂, 80,2 µg/m³ de PM1, 119,4 µg/m³ de PM2.5, 149,3 µg/m³ de PM4, 163,7 µg/m³ de PM10, 24,75 °C et 48,26 % d'humidité. La comparaison avec l'affichage IKEA reste à faire.

La première manipulation consiste à débrancher l'USB-C de l'ALPSTUGA, puis à déclipser sa façade avec quatre médiators fins en plastique. Les [photos du démontage](https://github.com/tuct/alpstuga-esphome#opening-the-case) montrent où les insérer. Photographier l'intérieur et les deux extrémités du câble du SEN63C avec les connecteurs en place.

La photo de l'exemplaire ouvert montre le module `SEN63C-SIN-T`, le connecteur `J2` près de l'USB-C et le repère `GND` à l'autre extrémité de la carte. Côté capteur, le bord rouge de la nappe est à l'opposé du ventilateur, du côté de la broche 1 selon le [dessin Sensirion](https://sensirion.com/media/documents/FAFC548D/6AC50BC5/PS_DS_SEN6x.pdf#page=15). Le brochage de référence indique le premier fil gris pour GND, le deuxième pour SDA et le troisième pour SCL.

La photo suivante montre deux fils ajoutés près de l'entrée USB-C. L'utilisateur signale que l'ALPSTUGA fonctionne alimenté par l'ESP32, précise qu'il n'a pris aucune mesure au multimètre et demande une seule alimentation USB-C. La capacité de la source USB et du trajet 5 V sur la carte ESP32 reste à vérifier sous charge avant de retenir cette distribution. L'ALPSTUGA E2495 est spécifié pour [une entrée 5 V, 1 A](https://www.ikea.com/pdoc/00019_2664585_1_2.pdf#page=6).

Le raccordement des signaux prévu, après identification des broches et mesure des niveaux, est GND vers GND, SDA vers GPIO11 et SCL vers GPIO12. L'ALPSTUGA fournit déjà les résistances de tirage de son bus interne.

Ne considère donc pas cette modification comme une opération garantie. Si nécessaire, propose une stratégie alternative, mais privilégie les composants que je possède déjà.

## 7. Architecture logicielle cible

```mermaid
flowchart TD
    Sensors[Capteurs environnementaux] --> ESP[ESP32-S3 / ESPHome]
    IKEA[IKEA ALPSTUGA] --> ESP
    ESP -->|MQTT via Wi-Fi| MQTT[Mosquitto]
    MQTT --> API[NestJS]
    API --> DB[(PostgreSQL / TimescaleDB)]
    API -->|REST / SSE| Web[Next.js / React]
    API --> Metrics[Prometheus]
    Metrics --> Grafana[Grafana]
```

### Backend

- NestJS.
- TypeScript.
- MQTT client.
- Validation et normalisation des mesures.
- Gestion de plusieurs stations et pièces.
- Historisation des mesures.
- API REST.
- Streaming temps réel via SSE.
- Détection des mesures invalides et indisponibles.
- Gestion des reconnexions.
- OpenAPI.
- Tests unitaires et d'intégration.

### Base de données

Privilégier PostgreSQL avec TimescaleDB si cela apporte une réelle plus-value pour les séries temporelles.

Prévoir des politiques de rétention, des agrégations temporelles et la possibilité d'exporter les données.

### Frontend

- Next.js 16 ou version stable pertinente.
- React 19.
- TypeScript.
- Tailwind CSS.
- Dashboard responsive.
- Graphiques historiques interactifs.
- Actualisation temps réel.
- Interface moderne et soignée.
- Affichage des unités et états des capteurs.
- Gestion de plusieurs stations à terme.

### Infrastructure

Je dispose déjà d'un cluster Kubernetes self-hosted avec Cilium, ainsi que Prometheus et Grafana.

Prévoir à terme :

- Mosquitto.
- Backend.
- PostgreSQL / TimescaleDB.
- Frontend.
- Secrets Kubernetes.
- Probes.
- Persistance.
- Monitoring.
- Déploiement déclaratif.

Aucune dépendance à un service payant externe.

## 8. Organisation prévisionnelle du repository

```text
HollyWeather/
├── firmware/
│   ├── hollyweather.yaml
│   ├── secrets.example.yaml
│   ├── components/
│   └── README.md
├── apps/
│   ├── backend/
│   └── frontend/
├── packages/
│   └── shared/
├── infrastructure/
│   ├── kubernetes/
│   └── mqtt/
├── docs/
│   ├── hardware.md
│   ├── wiring.md
│   ├── calibration.md
│   ├── troubleshooting.md
│   └── architecture.md
├── AGENTS.md
└── README.md
```

Tu peux adapter cette organisation si tu proposes une solution plus pertinente.

## 9. Méthode de collaboration agentique

Je souhaite que tu sois autonome sur le développement logiciel, mais très progressif sur les manipulations électroniques.

### Pour le logiciel

- Inspecter le repository et l'environnement avant d'agir.
- Créer les fichiers nécessaires.
- Respecter les bonnes pratiques d'engineering.
- Utiliser les documentations officielles.
- Exécuter les validations et tests disponibles.
- Corriger les erreurs rencontrées.
- Documenter les décisions techniques.
- Ne pas inventer les résultats des tests.
- Ne jamais commiter les identifiants Wi-Fi, MQTT ou OTA.

### Pour l'électronique

- Considérer que je suis un débutant absolu.
- Expliquer chaque manipulation physique.
- Utiliser des schémas de câblage lorsque cela facilite la compréhension.
- Indiquer précisément les broches, les tensions et le sens des connexions.
- Demander des photos du matériel lorsque nécessaire.
- Ne jamais supposer que deux modules visuellement similaires ont exactement le même brochage.
- Attendre ma confirmation après chaque étape matérielle.
- Ne pas me demander de connecter tous les capteurs simultanément.
- Ne pas passer à l'étape suivante avant d'avoir validé la précédente.

## 10. Roadmap

### Phase 1 — Mise en service de l'ESP32

1. Vérifier Python.
2. Installer ESPHome dans un environnement virtuel.
3. Vérifier la communication série sur COM5.
4. Créer un firmware minimal.
5. Compiler et flasher.
6. Valider le Wi-Fi et les logs.
7. Tester l'OTA.

### Phase 2 — Capteurs

Ajouter, tester et valider individuellement :

1. AHT20 + BMP280.
2. BH1750.
3. SGP41 avec compensation de température et d'humidité.
4. LD2410C.
5. INMP441.

### Phase 3 — ALPSTUGA

1. Étudier l'architecture électronique.
2. Valider l'adaptation du firmware.
3. Démonter l'appareil.
4. Identifier les points de connexion.
5. Vérifier les tensions.
6. Réaliser le câblage.
7. Récupérer les données.
8. Comparer les mesures avec l'affichage IKEA.

### Phase 4 — Télémétrie

1. Déployer Mosquitto.
2. Configurer MQTT.
3. Valider la réception des mesures.
4. Définir un contrat de données stable, versionné et documenté.

### Phase 5 — Application

1. Développer le backend.
2. Développer le stockage.
3. Développer le dashboard.
4. Déployer sur Kubernetes.
5. Mettre en place le monitoring.

### Phase 6 — Finalisation

1. Calibration.
2. Tests longue durée.
3. Optimisation énergétique.
4. Conception du boîtier.
5. Documentation définitive.

## Instruction de démarrage

Commence uniquement par la phase 1.

Inspecte d'abord l'environnement de travail et vérifie les outils disponibles. Mon ESP32 est déjà branché à mon PC Windows et reconnu sur COM5.

Prépare la structure initiale du projet et guide-moi ensuite dans l'installation d'ESPHome et le flash du premier firmware minimal.

N'essaie pas encore de construire le backend, le frontend ou de connecter les capteurs. Nous progresserons ensemble après validation de chaque étape.
