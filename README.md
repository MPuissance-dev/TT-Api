## Commandes utiles

### Mise à jour des packages

```bash
npm update
npx npm-check-updates -u && npm install
```

### Typage et lint

```bash
npm run typecheck     # TypeScript 7 : src/ (strict) puis web/ (tsconfig.web.json)
npm run lint          # ESLint sur src/ et web/
npm run format:check  # Prettier en vérification (npm run prettier pour corriger)
```

L'interface `web/app.js` reste en JavaScript : elle est vérifiée via JSDoc
(`// @ts-check`) avec `tsconfig.web.json`, en mode non strict. Ce fichier est à
la racine pour ne pas être servi par `@fastify/static`.

Le projet utilise **TypeScript 7 et TypeScript 5.9 côte à côte**, comme le
recommande l'annonce de TypeScript 7. La raison est que les outils ne
supportent pas encore TS 7 : `typescript-eslint` exige TS < 6.1 et
`openapi-typescript` exige TS 5.

- `typescript` est figé en 5.9.3, et c'est la version que résolvent les outils
  et l'éditeur ;
- `typescript7` est un alias npm vers TypeScript 7, utilisé uniquement par
  `npm run typecheck`.

Attention : `npx tsc` invoque **TypeScript 5.9**. Pour vérifier le projet avec
TypeScript 7, passer par `npm run typecheck`. Les deux versions compilent le
projet sans erreur aujourd'hui.

Quand `typescript-eslint` supportera TS >= 7.1
([issue #10940](https://github.com/typescript-eslint/typescript-eslint/issues/10940))
et `openapi-typescript` TS 7, l'alias pourra être retiré et `typescript`
repasser en 7.

### Drizzle

Les commandes suivantes utilisent la configuration définie dans `drizzle.config.ts`.
Assure-toi que `DATABASE_URL` est bien renseignée avant de les lancer.

```bash
# Créer/démarrer PostgreSQL en local via Podman
npm run db:local:up

# Préparer complètement la base locale (Podman + migrations + seed)
npm run db:local:setup

# Générer une migration à partir du schéma Drizzle
npm run db:generate

# Appliquer les migrations sur la base
npm run db:migrate

# Réinitialiser puis reseed la base de données
npm run db:seed

# Ouvrir Drizzle Studio
npx drizzle-kit studio
```

### Comment fonctionne Drizzle dans ce projet

Ce projet utilise **Drizzle ORM** avec **PostgreSQL**.

- Les tables sont déclarées dans `src/db/schemas/`
- Les relations sont centralisées dans `src/db/relations.ts`
- Les exports de schéma sont regroupés dans `src/db/schemas/index.ts`
- La connexion PostgreSQL et l'instance Drizzle sont définies dans `src/db/index.ts`
- Les migrations SQL générées sont stockées dans `migrations/`

En pratique, Drizzle sert ici à faire le lien entre :

1. **Le schéma TypeScript** défini dans `src/db/schemas`
2. **Les migrations SQL** générées par `drizzle-kit`
3. **La base PostgreSQL** utilisée par l'application

### Utilisation en local

Le projet fournit un script Podman pour éviter de créer la base à la main.

Commandes principales :

```bash
npm run db:local:up
npm run db:local:down
npm run db:local:status
npm run db:local:logs
npm run db:local:reset
```

La configuration locale par défaut est :

```bash
DATABASE_URL=postgres://postgres:postgres@localhost:5433/mellinet-DB
```

Si tu veux tout préparer en une seule commande :

```bash
npm run db:local:setup
```

Cette commande :

1. crée ou démarre un conteneur Podman `tt-postgres`
2. attend que PostgreSQL soit prêt
3. applique les migrations Drizzle
4. recharge les données de démo

Ensuite, tu peux lancer l'API normalement avec :

```bash
npm start
```

### Workflow recommandé quand tu modifies le schéma

Quand tu ajoutes ou modifies une table :

1. Modifier ou ajouter le fichier de schéma dans `src/db/schemas/`
2. Exporter le schéma dans `src/db/schemas/index.ts` si nécessaire
3. Mettre à jour `src/db/relations.ts` si de nouvelles relations sont ajoutées
4. Générer une migration avec `npm run db:generate`
5. Appliquer la migration avec `npm run db:migrate`
6. Mettre à jour le seed si les données de démo doivent suivre le nouveau schéma

### À quoi servent les commandes

- `npm run db:generate` compare le schéma Drizzle actuel et génère un nouveau fichier SQL dans `migrations/`
- `npm run db:migrate` applique les migrations en attente sur la base cible
- `npm run db:seed` vide les tables gérées par le seed puis réinjecte des données de démo
- `npx drizzle-kit studio` ouvre une interface de navigation pour inspecter les tables localement

### Notes utiles

- `db:generate` sert quand **le schéma change**
- `db:migrate` sert quand **tu veux synchroniser la base avec les migrations**
- `db:seed` est pratique pour repartir d'un jeu de données cohérent en local
- Le projet charge sa configuration via `dotenv` : copier `.env.example` en `.env` à la racine puis le compléter
- `db:local:reset` supprime puis recrée complètement la base PostgreSQL locale
- `db:local:destroy` supprime le conteneur Podman et son volume persistant

## Modèle de données

### Saisons et phases

Le championnat par équipes se joue en deux phases par saison (septembre à décembre,
puis janvier à mai). La table `seasons` porte le libellé de la saison (`2025/2026`)
et chaque `division` référence une saison et une phase.

Les identifiants FFTT sont donc uniques **par saison**, jamais globalement :

- `divisions` : unique sur `(fftt_id, season_id, phase)`
- `pools` : unique sur `(fftt_id, division_id)`
- `encounters` : unique sur `(fftt_id, pool_id)`

Une équipe garde en revanche la même identité d'une saison à l'autre : elle est
identifiée par `(club_id, normalized_name)`, car la FFTT réattribue les
identifiants d'équipe à chaque phase. Le champ `teams.fftt_id` n'est qu'un
attribut informatif rafraîchi à chaque synchronisation.

### Parties d'une rencontre

Les parties (simples et doubles) sont stockées dans une seule table
`encounter_matches`. Un double n'est qu'une partie avec un second joueur de
chaque côté, ce qui évite de dupliquer les colonnes de score et permet de
retrouver toutes les parties d'un joueur en une seule requête.

- `number` est la position de la partie sur la feuille de match, et
  `(encounter_id, number)` est unique : une resynchronisation met à jour les
  parties au lieu de les empiler ;
- `winner` vaut `null` quand la partie n'a pas été jouée, ce qui est la manière
  dont la FFTT publie un forfait ;
- les identifiants de joueurs sont nullables : un adversaire non licencié sous
  le club déclaré ne peut pas être rapproché, la partie est quand même conservée ;
- `set_details` conserve le détail manche par manche tel que publié.

Les parties, la composition et le classement de poule proviennent de la feuille
de match déjà téléchargée : aucun appel FFTT supplémentaire n'est nécessaire.

### Identité d'une rencontre

Une rencontre est identifiée par sa confrontation : `poule + équipe domicile +
équipe extérieur`. Ni la date ni le `renc_id` FFTT n'entrent dans cette clé, car
la date change en cas de report et le `renc_id` n'est publié qu'une fois le match
joué. Un match reporté ou dont le résultat vient d'être publié est donc mis à
jour, jamais dupliqué.

### Points gagnés ou perdus

La page d'un joueur (`GET /api/players/:playerId`) donne, pour chaque partie en
simple, les points gagnés ou perdus selon le barème FFTT
(`src/modules/players/points.ts`), leur somme par rencontre et sur la phase.

- Les points utilisés sont ceux imprimés sur la feuille de match (`M 1821pts`),
  stockés dans `encounter_lineup.points` : ce sont eux qui servent au calcul
  officiel, pas les points actuels du joueur.
- Une victoire contre un joueur mieux classé est une perf, une défaite contre un
  joueur moins bien classé une contre ; à égalité le barème est le même.
- Les doubles ne comptent pas. Le coefficient est 1 (championnat par équipes
  adultes), les autres compétitions ne sont pas encore distinguées.
- Si les points d'un des deux joueurs manquent sur la feuille, la partie n'est
  pas comptée (`pointsDelta: null`).

### Top perfs d'une journée

`GET /api/encounters/top-performances?dayNumber=3` renvoie les plus grosses perfs
des joueurs du club suivi (`FFTT_CLUB_NUMBER`) sur une journée
(`src/modules/encounters/top-performances.ts`) :

- une perf est une victoire en simple contre un adversaire qui a strictement plus
  de points, d'après les points de la feuille de match ;
- les perfs sont classées par écart de points décroissant, 3 par défaut
  (`limit`, jusqu'a 10) ; un même joueur peut apparaître plusieurs fois ;
- `season` et `phase` valent par défaut la saison et la phase en cours, pour ne
  jamais mélanger la même journée des deux phases ;
- les manches (`setsFor`, `setsAgainst`) sont comptées à partir du détail des
  manches : la FFTT ne publie que le point rapporté à l'équipe (1-0).

### Classement du club et points virtuels

`GET /api/players/ranking` (page **Classement du club** de l'interface web)
classe les joueurs du club suivi (`FFTT_CLUB_NUMBER`) par points virtuels, ou
par progression avec `sort=seasonPoints` / `sort=pendingPoints`.

- Les points mensuels (`pointm`) et de début de saison (`initm`) viennent de la
  liste des licenciés du club (`xml_licence_b.php`), déjà téléchargée à chaque
  synchronisation, et sont stockés sur `players`.
- Les parties individuelles de la saison, toutes compétitions confondues, sont
  stockées dans `player_games` : `xml_partie_mysql.php` donne les parties
  validées avec les points publiés (`pointres`), `xml_partie.php` (SPID) toutes
  les parties, y compris celles pas encore validées. Une partie SPID absente des
  parties validées (rapprochement par `idpartie`, à défaut par date et
  adversaire) est en attente.
- Points virtuels = points mensuels + valeur des parties en attente, calculée
  avec le barème FFTT x coefficient de l'épreuve à partir des points mensuels du
  joueur (`src/modules/players/virtual-points.ts`). Un classement mensuel prend
  les parties jouées jusqu'au 4 : à partir du 5, les parties en attente des mois
  précédents s'ajoutent aux points de référence.
- `pendingPoints` : progression depuis le dernier classement mensuel ;
  `seasonPoints` : points publiés des parties validées de la saison + parties en
  attente. Les forfaits et les parties contre « Absent » ne comptent pas.
- Seuls les licenciés traditionnels (`type` T) du club sont concernés : deux
  requêtes FFTT par joueur (environ 180 pour 90 compétiteurs). `playerGames:
  false` dans le corps de la synchronisation saute cette étape.
- Limite : une partie validée après la publication du classement mensuel n'est
  ni en attente ni dans `pointm` ; elle n'est comptée qu'au classement suivant.

## Synchronisation FFTT

Les routes de synchronisation sont protégées par une clé d'API
(`FFTT_SYNC_API_KEY`) à passer dans l'en-tête `Authorization: Bearer`. Tant que
cette variable n'est pas définie, elles répondent 503 ; une clé absente ou
fausse donne 401. Elles sont aussi limitées à 10 appels par 15 minutes et par
IP (tentatives refusées comprises), au-delà de quoi elles répondent 429.

```bash
curl -X POST http://localhost:3000/api/fftt/synchronization \
  -H 'content-type: application/json' \
  -H "authorization: Bearer $FFTT_SYNC_API_KEY" \
  -d '{"clubNumber": "44123456"}'
```

Depuis l'interface web, le bouton **Synchroniser FFTT** de l'en-tête lance la
même requête avec les valeurs par défaut, affiche un loader pendant
l'opération puis le résumé, et recharge la page courante. La case **Tout
re-télécharger** envoie `force: true`. Au premier clic, l'interface demande la
clé d'API et la garde dans le `sessionStorage` de l'onglet ; une clé refusée est
oubliée et redemandée au clic suivant.

Une seule rencontre peut aussi être resynchronisée, par exemple quand sa feuille
de match vient d'être publiée ou corrigée (bouton **Resynchroniser cette
rencontre** sur la page d'une rencontre) :

```bash
curl -X POST http://localhost:3000/api/fftt/encounters/<id>/synchronization \
  -H "authorization: Bearer $FFTT_SYNC_API_KEY"
```

Seules la liste des rencontres de sa poule, sa feuille de match et les effectifs
des deux clubs sont téléchargés, en une seconde environ. Le classement de la
poule n'est pas rafraîchi : la prochaine synchronisation complète s'en charge.
Une rencontre inconnue renvoie 404.

Corps de requête (tous les champs sont optionnels) :

- `clubNumber` : par défaut la valeur de `FFTT_CLUB_NUMBER`
- `season` : par défaut la saison en cours, au format `2025/2026`
- `phase` : par défaut la phase déduite du libellé de division, sinon de la date
- `verifyAccess` : vérifie l'autorisation de l'application auprès de la FFTT
- `force` : re-télécharge aussi les feuilles de match déjà complètes et les
  clubs déjà connus (voir ci-dessous)
- `playerGames` : télécharge les parties individuelles des joueurs du club pour
  les points virtuels (défaut `true`)

Par défaut la synchronisation est incrémentale :

- la feuille d'une rencontre déjà enregistrée comme jouée, avec ses parties, et
  dont le score publié n'a pas changé n'est pas re-téléchargée (compteur
  `skippedSheets` du résumé). Une rencontre forfait sans parties publiées est
  toujours re-téléchargée, tout comme une feuille enregistrée sans les points
  des joueurs (antérieure à leur prise en compte) ;
- un club adverse déjà en base n'est pas re-cherché auprès de la FFTT (seul le
  club synchronise est rafraîchi) ;
- conséquence : les points des joueurs adverses ne sont rafraîchis que lorsqu'une
  de leurs feuilles est téléchargée. `force: true` (ou une resynchronisation de
  la rencontre) permet de prendre en compte une correction de feuille qui ne
  change pas le score final.

### Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `DATABASE_URL` | Connexion PostgreSQL |
| `PORT` | Port d'écoute de l'API |
| `HOST` | Interface d'écoute (défaut `localhost`). `0.0.0.0` pour un conteneur ou un accès depuis le réseau |
| `FFTT_APPLICATION_CODE` | Code application fourni par la FFTT |
| `FFTT_PWD` | Mot de passe de l'application FFTT |
| `FFTT_SERIE` | Série associée à l'application FFTT |
| `FFTT_CLUB_NUMBER` | Numéro du club suivi (ex. `12440004`), utilisé par défaut à la synchronisation et pour mettre en avant ses équipes et victoires sur les affiches |
| `FFTT_MAX_CONCURRENT_REQUESTS` | Requêtes FFTT simultanées au maximum (défaut 4) |
| `FFTT_ATTEMPTS` | Nombre de tentatives par requête, la première comprise (défaut 5) |
| `FFTT_MIN_REQUEST_INTERVAL_MS` | Délai minimum entre deux requêtes FFTT (défaut 200) |
| `FFTT_RATE_LIMIT_COOLDOWN_MS` | Pause appliquée sur un HTTP 429 sans `Retry-After` (défaut 15000) |
| `FFTT_SYNC_API_KEY` | Clé d'API exigée par les routes de synchronisation ; sans elle, ces routes sont désactivées (503). Générer par exemple avec `openssl rand -hex 32` |
| `CORS_ORIGINS` | Origines autorisées à appeler l'API depuis un autre site, séparées par des virgules (ex. `https://club.example`). Par défaut aucune : l'interface web, servie par l'API, n'en a pas besoin |

### Sécurité HTTP

- En-têtes de sécurité posés par `@fastify/helmet`, dont une CSP limitée à
  l'origine de l'API (styles inline, polices et images `data:`/`blob:`
  autorisés pour l'interface et l'export des affiches).
- Limite globale de 300 requêtes par minute et par IP (`@fastify/rate-limit`).
  Derrière un reverse proxy, toutes les requêtes partagent l'IP du proxy :
  il faudra alors activer `trustProxy` dans Fastify.

### Supervision et arrêt

- `GET /health` répond `200 {"status":"ok"}` si la base répond, `503` sinon.
  Cette route n'est pas soumise à la limite de requêtes.
- Sur `SIGINT`/`SIGTERM`, le serveur cesse d'accepter des connexions, termine
  les requêtes en cours puis ferme le pool PostgreSQL.

### Mise à jour incrémentale

Une synchronisation n'est jamais un import : elle réconcilie l'existant.

- une rencontre programmée qui vient d'être jouée voit son statut, son score, sa
  date et sa composition actualisés sur la même ligne ;
- la composition d'équipe est remplacée par celle publiée par la FFTT : un joueur
  retiré de la feuille de match quitte la composition ;
- les parties et le classement de la poule sont réconciliés de la même manière ;
- une équipe qui quitte une poule est détachée de cette poule ;
- les points des joueurs du club sont rafraîchis à chaque passage, ceux des
  adversaires à chaque téléchargement de leur effectif ;
- si la feuille de match est illisible ou absente, la rencontre est quand même
  mise à jour et la composition déjà enregistrée est conservée.

### Horaires des rencontres

La FFTT ne publie que le **jour** d'une rencontre, jamais son heure. Pour le
championnat senior, l'heure est déduite du niveau de la division
(`src/modules/divisions/schedule.ts`) :

| Niveau | Heure |
| --- | --- |
| Pré-Nationale | 17h00 |
| Régionale | 14h30 |
| Départementale | 8h30 |

Une heure publiée par la FFTT n'est jamais écrasée. Les autres niveaux et
catégories restent à minuit, ce qui signifie « heure inconnue » : l'affiche
n'affiche alors que le jour. Les dates sont des heures locales de Paris stockées
telles quelles (sans fuseau). Après un changement de ces horaires, relancer la
synchronisation met à jour les rencontres existantes.

### Robustesse et coût des appels

Le client FFTT retente automatiquement une requête en cas de panne passagère
(timeout, coupure réseau, HTTP 408/429/5xx) avec un délai qui double à chaque
échec. Une réponse 4xx ou une erreur fonctionnelle renvoyée dans le XML ne sont
jamais retentées : elles ne réussiront pas davantage à la tentative suivante.
Chaque tentative recalcule sa signature, car la FFTT refuse un horodatage rejoué.

Le nombre de requêtes simultanées est plafonné au niveau du client, et les
feuilles de match d'une poule sont téléchargées par lots pendant que les
écritures restent séquentielles.

Le débit est lissé en plus de la concurrence : deux requêtes sont toujours
séparées d'au moins `FFTT_MIN_REQUEST_INTERVAL_MS`, ce qui évite les rafales.
Sur un HTTP 429, c'est tout le client qui est mis en pause, et pas seulement la
requête refusée : le délai annoncé par l'en-tête `Retry-After` est respecté, ou
à défaut `FFTT_RATE_LIMIT_COOLDOWN_MS`. Les requêtes en attente repartent une
fois ce délai écoulé.

Le volume d'appels est par ailleurs limité à la source : les poules d'une
division sont filtrées à partir des liens de résultats des équipes du club, donc
le classement des poules où le club ne joue pas n'est jamais téléchargé. Le
filtre est abandonné quand aucun lien ne nomme de poule, le classement redevenant
alors le seul moyen d'identifier les poules concernées.

Les effectifs des clubs adverses ne sont plus téléchargés pour toute la poule :
un effectif n'est chargé que lorsqu'une feuille de match en a besoin, et une
seule fois par synchronisation. Concrètement, un club adverse que l'on n'a pas
encore rencontré n'est pas téléchargé du tout.

### Organisation du code

| Fichier | Rôle |
| --- | --- |
| `synchronizer.ts` | Point d'entrée : saison, club, puis boucle sur les divisions |
| `sync/context.ts` | État partagé d'une synchronisation (caches, compteurs, résolution des clubs et des licences) |
| `sync/divisions.ts` | Déduction des divisions à partir des liens de résultats des équipes |
| `sync/pools.ts` | Poules, classements, équipes et composition des poules |
| `sync/encounters.ts` | Rapprochement des équipes d'une rencontre puis écriture |
| `sync/sheet.ts` | Lecture de la feuille de match : composition, positions et parties |
| `sync/repository.ts` | Tous les `INSERT ... ON CONFLICT`, utilisables dans ou hors transaction |
| `shared/retry.ts` | Nouvelle tentative avec délai exponentiel |
| `shared/concurrency.ts` | Limitation du nombre d'opérations simultanées |

Les appels HTTP à la FFTT sont toujours effectués **avant** l'ouverture d'une
transaction : aucun verrou PostgreSQL n'est détenu pendant une attente réseau.
Une rencontre et sa composition sont écrites dans une seule transaction, de sorte
qu'un incident ne laisse jamais un match "joué" sans sa composition.

## Génération d'images

Le module `src/modules/graphics/` transforme les rencontres en affiches prêtes à
publier. Le serveur produit seulement un document HTML autonome (CSS et polices
inlinés) ; c'est l'**interface web** qui l'affiche puis le convertit en PNG dans
le navigateur, avec [modern-screenshot](https://github.com/qq15725/modern-screenshot).
Le serveur n'a donc besoin d'aucun navigateur en production.

Depuis le calendrier, les liens **Affiche** et **Top perfs** d'une journée
ouvrent la page `#/poster` : choix de l'affiche (rencontres ou top perfs), du format, titre et sous-titre optionnels, aperçu à l'échelle
et bouton **Télécharger le PNG**. L'image est capturée à la taille exacte du
format, quelle que soit la réduction de l'aperçu à l'écran.

Depuis la page **Classement du club** (`#/ranking`), le lien **Affiche du top 5**
ouvre l'affiche des meilleures progressions du mois (points virtuels gagnés
depuis le dernier classement mensuel).

La librairie est installée via npm et servie telle quelle sous
`/vendor/modern-screenshot/`, sans étape de build.

### Endpoint

| Méthode | Route | Réponse |
| --- | --- | --- |
| `GET` | `/api/graphics/encounters-poster/preview` | `text/html` |
| `GET` | `/api/graphics/top-performances-poster/preview` | `text/html` |
| `GET` | `/api/graphics/monthly-progression-poster/preview` | `text/html` |

Paramètres en query string : `dayNumber` (obligatoire pour les top perfs),
`season`, `phase`, `category`, `format`, `title`, `subtitle`. L'affiche des
progressions du mois accepte seulement `format`, `title`, `subtitle` et `limit`
(1 à 10, 5 par défaut) ; elle ne retient que les joueurs en progression
(`pendingPoints > 0`). Les affiches
partagent le même cadre (`templates/poster-shell.ts` : fond, en-tête, logo et
pied). C'est aussi la façon la plus rapide d'itérer sur
le design dans un vrai navigateur :

```bash
open 'http://localhost:3000/api/graphics/encounters-poster/preview?dayNumber=3&format=instagram-story'
```

### Formats disponibles

| Nom | Dimensions | Rencontres affichées |
| --- | --- | --- |
| `instagram-square` | 1080x1080 | 9 |
| `instagram-portrait` (défaut) | 1080x1350 | 9 |
| `instagram-story` | 1080x1920 | 9 |
| `facebook-square` | 1200x1200 | 9 |
| `facebook-link` | 1200x630 | 9 (sur deux colonnes) |

Tous les formats reprennent le design du portrait Instagram (mise en page
`dense`) : nom des équipes, score, division et horaire, sans club ni
composition. Seule la taille du texte change d'un format à l'autre, et
l'aperçu de lien Facebook, trop peu haut, range ses cartes sur deux colonnes
(remplies de haut en bas, pour garder l'ordre par niveau). La poule n'est pas
répétée quand le libellé de division la contient déjà.

Chaque format a sa propre capacité plutôt qu'un redimensionnement global : les
rencontres au-delà sont résumées par un `+N autres` en pied d'affiche.

Les capacités ne sont pas arbitraires : chaque ligne de texte est tronquée sur
une seule ligne, donc une carte a toujours la même hauteur quelles que soient les
données. Le test `layout.integration.test.ts` remplit chaque format à sa capacité
avec des noms de clubs volontairement démesurés et vérifie qu'aucun débordement
n'est possible. Si tu changes la typographie ou les marges, ce test te dira
immédiatement quelles capacités réajuster. Il s'appuie sur Playwright, qui n'est
qu'une dépendance de développement (`npx playwright install chromium` une fois).

Le format `facebook-link` est marqué `compact` : 630 px de haut ne permettent pas
d'afficher les compositions d'équipe sans rogner, elles sont donc omises et les
marges resserrées plutôt que de réduire le texte sous le seuil de lisibilité.

Le format `instagram-portrait` est marqué `dense` pour afficher une journée
complète (9 rencontres) sur une seule publication : chaque carte ne garde que le
nom des équipes, le score et l'en-tête division/date ; le club et les
compositions sont omis.

Le club suivi est reconnu par son numéro FFTT (`FFTT_CLUB_NUMBER`, comparé au
numéro du club de chaque équipe) et non par son nom. Ses équipes sont affichées
en bleu et ses victoires sont mises en avant sur tous les formats : carte
remplie de bleu, texte en blanc et statut `Victoire` au lieu de `Terminé`.

Les couleurs reprennent celles du club (noir, blanc et bleu RGB(70, 144, 180),
soit `#4690B4`). Elles sont définies en variables CSS en tête de la feuille de
style de `templates/poster-shell.ts` (`--club-blue`, `--text`...). Les derbys entre deux équipes du club ne sont pas concernés.

### Polices

Chaque navigateur a ses propres polices système. Dépose tes fichiers
`.woff2` dans `graphic/fonts/`, nommes `<Famille>-<graisse>.woff2` (par exemple
`Barlow-700.woff2`) : ils sont inlinés en base64 dans le document, donc le rendu
est identique partout. Sans fichier, une pile système générique est utilisée.

### Logo

Le premier fichier `graphic/logo*` (`.jpeg`, `.png`, `.webp` ou `.svg`) est
inliné de la même façon et affiché en haut à droite de l'affiche, découpé en
cercle. Un PNG ou SVG transparent reste préférable à un JPEG ; le fond noir d'un
JPEG est fondu dans celui de l'affiche (`mix-blend-mode: lighten`).

### Variables d'environnement

| Variable | Rôle |
| --- | --- |
| `GRAPHICS_CLUB_NAME` | Nom du club affiché en pied d'affiche |

## Tests

```bash
npm run test:http:db
```

Cette commande crée (si besoin) une base dédiée `mellinet-DB-test` dans le
conteneur local, y applique les migrations puis lance la suite complète. Les
tests d'intégration tronquent les tables et réinjectent leurs propres données,
ils s'exécutent donc en série et ne touchent jamais la base de dev
`mellinet-DB` : ils refusent de tourner sur une base dont le nom ne se termine
pas par `test`.

Le synchronizer est testé via un faux client FFTT (`src/modules/fftt/testing/`)
piloté par un scénario, ce qui permet de couvrir les cas de report, de
publication de résultat, de changement de saison et de joueurs non appariés sans
appeler l'API FFTT.
