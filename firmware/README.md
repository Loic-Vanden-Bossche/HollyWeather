# Phase 1 — Mise en service de l’ESP32-S3

> **Station déployée le 25 décembre 2026.** La configuration complète est
> `station-wifi.yaml`. Les commandes de phase 1 plus bas utilisent le montage
> de banc et ne doivent pas servir à redéployer la station complète.
> Validation, compilation et transfert vérifié par COM5. Les deux sources
> du SGP41 dans le code généré sont celles de l’ALPSTUGA. Après redémarrage,
> les relevés COV et NOₓ et les distances positives ont repris sur MQTT.
> Voir les contrôles du [SGP41](../docs/sgp41.md) et du
> [radar](../docs/radar-ld2410c.md).

Ce guide décrit le firmware de la phase 1 avec les journaux sur UART0.
Pour le firmware actuel et son choix de connecteur de journaux, voir
[le guide du radar](../docs/radar-ld2410c.md#firmware).

Toutes les commandes PowerShell partent de la racine de HollyWeather. Utiliser
le port USB-C marqué **COM** et laisser la carte seule, sans capteur.

## Suivi

| Étape | Résultat |
|---|---|
| 1. Python | Python 3.12.10 64 bits disponible avec `py -3.12`. La commande `python` globale pointe vers 3.11.9. |
| 2. ESPHome | 2026.12.2 installé dans `.venv`. `pip check` ne signale aucun conflit. |
| 3. Série | CH343 sur COM5. esptool 5.7.0 a identifié un ESP32-S3 révision 0.2, une flash quad de 16 Mo et une PSRAM intégrée de 8 Mo. |
| 4. Firmware minimal | `esphome config` a validé le YAML avec les secrets locaux. |
| 5. Compilation et flash | ESP-IDF 6.1.1. Premier flash sur COM5 réussi, 783 344 octets écrits et vérifiés par esptool. |
| 6. Wi-Fi et journaux | Après correction des identifiants et second flash vérifié, connexion en 8 s et adresse DHCP reçue. Journaux lisibles sur COM5. |
| 7. Mise à jour OTA | Transfert chiffré sur TCP 3232 réussi en 5,66 s. Redémarrage, message v1.1 et reconnexion Wi-Fi confirmés sur COM5. |

Les capacités correspondent à **N16R8**. La lecture série ne donne pas la
référence commerciale exacte du circuit imprimé et ne valide aucun brochage.

## 1 et 2 · Recréer l’environnement si nécessaire

L'installation initiale est faite. Dans PyCharm, l'interpréteur du projet est
à sélectionner dans `.venv\Scripts\python.exe` si nécessaire. L'activation
du venv dans PowerShell est facultative.

```powershell
py -3.12 --version
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r firmware\requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m esphome version
```

## 3 · Identifier la carte

Fermer tout moniteur série qui utilise le port. Vérifier le numéro du CH343
après un changement de prise USB. La seconde commande redémarre la carte
sans réécrire la flash.

```powershell
.\.venv\Scripts\python.exe -m serial.tools.list_ports -v CH343
.\.venv\Scripts\python.exe -m esptool --port COM5 flash-id
```

## 4 · Préparer les secrets locaux

Le fichier `firmware/secrets.yaml` existe déjà sur ce PC. Ouvrir ce fichier
dans PyCharm, modifier uniquement `wifi_ssid` et `wifi_password`, puis enregistrer.
Utiliser un réseau accessible en 2,4 GHz. Conserver les apostrophes autour
des valeurs et doubler toute apostrophe présente dans une valeur.

L’[ESP32-S3](https://www.espressif.com/en/products/socs/esp32-s3) utilise
le 2,4 GHz. Un réseau qui partage son nom entre les bandes 2,4 et 5 GHz
convient. Le PC peut rester en Ethernet si le réseau local lui permet
de joindre la carte. Pour retrouver les identifiants déjà enregistrés,
voir le [guide Wi-Fi de Windows](https://support.microsoft.com/fr-fr/windows/experience/connectivity-networking/connect-to-a-wi-fi-network-in-windows).

Garder la clé `ota_key` pour les prochaines mises à jour. Sauvegarder le
fichier dans un emplacement privé. Les binaires compilés contiennent aussi
les secrets. Git ignore les deux.

Pour une **nouvelle carte** et en l'absence de fichier local uniquement,
créer `firmware/secrets.yaml` à partir de `firmware/secrets.example.yaml`.
Remplacer la valeur de `ota_key` par une clé aléatoire Base64 de 32 octets.
Pour une carte déjà programmée, restaurer sa clé d'origine.

Le fichier [hollyweather.yaml](hollyweather.yaml) cible l’ESP32-S3 avec
ESP-IDF et 16 Mo de flash. Les journaux passent par UART0 à 115200 bauds
pour utiliser le CH343 du connecteur COM. La PSRAM n’est pas nécessaire
pour ce premier test. Le firmware utilise le Wi-Fi et l'OTA chiffrée
sans API Home Assistant, serveur web ni MQTT.

## 5 · Valider et compiler

Utiliser le même terminal pour les commandes suivantes. Le préfixe court
évite la limite de longueur des chemins Windows sur ce PC. Ces variables
ne valent que pour la session PowerShell courante.

```powershell
$env:ESPHOME_ESP_IDF_PREFIX = 'C:\HW-idf'
$env:PYTHONUTF8 = '1'
$env:Path = "$PWD\.venv\Scripts;$env:Path"
$config = 'firmware\hollyweather.yaml'
esphome config $config
if ($LASTEXITCODE -ne 0) { throw 'Configuration invalide' }
esphome compile $config
if ($LASTEXITCODE -ne 0) { throw 'Échec de compilation' }
```

Le premier lancement télécharge les outils ESP-IDF. Après toute modification
du YAML ou des secrets, reprendre à la validation. Ne jamais flasher si la
compilation a échoué, même si un ancien binaire est présent.

### Premier flash par câble

Confirmer le port et l'accord de remplacement du programme actuel.
Garder la carte branchée jusqu'à la fin du transfert.

```powershell
esphome config $config
if ($LASTEXITCODE -ne 0) { throw 'Configuration invalide' }
esphome upload $config --device COM5
```

## 6 · Vérifier le démarrage

```powershell
esphome logs $config --device COM5
```

Chercher les messages de démarrage, la connexion au réseau et l'adresse IP
attribuée. Vérifier l'absence de redémarrages en boucle. Quitter avec
`Ctrl+C` pour libérer COM5. Garder les journaux privés.

Lors du premier essai, la carte a signalé `No networks found` et
`Probe Request Unsuccessful`. La recherche peut être filtrée sur le nom
configuré. Ces messages ne suffisent pas à conclure que la clé est erronée.
Vérifier le nom exact du réseau et la disponibilité du 2,4 GHz à proximité.
Après correction de `secrets.yaml`, une recompilation et un nouveau flash
par le câble ont permis la connexion. Le PC est resté en Ethernet. Retrouver
l'adresse IP dans les journaux à chaque essai car le bail DHCP peut changer.

## 7 · Tester l’OTA

Le premier test a remplacé le message de connexion par
`HollyWeather v1.1 - Wi-Fi connecte`. La carte a affiché ce message
environ cinq secondes après le redémarrage. Le serveur OTA exige le
chiffrement et la CLI a confirmé `Encrypted connection established` puis
`OTA successful`. Le journal série a ensuite confirmé la fin de la période
de surveillance du démarrage avec `Boot seems successful`.

Pour refaire le test, modifier le numéro dans le message et reprendre
la validation et la compilation de l'étape 5. Garder le câble pour
l'alimentation et les logs. Lancer le suivi série dans un second terminal
avant le transfert afin de voir le redémarrage.

```powershell
.\.venv\Scripts\python.exe -m esphome logs firmware\hollyweather.yaml --device COM5
```

Dans le premier terminal, utiliser l'adresse IP relevée à l’étape 6.

```powershell
$adresse = Read-Host "Adresse IP de HollyWeather"
esphome config $config
if ($LASTEXITCODE -ne 0) { throw 'Configuration invalide' }
esphome upload $config --device $adresse
```

Vérifier le nouveau message et la reconnexion au réseau sur le second terminal.

## Références

- [Installation d’ESPHome](https://esphome.io/install/) et [commandes de la CLI](https://esphome.io/guides/cli/)
- [Identification de la flash avec esptool](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/esptool/basic-commands.html#read-spi-flash-id-flash-id)
- [ESP32 et ESP-IDF](https://esphome.io/components/esp32/), [journal série](https://esphome.io/components/logger/), [Wi-Fi](https://esphome.io/components/wifi/) et [OTA chiffrée](https://esphome.io/components/ota/esphome/#encryption)
