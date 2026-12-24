# HollyWeather

Lire [le cahier des charges](docs/cahier-des-charges.md) et le suivi dans
[le guide du firmware](firmware/README.md) avant de poursuivre.

- Travailler en français et respecter l'ordre des phases. S'en tenir à la phase validée par l'utilisateur.
- Vérifier les options dans la documentation officielle d'ESPHome. Utiliser le Python de `.venv` et exécuter `esphome config` avant toute compilation ou écriture. Recompiler après tout changement de configuration ou de secrets.
- Préserver la confidentialité de `firmware/secrets.yaml`, des journaux et des binaires. Ne jamais afficher les clés ni les versionner.
- Expliquer une seule manipulation matérielle à la fois et attendre la confirmation de l'utilisateur avant de poursuivre. Confirmer la cible et l'accord de l'utilisateur avant le premier flash.
- Ne pas déduire le brochage d'un module de son apparence. Couper l'alimentation avant de changer le câblage et vérifier les niveaux logiques. Ne jamais appliquer 5 V à un GPIO.
- Consigner les résultats observés séparément des hypothèses et des tests à réaliser.
