# Changelog

Les changements notables du projet sont listés ici. Le format suit
[Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) et le projet suit le
[versionnage sémantique](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté

- Tops & flops du club : plus grosses perfs et contres, plus longues séries de
  victoires et de défaites, progressions, baisses et nombre de perfs et contres
  de la saison (route `GET /api/players/highlights`).
- Affiches des tops & flops : perfs et contres, séries, progressions et nombre
  de perfs et contres, chacune avec un top 3 et un flop 3
  (route `GET /api/graphics/highlights-poster/preview`).

### Corrigé

- Page joueur : les championnats individuels, comme le Championnat de France
  Vétérans, apparaissent dans l’onglet « Autres » au lieu d’être confondus avec
  le championnat par équipes.

## [1.1.0] - 2026-12-02

### Ajouté

- Accueil : menu des championnats (adultes, jeunes, vétérans, loisirs) et accès
  rapide aux équipes du club, avec une carte par équipe (route `GET /api/teams`).
- Critérium fédéral : page dédiée avec les tours, les échelons et les places.
- Menus par journée dans les calendriers des compétitions.
- Classement du club : points de début de saison.
- Page équipe : zones de montée et de descente dans le classement de poule,
  résultat V/N/D de chaque rencontre, points apportés (simples gagnés) et
  défaites de chaque joueur.

### Modifié

- Page joueur repensée, avec un bilan victoires/défaites sur toutes les
  compétitions.
- Classement du club repensé : tri sur les points virtuels, en-tête fixe au
  défilement, suppression des points gagnés dans le mois.
- Seules les équipes du club ont un lien vers leur page.

### Corrigé

- Points des parties calculés à partir des points mensuels de l'adversaire au
  jour de la rencontre.
- Coefficients des championnats appliqués : 0,5 pour les jeunes, 0,75 pour les
  vétérans.
- Points virtuels alignés sur l'application FFTT : seules les parties du mois
  en cours sont ajoutées aux points mensuels.
- Le bouton Retour de la page joueur fonctionne depuis le classement du club.

## [1.0.0] - 2026-12-01

Première version.

- API Fastify en TypeScript, avec un contrat OpenAPI, sur une base PostgreSQL
  (Drizzle) lancée avec Podman.
- Synchronisation avec l'API FFTT Smartping : saisons, divisions, poules,
  rencontres, feuilles de match, classements d'équipes et parties des joueurs.
- Interface web : calendriers, rencontres, équipes, joueurs et classement du
  club.
- Points des parties, meilleures performances, bilan de journée et texte de
  publication.
- Affiches des rencontres et des classements, générées dans le navigateur.
- Sécurité : clé d'API pour la synchronisation, en-têtes helmet, CORS et
  limitation du débit.
- Route `/health`, arrêt propre, tests d'intégration HTTP, lint et contrôle du
  formatage.

[1.1.0]: https://github.com/MPuissance-dev/TT-Api/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/MPuissance-dev/TT-Api/releases/tag/v1.0.0
