# Phase 2 · Microphone I²S

Le microphone a été vendu comme INMP441 ou compatible MS3625. Vérifier
les marquages des deux faces et le type de barrette avant le câblage.
Le tableau associe les fonctions des broches. Leur ordre sur le
module reste à confirmer.

| Marquage attendu sur le micro | Destination prévue |
|---|---|
| VDD ou VCC | `3V3` de l’ESP32 |
| GND | Masse commune |
| SCK ou BCLK | Broche `4` de l’ESP32 |
| WS ou LRCLK | Broche `5` de l’ESP32 |
| SD ou DOUT | Broche `6` de l’ESP32 |
| L/R | Masse commune pour le canal gauche si la fiche du module le confirme |

Ce bus I²S utilise des broches distinctes du bus I²C et du radar.
Le fil d’alimentation du micro rejoint le 3,3 V des capteurs I²C.
Le 5 V du radar reste sur son propre rail. Couper l’alimentation avant
de modifier le câblage. Garder l’orifice acoustique dégagé.

## Mesures locales

Le [package ESPHome](../firmware/microphone-i2s.yaml) lit le canal
gauche à 16 kHz avec des mots I²S de 32 bits. Le composant
`sound_level` calcule le niveau RMS et celui de crête toutes les
deux secondes. Les journaux COM5 contiennent uniquement des valeurs
en dBFS. Les échantillons sont traités localement en mémoire.
Aucun enregistrement ni transfert d’échantillons sonores.
Une mesure absolue en dBA demanderait un étalonnage et une
pondération appropriée.

## Essai sur la carte

L’utilisateur a confirmé le câblage et `L/R` relié à la masse. Le
firmware a été validé, compilé et transféré par OTA chiffrée.
Après l’initialisation, les relevés sont arrivés toutes les deux
secondes sur COM5.

| Observation | Crête | RMS |
|---|---:|---:|
| Bruit ambiant avant l’essai | −39,0 dBFS | −44,9 dBFS |
| Fenêtre du premier claquement | −0,1 dBFS | −26,5 dBFS |
| Fenêtre du second claquement | ≈ 0 dBFS | −32,8 dBFS |
| Fenêtre suivante | −29,6 dBFS | −40,6 dBFS |

Les crêtes ont approché la pleine échelle lors du test rapproché.
Le radar et les trois adresses du bus I²C sont toujours détectés.
Le Wi-Fi a été rétabli et le journal a confirmé la fin de la
surveillance du démarrage.

- [Fiche technique INMP441 de TDK](https://invensense.tdk.com/wp-content/uploads/2015/02/INMP441.pdf#page=8)
- [Microphone I²S dans ESPHome](https://esphome.io/components/microphone/i2s_audio/)
- [Niveau sonore dans ESPHome](https://esphome.io/components/sensor/sound_level/)
