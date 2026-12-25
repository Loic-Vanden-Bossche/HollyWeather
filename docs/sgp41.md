# Phase 2 · SGP41

Le SGP41 sert à calculer les indices de composés organiques volatils
(COV) et d’oxydes d’azote (NOx). Les indices n’ont pas d’unité.
L’adresse I²C attendue est `0x59`, distincte du BH1750 (`0x23`),
de l’AHT20 (`0x38`) et du BMP280 (`0x77`).

## Câblage prévu

Vérifier sur le module reçu les inscriptions des broches et la barrette
avant de câbler. Choisir le 3,3 V commun aux capteurs I²C. Débrancher
l’USB et toute autre alimentation avant de déplacer les fils.

| Fonction sur le module | À partager avec les capteurs déjà en place |
|---|---|
| Alimentation | Ligne `3V3` de l’ESP32 |
| GND | Rail bleu relié à GND |
| SDA | Ligne `GPIO8` |
| SCL | Ligne `GPIO9` |

Voir le [schéma des connexions I²C partagées](bh1750-i2c.svg). Le
rail rouge du radar transporte le 5 V et reste distinct du 3,3 V.

## Essai prévu

Confirmer l’adresse réelle par le scan I²C, puis activer le composant
`sgp4x` avec les deux indices. Utiliser les mesures de température
et d’humidité de l’AHT20 pour la compensation. Tenir compte du
démarrage et de la stabilisation des indices avant d’interpréter
les premières valeurs.

## Premier essai

Sur COM5, le scan a retrouvé `0x23`, `0x38` et `0x77`.
Aucun périphérique n’a répondu à `0x59`. Le
[package SGP41](../firmware/sgp41.yaml) a été validé et compilé avec la
compensation par l’AHT20 dans une configuration locale d’essai. Il reste à
vérifier le câblage et à obtenir une réponse à `0x59` avant activation
dans le firmware principal.

Après retour de COM5, un second scan a retrouvé les mêmes trois
adresses. L’ESP32 s’est reconnecté au Wi-Fi. Le prochain contrôle
consiste à mesurer la tension continue entre VCC et GND directement
sur les rangées du SGP41, puis à vérifier les deux fils I²C. La tension
attendue pour ce montage est d’environ 3,3 V.

## Essai réussi

Le scan suivant a détecté `0x59` sur COM5 en plus des trois adresses
existantes. Après transfert OTA chiffré du firmware d’essai, ESPHome a
identifié le composant comme un **SGP41**. Le pilote a terminé sa
stabilisation de 90 échantillons, puis publié **COV = 18, 18 et 19** et
**NOx = 1** sur trois relevés espacés de 15 secondes.

La compensation du premier essai était configurée avec `ambient_temperature` et
`ambient_humidity`, les deux mesures fournies par l’AHT20. Le package
est inclus dans le firmware principal, dont la compilation a produit
le même identifiant de configuration que le firmware testé. Le radar, les mesures I²C
existantes, les niveaux sonores et le Wi-Fi ont continué à répondre.
Ces premières valeurs servent à valider la lecture des indices.

## Station avec ALPSTUGA

Dans `station.yaml` et `station-wifi.yaml`, les deux entrées du SGP41 sont
`alpstuga_temperature` et `alpstuga_humidity`. Elles proviennent du SEN63C.
Si une entrée cesse de remonter pendant 30 s, elle devient indisponible.
Le pilote ESPHome 2026.12.2 utilise alors 25 °C pour une température absente
ou 50 % pour une humidité absente. La lecture suivante rétablit la compensation
mesurée. Le montage de banc autonome garde les entrées AHT20.

Les indices publiés avant le changement restent dans l’historique.
Le changement de source ne constitue pas un étalonnage des gaz.

- [Fiche technique Sensirion SGP41](https://sensirion.com/media/documents/5FE8673C/61E96F50/Sensirion_Gas_Sensors_Datasheet_SGP41.pdf)
- [Composant SGP4x dans ESPHome](https://esphome.io/components/sensor/sgp4x/)
