# Déploiement de HollyWeather

L’ESP32 publie sur `192.168.8.58:31883` via le Wi-Fi et MQTT sur TLS. Mosquitto
reçoit les messages dans le namespace `hollyweather`. NestJS souscrit sur le
service interne `hollyweather-mqtt`, écrit les relevés dans le PVC et les
diffuse au navigateur par SSE. L’USB peut encore servir à l’alimentation et
au diagnostic série.

[Tableau de bord](https://hollyweather.chbrx.com)

## Infrastructure

Le déploiement reprend ceux de HollyGaming. Le registre de la machine
`127.0.0.1:5297` sert une image épinglée par digest. L’ingress nginx utilise
l’émetteur `letsencrypt-production`, désactive le tampon pour le flux SSE et
vérifie la session Google avant de transmettre les requêtes vers l’application.
Le volume `hollyweather-history` conserve 24 h de données sur le nœud.
Le port MQTT est réservé au réseau local et ne nécessite aucune redirection
Internet. Le serveur requiert l’authentification MQTT et distingue les droits
de publication de la station des droits de lecture du backend.

Pour planifier une mise à jour à partir de la racine du dépôt avec le
kubeconfig de ce serveur :

```powershell
terraform -chdir=infra init
terraform -chdir=infra plan
terraform -chdir=infra apply
```

Le digest actuellement déployé est dans `release.auto.tfvars`. Pour une
nouvelle version, construire le `Dockerfile` en Linux amd64. L’image utilise
le verrou Yarn et embarque les dépendances de production de NestJS avec
l’export statique Next.js. Transférer
l’image vers le registre local comme pour HollyGaming et reporter le digest
dans ce fichier. Le registre sur le serveur est en lecture seule. La procédure
de publication de HollyGaming prépare les objets dans un registre de
construction avant de les transférer via SSH.

Le fichier d’état créé sur le poste est ignoré par Git. Conserver cette copie
pour administrer ce déploiement Terraform. Les Secrets Kubernetes sont
provisionnés séparément et leur contenu ne figure pas dans l’état.

| Secret | Clés utilisées |
|---|---|
| `hollyweather-mqtt` | `tls.crt`, `tls.key`, `passwords` haché par Mosquitto |
| `hollyweather-mqtt-ca` | `ca.crt` |
| `hollyweather-reader` | `password` du compte de lecture MQTT |
| `hollyweather-google-oauth` | `client-id`, `client-secret`, `cookie-secret` |

Les fichiers locaux de mise en service se trouvent dans `.data/deploy/`.
La clé de signature de la CA MQTT reste sur le poste. Pour renouveler le
certificat du broker, garder la même CA et conserver dans les SAN l’IP LAN
et `hollyweather-mqtt.hollyweather.svc.cluster.local`. Mettre à jour le Secret
puis redémarrer le déploiement MQTT pour charger le nouveau certificat.

## Connexion Google

OAuth2 Proxy protège la page, les API et le flux SSE via nginx. Son fichier
d’autorisation contient uniquement `l.vandenbossche.jouvet@gmail.com`.
Le projet Google Auth `hollyweather` est en mode Test avec cette même adresse
comme seul utilisateur de test. L’identifiant client Web dédié utilise
`https://hollyweather.chbrx.com/oauth2/callback` comme URI de redirection.
Le JSON du client et la clé de signature du cookie sont conservés dans
`.data/deploy/`, hors Git. Une modification du Secret OAuth nécessite le
redémarrage du déploiement `hollyweather-google-auth`.

[Configuration Google pour OAuth2 Proxy](https://oauth2-proxy.github.io/oauth2-proxy/configuration/providers/#google-auth-provider) · [Intégration OAuth dans nginx](https://kubernetes.github.io/ingress-nginx/examples/auth/oauth-external-auth/)

## Firmware

La configuration [station-wifi.yaml](../firmware/station-wifi.yaml) ajoute
le client MQTT et l’horloge SNTP à la station complète. Les valeurs
`mqtt_broker`, `mqtt_station_password` et `mqtt_ca` sont dans le fichier
local `firmware/secrets.yaml`. Utiliser le [guide ESPHome](../firmware/README.md)
pour valider, compiler puis transférer la configuration sur la carte déjà
identifiée. La capture des mesures USB reste disponible.

La station publie des valeurs numériques sur `hollyweather/v1/measure/+`,
des états radar `ON` ou `OFF` et sa disponibilité via `hollyweather/v1/status`.
La distance nécessite une cible détectée. Après un redémarrage, attendre
la stabilisation du SGP41 avant de rechercher les indices COV et NOₓ.

[Documentation ESPHome MQTT](https://esphome.io/components/mqtt/)

