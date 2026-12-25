# Phase 2 · Radar de présence HLK-LD2410C

Le LD2410C passe en premier dans la phase 2. Les autres capteurs attendent
la pose de leurs connecteurs.

## Module identifié

Les photos du module reçu montrent le marquage `HLK-LD2410C V1.1` et
cinq broches mâles déjà soudées. Sur la face avec les deux antennes dorées,
les inscriptions se lisent de gauche à droite avec le connecteur en haut.

```text
TX   RX   OUT   GND   VCC
```

Le câblage utilise ce connecteur à cinq broches. Les pastilles rondes
sur l’autre face restent libres. Aucun raccordement n’a encore été confirmé.

## Caractéristiques et raccordement prévu

Hi-Link spécifie une alimentation à 5 V capable de fournir plus de 200 mA
pour le radar et des signaux UART à 3,3 V. Le débit d'usine est de 256 000
bauds, avec 8 bits de données, aucune parité et un bit d'arrêt.

| Broche repérée sur le radar | Raccordement prévu côté ESP32-S3 |
|---|---|
| VCC | Alimentation 5 V, sous réserve de confirmer la source et sa capacité |
| GND | GND commun |
| TX | GPIO18, qui reçoit |
| RX | GPIO17, qui émet |
| OUT | Laisser libre |

Le 5 V alimente VCC. Les GPIO17 et GPIO18 ne doivent recevoir que des
signaux à 3,3 V.
Toute modification du câblage se fait avec l’USB et toute autre alimentation
débranchés. Attendre la confirmation du montage avant de rebrancher l’USB.

### Montage sur la breadboard de 30 rangées

L’ESP32 est trop large pour laisser des trous accessibles des deux côtés.
Le poser à droite de la breadboard sur une surface sèche et isolante,
avec les ports USB vers soi. Orienter la breadboard comme sur la photo,
avec la rangée 30 et les lettres `a` à `j` vers soi.

Installer les cinq broches du radar dans la colonne `a`, de `a11` à
`a15`, avec `TX` en haut et `VCC` en bas. La face des antennes est
visible et le corps du module dépasse à gauche, ce qui laisse accès à
la colonne `e`. Sur chaque rangée, les trous `a` à `e` partagent un
contact. Utiliser un Dupont mâle–femelle par liaison, avec l’embout mâle
en colonne `e` et l’embout femelle sur la broche de l’ESP32.

```text
Radar          Breadboard                      ESP32 à côté
TX             a11 ─ b11 ─ c11 ─ d11 ─ e11 ── GPIO18
RX             a12 ─ b12 ─ c12 ─ d12 ─ e12 ── GPIO17
OUT            a13 ─ b13 ─ c13 ─ d13 ─ e13    libre
GND            a14 ─ b14 ─ c14 ─ d14 ─ e14 ── GND
VCC            a15 ─ b15 ─ c15 ─ d15 ─ e15    5 V à confirmer
```

En câblage direct, le premier fil relie `e14` à la broche `GND` en bas
à gauche de l’ESP32 quand les ports USB sont vers soi.

### Distribuer la masse et le 5 V par les rails

Le radar conserve une broche par rangée de `a11` à `a15`. Utiliser les
deux rails du côté droit, près de l’ESP32. Les rails sont de simples
connexions et doivent être reliés à une source pour fournir une tension.

| Rail | Côté ESP32 ou alimentation | Côté radar |
|---|---|---|
| Bleu `−` | `GND` de l’ESP32 | `e14` |
| Rouge `+` | Source 5 V confirmée | `e15` |

Utiliser deux trous distincts de la même section de chaque rail. Si un
rail est coupé en son milieu, les deux sections sont indépendantes.
Un fil mâle–femelle relie l’ESP32 au rail bleu et un fil mâle–mâle relie
ce rail à `e14`. Commencer par cette masse commune, USB débranché.
Laisser le rail rouge libre tant que le 5 V et sa capacité disponible
n'ont pas été vérifiés. Sur le montage actuel, une mesure à 0 V a été
signalée sur `5Vin` avec l’ESP32 alimenté par le port COM.

Après la masse et toujours hors tension, relier `e11` à la broche
marquée `18` de l’ESP32 et `e12` à celle marquée `17`. Chaque sortie
`TX` aboutit à l’entrée `RX` de l’autre carte. Les broches marquées
`TX` et `RX` sur l’ESP32 appartiennent à UART0 et restent libres pour
la liaison série avec le PC. Laisser `e13` libre. Une fois la source
5 V vérifiée, alimenter le rail rouge et relier un autre trou de sa
même section à `e15`.

## Firmware

[ld2410c.yaml](../firmware/ld2410c.yaml) configure l’UART et les mesures de
présence, de mouvement, de présence statique et de distance. Ce package est
inclus par `hollyweather.yaml`.

```yaml
packages:
  radar: !include ld2410c.yaml
```

Le radar communique sur une liaison distincte des journaux, configurés sur
`logger.hardware_uart: UART0` pour le connecteur COM et son CH343. Sur le
port USB natif, il faudrait remplacer cette option par `USB_SERIAL_JTAG`
puis recompiler et redéployer. Les journaux du radar sont identifiés par
la balise `radar`.

Quitter la zone du radar, revenir en marchant puis rester immobile pour
contrôler les états. Attendre le délai de retour à l’état « absent »
configuré dans le radar.

## Essais sur le montage

Le firmware radar a été validé, compilé et transféré par OTA chiffrée.
L’ESP32 a redémarré et retrouvé le Wi-Fi. Le premier montage n’a produit
aucune mesure reconnue. Une version temporaire de diagnostic a compté
des octets en réception sans confirmer de trame valide. Les connexions
côté ESP32 ont été confirmées sur place. Le fil blanc de `TX` va sur
`18`, le violet de `RX` sur `17`, le rouge sur `5Vin` et le noir sur
`GND`.

Après reconnexion sur COM5, l’ESP32 a retrouvé le Wi-Fi. Le diagnostic a
capturé 2 976 octets à 256 000 bauds, sans en-tête ou fin de trame LD2410C
reconnue. Un balayage des huit débits de 9 600 à 460 800 bauds a donné
le même résultat. Le diagnostic a modifié uniquement le débit de l’ESP32.
Le firmware normal à 256 000 bauds a ensuite été réinstallé par OTA.

### Alimentation séparée du radar

Avec l’USB et la source externe débranchés, retirer le fil qui relie
`5Vin` au rail rouge. Laisser l’ESP32 alimenté par USB pour les essais
ultérieurs. La source régulée externe alimente uniquement le radar.
Choisir une sortie de 5 V capable de fournir plus de 200 mA et vérifier
sa tension et sa polarité au multimètre avant raccordement.
Un deuxième port USB du PC peut fournir le 5 V au radar via un
adaptateur USB vers bornier `5 V / GND`.

```text
+5 V externe ── rail rouge ── VCC du radar
0 V externe ─── rail bleu ─── GND du radar
GND de l’ESP32 ─ rail bleu
```

Le rail rouge reste séparé de `5Vin`. Avant de relancer le test UART,
mesurer la tension continue entre deux trous libres des demi-rangées de
`GND` et `VCC`, radar branché et alimenté. Si le montage utilise les
rangées du schéma, placer la pointe noire en `e14` et la rouge en `e15`.

### Option avec le pont IN-OUT

Les marquages et le convertisseur CH343 de la carte reçue correspondent
à la famille YD-ESP32-S3. Sur le schéma YD-ESP32-S3 V1.4, une diode
isole la broche 5 V. Le pont `IN-OUT` permet de contourner cette diode
et de rendre la tension USB disponible sur cette broche. Confirmer la
révision, les pastilles et la tension sous charge avant de retenir cette
option. Avec le pont fermé, réserver `5Vin` à la sortie alimentée par USB
pour ce montage et laisser toute alimentation externe séparée de ce point.

- [Schéma YD-ESP32-S3 V1.4](https://github.com/vcc-gnd/YD-ESP32-S3/blob/main/5-public-YD-ESP32-S3-Hardware%20info/YD-ESP32-S3-SCH-V1.4.pdf)

### Retest après intervention sur le montage

Sur COM5, le LD2410C a transmis des distances de 31 à 179 cm pendant la
première écoute et plusieurs transitions de l’état de mouvement. Après
redémarrage de l’ESP32, le radar a de nouveau transmis des mesures.
ESPHome a lu la version du radar `2.44.25070917` à 256 000 bauds.
L’utilisateur a indiqué « 3 V » après le retest. Si `VCC` était relié
à `3V3`, cet essai valide la communication UART et laisse
l’alimentation 5 V spécifiée par Hi-Link à vérifier. Les transitions
de présence statique et de retour à l’absence restent à tester avec
l’alimentation prévue.

### Essai après fermeture du pont IN-OUT

L’utilisateur a confirmé l’intervention sur le pont. Sur COM5, l’ESP32
a reçu pendant 24 secondes des mesures de distance, avec des valeurs
non nulles de 31 à 119 cm, et des changements d’état de mouvement.
L’ESP32 était également joignable en Wi-Fi. La tension au radar n’a
pas été relevée pendant cet essai. La présence immobile et le retour
à l’absence restent à vérifier séparément.

## Contrôle de la distance en station

Le firmware filtre les distances avant la publication MQTT. Il faut une cible
présente et une distance positive et finie. Le serveur vérifie la présence
dans la session en cours. L’interface masque une distance dès la perte de
présence, à la déconnexion ou après 10 s sans nouvelle distance. Les anciennes
mesures restent dans les exports.

**Observation du 25 décembre 2026.** Lors de l’essai de sortie de champ,
29,9 secondes ont séparé une distance de 31 cm de la mesure suivante de 30 cm.
L’interface a retiré la distance puis l’a réaffichée. L’état de présence
est resté actif pendant l’essai.

Un intervalle sans distance ne prouve pas l’absence, le pilote peut
ignorer les valeurs identiques.

## Réglage de la chambre du 25 décembre 2026

**Mesures avant réglage.** Pendant 50 s de chambre vide, les 499 relevés
à 100 ms ont tous dépassé le seuil de mouvement de la zone la plus proche
(`g0`). Son énergie variait de 69 à 85 sur 100, avec une médiane de 77.
Aucun autre seuil de mouvement ou de présence statique n’a été dépassé
sur cette période. La cause physique de cet écho reste inconnue.

**Réglage enregistré dans le LD2410C.** Le seuil de mouvement `g0` est
passé de 50 à 92, soit 7 points au-dessus du maximum observé à vide.
La valeur a été relue après redémarrage du radar. La portée maximale
reste à la zone 8 en mouvement et en statique, avec un délai d’absence
de 5 s. Voici les valeurs relues, dans l’ordre des zones.

| Seuil | g0 | g1 | g2 | g3 | g4 | g5 | g6 | g7 | g8 |
|---|---|---|---|---|---|---|---|---|---|
| Mouvement | 92 | 50 | 40 | 30 | 20 | 15 | 15 | 15 | 15 |
| Statique | 0 | 0 | 40 | 40 | 30 | 30 | 20 | 20 | 20 |

Le mode ingénierie a été désactivé et `station-wifi.yaml` réinstallé.
Le firmware courant ne réécrit aucun seuil au démarrage. Pour annuler
ce réglage sur ce module, remettre uniquement `g0.move_threshold` à 50.
En cas de déplacement ou de remplacement du radar, mesurer à nouveau
les neuf zones à vide puis en présence d’une personne.

**Deuxième sortie, après le réglage matériel.** La présence s’est éteinte
après la sortie. Avant le retour, deux épisodes de 14,1 s et 9,9 s ont
été enregistrés sans distance positive sur le serveur. La cause de ces
deux épisodes n’a pas été établie.

**Confirmation dans le firmware.** Pour chaque nouvelle cible, la station
attend une distance positive et finie fournie pendant cette détection
avant de publier la présence, le mouvement ou la présence statique. La
confirmation intervient avant la limitation des distances à une par seconde.
La perte de cible efface la confirmation. Une distance inchangée ou
l’absence de nouvelle distance ne suffit pas à éteindre une présence
déjà confirmée.

**Simulation sur l’historique.** Sur l’heure se terminant à 21 h 23 min 27 s
(heure locale), 12 des 14 épisodes contenaient une distance positive.
Le critère écarte les deux épisodes du deuxième essai et conserve le retour,
dont la première distance a été enregistrée 7 ms après le signal de présence.
Ces délais sont ceux du serveur. L’historique ne contient ni les trames UART
brutes ni les distances filtrées avant publication.

**Contrôle après installation.** Après validation, compilation et transfert
vérifié de `station-wifi.yaml` sur COM5, les 20 lectures de l’API espacées
d’une seconde ont toutes indiqué une présence et une distance. Six ont
indiqué une présence statique sans mouvement.

**Limites.** La confirmation supplémentaire reste à vérifier en chambre
vide. Un écho avec distance valide peut encore être accepté. Une cible
sans distance valide dès l’entrée peut être manquée jusqu’à la première
distance positive. La précision des distances reste à comparer avec une
référence physique.

- [Manuel et caractéristiques Hi-Link du LD2410C](https://www.hlktech.com/en/Goods-239.html)
- [Broches de l’ESP32-S3-DevKitC-1](https://docs.espressif.com/projects/esp-idf/en/v5.2/esp32s3/hw-reference/esp32s3/user-guide-devkitc-1-v1.0.html#header-block)
- [Connexions internes d’une breadboard](https://learn.sparkfun.com/tutorials/how-to-use-a-breadboard/all)
- [Intégration LD2410 d’ESPHome](https://esphome.io/components/sensor/ld2410/)
