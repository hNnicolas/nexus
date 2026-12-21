# PROJECT_STATUS — NEXUS

Dernière mise à jour : 21 décembre 2026.

## État initial

- Le dossier ouvert dans l'éditeur (`~/Projets 3D/paris-2189`) est un autre jeu (Vite + Three.js) : on n'y a pas touché.
- L'ancien projet de plateforme (Archipel) n'existe plus, ni en local ni sur GitHub. NEXUS repart de zéro dans `~/Projets 3D/nexus`, avec son propre dépôt git (le dépôt englobant a pour racine le dossier personnel).
- Environnement : Apple M3, 16 Go ; Node 24.22 (nvm), pnpm 10.2, Docker 29.6 (daemon actif), Playwright Chromium.

## Technologies

Next.js 16.5 (App Router, Turbopack), React 19.3, TypeScript 6.0 strict, Tailwind CSS 4.3, Three.js 0.188, Rapier 0.21 (build déterministe), Fastify 5.12, Prisma 7.10, PostgreSQL 17 (Docker), Zod 4, Argon2id (@node-rs/argon2), Piscina 5, Vitest 5, Playwright 1.66, Turborepo 2.11, gltf-transform 4.5, sharp.

## Fait

- **Monorepo** : `apps/web`, `games/mini-golf-world`, `packages/game-sdk`, `packages/shared-types`.
- **Design system** : tokens Tailwind (palette NEXUS), typographie Instrument Serif + Inter, boutons, focus visible, respect de `prefers-reduced-motion`.
- **Site** : accueil (hero avec une vraie capture du jeu), catalogue (recherche, filtres, état vide, nombre de résultats annoncé), fiche par jeu, 404, sitemap, robots, Open Graph.
- **Mini Golf World, jouable** : 3 trous (par 8) sur Tropical Island, physique Rapier (rebonds, rampe, moulin rotatif, poteaux), sortie de piste avec pénalité, limite de coups, carte de score, record personnel et XP en mode invité. Commandes souris, tactile, clavier (avec un mode sans maintien de touche) et manette. Pause, aide, son, panneau de performances. États de chargement et d'erreur (WebGL absent, assets indisponibles).
- **Rendu** : HDRI, ombres douces, gazon et océan en GLSL, décor Poly Haven instancié, résolution adaptative.
- **Assets** : 9 assets CC0 téléchargés (contrôle md5), optimisés et testés. Voir [assets/ASSET_MANIFEST.md](assets/ASSET_MANIFEST.md).
- **Backend (`apps/api`)** : inscription, connexion et déconnexion, sessions en cookie HTTP-only (jeton haché en base), profil et XP côté serveur, parties classées validées par rejeu de la physique, classement par parcours (meilleure partie de chaque joueur, égalités au même rang). Limites de débit, garde d'origine, rejeu dans un pool de workers.
- **Simulation déterministe** : la logique de Mini Golf World est sortie du rendu (`simulation.ts`). Elle est pilotée par ticks, sans trigonométrie de `Math` sur le chemin simulé, et chaque tir est journalisé pour le rejeu.
- **SDK 0.2** : `runs.start` / `runs.finish` avec preuve ; SDK invité inchangé côté joueur, SDK en ligne.
- **Site** : pages Connexion et Créer un compte (erreurs par champ, résumé focalisé, états d'envoi), menu de compte, mention « Partie classée » ou « Mode invité » dans le HUD, état « validation en cours », message par statut de résultat, classement sur la fiche du jeu (chargement, erreur avec réessai, vide). Relais `/api` vers l'API.
- **Compte et RGPD** : page Mon compte (niveau et progression, historique des parties classées, export JSON de toutes les données, suppression définitive confirmée par mot de passe), politique de confidentialité, purge horaire des parties abandonnées depuis plus de 24 h, aucune adresse IP dans les journaux de l'API.
- **En ligne** : https://nexus-woad-sigma.vercel.app (21/12/2026). Les tests E2E de compte et du site passent contre la production, partie classée complète comprise ; le compte de test a été supprimé ensuite.
- **Vercel + Neon** :
  - base Neon `nexus` créée (Postgres 18, Francfort) ;
  - projet Vercel `nexus` (racine `apps/web`, Node 24, Fluid compute, région `fra1`) avec ses variables de production chiffrées ;
  - API embarquée dans Next ;
  - rate limit partagé en PostgreSQL (clés HMAC) ;
  - cron de purge quotidien ;
  - migrations appliquées au build de production.
- **Paramètres du compte** : changement de pseudo (le classement suit), changement de mot de passe (qui ferme les autres sessions), déconnexion des autres appareils.
- **Déploiement continu** : le dépôt GitHub est connecté à Vercel. Un merge sur `main` déploie la production ; chaque PR a une preview, sans base de données, donc API indisponible en preview.
- **Mini Golf World : 4 parcours, 3 thèmes**. Tropical Island et le Récif de Corail (thème tropical), la Forêt Enchantée (thème forêt : sapins stylisés, champignons lumineux et lucioles générés en code, pont sans bordures), Neon City (thème néon : ciel nocturne procédural sans HDRI, tours aux fenêtres calculées en shader, néons sur les bordures, rampes et épingle). Partie locale à tour de rôle de 2 à 4 joueurs (une simulation par joueur, non classée) et **parties en ligne** (salles à code, 2 à 4 joueurs, lockstep sur un service Cloudflare Durable Objects ; voir `apps/realtime/README.md` pour la mise en ligne, qui demande un compte Cloudflare). Chaque parcours a son classement ; une ligne de référence dans le par est figée en test pour chaque trou des nouveaux parcours.
- **Hub 3D** (`/hub`) : cité flottante, un quartier et un portail par jeu. La liste HTML des portails reste le contenu principal (clavier, lecteur d'écran, SEO) ; la scène Three.js est chargée à la demande, différée en mode économie de données, remplacée par un message sans WebGL, en pause avec le mouvement réduit et hors écran.
- **Tests** : 42 tests unitaires et d'intégration (dont 11 sur l'API contre un vrai PostgreSQL : rejeu, score falsifié, budget de temps, partie d'un autre joueur, idempotence de l'XP, égalités, rate limit) et 20 tests E2E. L'un d'eux joue une partie complète dans Chromium avec un compte : la preuve produite par le navigateur est validée par le serveur, puis le score apparaît au classement.

## Problèmes rencontrés

- Kenney.nl refuse le téléchargement automatisé (`noai`, `tdm-reservation`). Ce refus est respecté : les kits Kenney peuvent être téléchargés à la main si besoin.
- Les modèles Poly Haven glTF livrent la diffuse en JPG sans alpha : le pipeline réinjecte la carte `Alpha` dans la diffuse.
- La simplification meshopt détruit les feuillages à découpe alpha : ces modèles sont exclus de la simplification.
- Next 16.5 génère un `AGENTS.md` : désactivé dans `next.config.ts`.
- NestJS (prévu) remplacé par Fastify : voir la décision dans [ARCHITECTURE.md](ARCHITECTURE.md). Redis reporté au moment où il y aura plusieurs instances d'API.
- Les `rewrites` de Next sont figés au build : remplacés par un route handler qui lit `API_URL` à l'exécution.
- Chrome journalise les réponses 4xx en erreur console : `/auth/me` renvoie `200 { profile: null }` pour un invité.

## Points ouverts (backend)

- **Déterminisme inter-navigateurs non vérifié** : le rejeu est validé avec Chromium (V8 des deux côtés). Rapier déterministe et `dmath` visent Firefox et Safari, mais Playwright n'a pas ces navigateurs ici. À faire : `npx playwright install firefox webkit`, puis lancer le test de partie classée sur les trois moteurs.
- **Identité de l'éditeur** : la politique de confidentialité ne nomme pas encore de responsable du traitement ni d'adresse de contact. Il faut les ajouter, avec les mentions légales, avant toute ouverture publique. Il n'y a pas encore de rectification de l'e-mail ou du pseudo en libre-service.
- Pas de vérification d'e-mail ni de réinitialisation du mot de passe : il faut un fournisseur d'e-mails.
- Un bot qui calcule ses tirs passe la validation (le rejeu prouve qu'une partie est possible, pas qu'elle est humaine).

## Restant à faire (ordre proposé)

1. **Après la mise en ligne** : vérifier le premier passage du cron dans les logs Vercel ; envisager une branche Neon par preview.
2. **Compte** : e-mails (vérification, mot de passe oublié, changement d'adresse) une fois un fournisseur choisi (Resend, Brevo…), puis mentions légales.
3. **Jeu en ligne** : déployer `apps/realtime` (compte Cloudflare gratuit) et renseigner `NEXT_PUBLIC_REALTIME_URL` sur Vercel.
4. **Kart Universe** : jouable en solo contre quatre pilotes IA sur la Boucle Aurora, circuit futuriste de nuit sur une colonie martienne (modèles glTF CC0 Kenney et KayKit, textures Poly Haven, néons avec bloom) ; reste les contre-la-montre classés, validés par rejeu côté API. Ensuite **Party Rush** (sur le même service temps réel), **Dungeon Zero** et **NeoCity**.
5. **Stripe** (Premium), boutique, back-office, Web3 facultatif.
6. Mesures sur appareils mobiles réels, KTX2, fusion des draw calls du décor.
