# PickupCalculator

Calculateur de micros pour guitare électrique : paramétrage du bobinage et visualisation de la courbe de fréquence avec pic de résonance et limites de confort.

## Fonctionnalités

- Modèle physique du micro (RDC, inductance, capacité parasite) avec circuit de charge complet (pot de volume, pot de tone + condensateur, capacité du câble, entrée d'ampli)
- Courbe de réponse en fréquence 20 Hz – 20 kHz, calcul temps réel pendant le déplacement des curseurs
- 6 zones de confort éditables (basse → aigu-haut) avec vérification de conformité
- Comparaison superposée de plusieurs configurations avec tableau récapitulatif
- Spectrogramme paramétrique (évolution du spectre selon un paramètre balayé)
- Réponse temporelle (échelon) du système résonant
- Presets : single-coil vintage, PAF, hot humbucker, Tele bridge, P-90
- Export/import JSON, sauvegarde locale automatique, PWA installable (PC et mobile), 100 % local sans back-end

## Utilisation

Ouvrir `index.html` dans un navigateur, ou servir le dossier puis installer l'application depuis le navigateur (bouton « Installer » / « Ajouter à l'écran d'accueil »).

## Modèle

Voir `README` du code (`physics.js`) : les grandeurs RDC, L et C sont des estimations basées sur des valeurs réelles de micros courants ; elles sont surchargeables manuellement en mode expert.
