# Phase 2 · Module AHT20 + BMP280

Sur la photo du module reçu, avec la face des composants vers soi et le
connecteur en haut, les inscriptions se lisent de gauche à droite.

```text
SCL   GND   SDA   VDD
```

Le câblage reprend les broches prévues pour le bus I²C de HollyWeather.
Débrancher l’USB et toute autre alimentation avant de brancher les fils.

| Broche du module | Destination |
|---|---|
| SCL | GPIO9 de l’ESP32, marqué `9` |
| GND | Masse commune, sur un GND de l’ESP32 ou le rail bleu déjà relié à GND |
| SDA | GPIO8 de l’ESP32, marqué `8` |
| VDD | Broche `3V3` de l’ESP32 |

Le module utilise le 3,3 V. Le rail rouge du radar est réservé au 5 V.
Si les rangées 21 à 24 sont libres sur la breadboard du radar, placer
les quatre broches dans la colonne `a`, de `a21` pour SCL à `a24` pour
VDD. L’ordre est SCL, GND, SDA, VDD. Les fils peuvent partir des trous
`e21`, `e22`, `e23` et `e24` vers les destinations du tableau.

## Essai sur la carte

Le scan sur `GPIO8` et `GPIO9` a détecté `0x38` et `0x77`.
Le [package ESPHome](../firmware/aht20-bmp280.yaml) configure l’AHT20 à
`0x38` pour la température et l’humidité et le BMP280 à `0x77` pour
la pression. L’intervalle de lecture choisi est de 15 secondes.

Après compilation et transfert OTA chiffré, le journal COM5 a affiché
trois relevés successifs, espacés de 15 secondes.

| Température | Humidité relative | Pression atmosphérique |
|---|---|---|
| 26,93 °C | 35,91 % | 1 021,34 hPa |
| 27,17 °C | 34,72 % | 1 021,31 hPa |
| 27,38 °C | 35,02 % | 1 021,29 hPa |

Le firmware a aussi lu la version du radar après le redémarrage et s’est
reconnecté au Wi-Fi. Le test vérifie la lecture des capteurs et la
cohabitation sur l’ESP32. Les mesures sont brutes et leur exactitude
reste à comparer à des instruments de référence.

- [Brochage ESP32-S3-DevKitC-1](https://docs.espressif.com/projects/esp-idf/en/v5.2/esp32s3/hw-reference/esp32s3/user-guide-devkitc-1-v1.0.html#header-block)
- [Fiche technique BMP280 de Bosch](https://www.bosch-sensortec.com/media/boschsensortec/downloads/datasheets/bst-bmp280-ds001.pdf#page=7)
- [AHT20 dans ESPHome](https://esphome.io/components/sensor/aht10/)
- [BMP280 dans ESPHome](https://esphome.io/components/sensor/bmp280/)
