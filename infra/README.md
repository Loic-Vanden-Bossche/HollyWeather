# Déploiement de HollyWeather

L’ESP32 publie sur `192.168.8.58:31883` via le Wi-Fi et MQTT sur TLS. Mosquitto
reçoit les messages dans le namespace `hollyweather`. NestJS souscrit sur le
service interne `hollyweather-mqtt`, écrit les relevés dans SQLite puis PostgreSQL et les
diffuse au navigateur par SSE. L’USB peut encore servir à l’alimentation et
au diagnostic série.

[Tableau de bord](https://hollyweather.chbrx.com)

## Infrastructure

Le déploiement reprend ceux de HollyGaming. Le registre de la machine
`127.0.0.1:5297` sert une image épinglée par digest. L’ingress nginx utilise
l’émetteur `letsencrypt-production`, désactive le tampon pour le flux SSE et
vérifie la session Google avant de transmettre les requêtes vers l’application.
Le volume `hollyweather-history` sert de file d’attente persistante. Le déploiement
utilise une seule réplique et une session MQTT persistante, identifiée par
`hollyweather-history`. Mosquitto sauvegarde son état toutes les 30 secondes
et peut mettre en attente 20 000 messages pour le backend déconnecté.
Le port MQTT est réservé au réseau local et ne nécessite aucune redirection
Internet. Le serveur requiert l’authentification MQTT et distingue les droits
de publication de la station des droits de lecture du backend.

## Application mobile et notifications

L’ingress d’installation expose uniquement le manifeste et les neuf icônes à des chemins exacts.
Le tableau de bord, le service worker et l’API des alertes restent derrière Google.
Le serveur vérifie les abonnements toutes les cinq minutes et enregistre ses clés VAPID, les
abonnements, les réglages et les 60 derniers envois par appareil dans `/data/alerts.sqlite`
sur le volume persistant. Ce fichier est privé et séparé des exports. Le préserver lors des
migrations. Sa perte impose une nouvelle activation sur chaque appareil. Conserver une seule
réplique pour cet ordonnanceur.

La politique réseau autorise les sorties HTTPS vers les adresses IPv4 publiques. Le serveur
transmet les coordonnées du lieu surveillé à Open-Meteo et, en métropole, à
[l’API géographique de l’État](https://geo.api.gouv.fr/decoupage-administratif/communes).
Il consulte la [vigilance Météo-France](https://www.data.gouv.fr/datasets/vigilance-meteorologique).
L’API contrôle les destinations Web Push avant enregistrement. Les relais des navigateurs
reçoivent les messages chiffrés. Une réponse 404 ou 410 du relais retire l’abonnement.
Les sessions OAuth et les clés ne doivent jamais apparaître dans les journaux.

## Configuration et mise à jour

Pour une station sur un autre sous-réseau, renseigner `station_iot_ip` dans
`infra/station.auto.tfvars` (ignoré par Git). Terraform autorise cette adresse
IPv4 seule vers le broker. Si son bail DHCP change, mettre à jour cette valeur
et réappliquer le plan. Le routeur doit aussi permettre à la station de joindre
`192.168.8.58` sur le port TCP `31883` entre les deux réseaux locaux.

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
| `hollyweather-pg-admin` | `password` du compte de démarrage PostgreSQL |
| `hollyweather-postgres` | `password` du rôle applicatif créé lors de la première initialisation |
| `hollyweather-reader` | `password` du compte de lecture MQTT |
| `hollyweather-google-oauth` | `client-id`, `client-secret`, `cookie-secret` |

Les fichiers locaux de mise en service se trouvent dans `.data/deploy/`.
La clé de signature de la CA MQTT reste sur le poste. Pour renouveler le
certificat du broker, garder la même CA et conserver dans les SAN l’IP LAN
et `hollyweather-mqtt.hollyweather.svc.cluster.local`. Mettre à jour le Secret
puis redémarrer le déploiement MQTT pour charger le nouveau certificat.

## Historique et restauration

Avant une première bascule, sauvegarder SQLite à chaud avec `node:sqlite.backup`.
Le backend importe automatiquement les lignes de la file SQLite au démarrage
et toutes les deux secondes. Chaque lot validé dans PostgreSQL est retiré de
la file. La clé (mesure, horodatage) permet de rejouer un lot. Le temps est
celui de la réception en millisecondes Unix. Une coupure Wi-Fi peut créer des
lacunes et les messages remis en retard portent leur heure de réception.

PostgreSQL utilise `local-path-hdd2` (150 Gio demandés). Les tables mensuelles
conservent les valeurs brutes. La table `summary` contient les statistiques
par tranche de cinq minutes. Pour les longues périodes, les requêtes lisent les
tranches entières et recalculent les deux bords depuis les données brutes.

Construire la deuxième image avec `docker build -f infra/Dockerfile.archive infra`
et inscrire son digest dans `archive_image`. À la minute 17 de chaque heure,
le CronJob vérifie les archives sur `local-path-hdd4` (50 Gio demandés).
Il réécrit les journées UTC nouvelles ou incomplètes et contrôle le nombre de
lignes, les bornes et le SHA-256. Les fichiers Parquet contiennent `metric`,
`received_at_ms` et `value`. Les unités sont dans le [catalogue](../packages/shared/src/metrics.ts).
Les deux volumes résident sur le même nœud.

Pour obtenir une sauvegarde indépendante depuis PowerShell 7.4 ou supérieur,
utiliser un nom de fichier unique sur le poste, hors Git. Tester la restauration
sur une base vide et comparer `count(*)` de `samples` à `sum(n)` de `summary`.

```powershell
$archive = ".data/hollyweather-$(Get-Date -Format yyyyMMdd-HHmmss).dump"
kubectl -n hollyweather exec deploy/hollyweather-postgres -- pg_dump -Fc -U hollyweather hollyweather > $archive
pg_restore --exit-on-error --no-owner --no-acl -d hollyweather_restore $archive
```

## Connexion Google

OAuth2 Proxy protège la page, les API et le flux SSE via nginx. Son fichier
d’autorisation contient uniquement `l.vandenbossche.jouvet@gmail.com`.
Le projet Google Auth `hollyweather` est en mode Test avec cette même adresse
comme seul utilisateur de test. L’identifiant client Web dédié utilise
`https://hollyweather.chbrx.com/oauth2/callback` comme URI de redirection.
Le JSON du client et la clé de signature du cookie sont conservés dans
`.data/deploy/`, hors Git. Une modification du Secret OAuth nécessite le
redémarrage du déploiement `hollyweather-google-auth`.

Le [portail HollyWeather](portal/sign_in.html) et sa [page d’erreur](portal/error.html)
sont servis par le proxy. Terraform déclenche un redémarrage quand les modèles ou
la liste des comptes autorisés changent. Le bouton ouvre le site de Google avec les
seules permissions `openid email`. Google peut demander le consentement lors d’une
nouvelle connexion pour accorder le renouvellement en arrière-plan.

Le cookie `__Host-hollyweather` est limité à l’hôte, avec `Secure`, `HttpOnly` et
`SameSite=Lax`. Chaque renouvellement réussi reporte son expiration à 90 jours.
Le proxy tente le renouvellement à la première requête après 45 minutes. Nginx
relaie le cookie mis à jour. Pour les écrans qui gardent un flux SSE ouvert, le
tableau de bord interroge aussi `/oauth2/auth` toutes les dix minutes quand il est
visible et au retour au premier plan. Une interruption réseau entraîne une nouvelle
tentative. Un refus 401 ou 403 ramène au portail en conservant la destination.

Dans **Réglages → Se déconnecter**, la déconnexion s’applique au navigateur courant
et prévient les autres onglets. Les préférences locales sont conservées. Après une
longue absence, une suppression des cookies ou une
[révocation par Google](https://developers.google.com/identity/protocols/oauth2#expiration),
une nouvelle identification peut être nécessaire.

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


## Relais SMTP partagé

Le conteneur du tableau de bord peut lire la ConfigMap facultative `chbrx-smtp-hollyweather` au démarrage. Après validation du domaine et installation du relais, renouveler le pod lors de la prochaine livraison. La politique de sortie autorise uniquement le port 2528 de Postfix pour ce flux. Le futur client devra utiliser `SMTP_URL`, `SMTP_PORT`, STARTTLS obligatoire et vérifier le certificat avec `SMTP_CA_PEM`. Seul Postfix détient les identifiants Scaleway. L’expéditeur réservé est `noreply@hollyweather.chbrx.com`.

Aucune alerte météo n’est transférée par e-mail. Les abonnements Web Push, le firmware et MQTT restent inchangés.
