# NEXUS

One Platform. Infinite Ways to Play.

Plateforme de jeux 3D jouables dans le navigateur, tous développés par le studio. Monorepo pnpm + Turborepo.

## Démarrage

```bash
nvm use            # Node 24
pnpm install
pnpm assets:fetch && pnpm assets:optimize   # assets CC0 / CC BY, une seule fois
cp apps/api/.env.example apps/api/.env          # migrations et tests de l'API
cp apps/web/.env.example apps/web/.env.local    # l'API tourne dans le processus Next
pnpm db:up         # Postgres 17 (Docker) sur 127.0.0.1:5441, bases nexus et nexus_test
pnpm --filter @nexus/api db:deploy
pnpm dev           # http://localhost:3400 (site + API sous /api)
```

Sans base de données, le site et le jeu restent utilisables en mode invité ; le classement s'affiche comme indisponible.

## Déploiement (Vercel + Neon)

Production : https://nexus-woad-sigma.vercel.app

- Projet Vercel `nexus`, racine `apps/web`, Node 24, Fluid compute, fonctions en `fra1`. Base Neon `nexus` (Postgres 18, `aws-eu-central-1`).
- Variables de production : `DATABASE_URL` (pooler Neon), `DATABASE_URL_UNPOOLED` (migrations), `RATE_LIMIT_SECRET`, `CRON_SECRET`.
- Le build de production applique les migrations (`prisma migrate deploy`) ; les previews ne les touchent pas.
- Cron quotidien `GET /api/internal/purge` (parties abandonnées, sessions expirées, compteurs de rate limit).
- `pnpm dlx vercel deploy --prod` depuis la racine du dépôt.

## Scripts

| Commande | Rôle |
|---|---|
| `pnpm dev` | Site Next.js avec l'API embarquée (synchronise les assets dans `public/`) |
| `pnpm --filter @nexus/api dev` | API seule en serveur autonome (hébergement hors Vercel) |
| `pnpm db:up` / `pnpm db:migrate` | Démarre Postgres / crée une migration Prisma |
| `pnpm build` | Build de production |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Types, lint, tests Vitest (les tests de l'API utilisent `nexus_test`) |
| `pnpm test:e2e` | Playwright sur le build de production, port 3410, base `nexus_test` remise à zéro |
| `pnpm assets:fetch` | Télécharge les assets listés dans `assets/sources.json` : Poly Haven (md5), GitHub (commit épinglé), Sketchfab (`SKETCHFAB_API_TOKEN`, CC0 et CC BY seulement) |
| `pnpm assets:optimize` | GLB meshopt + textures WebP vers `assets/<jeu>/` |
| `pnpm assets:check` | Présence et budget de taille de chaque asset |
| `pnpm assets:manifest` | Régénère `assets/ASSET_MANIFEST.md` |
| `pnpm --filter @nexus/web capture:cover` | Capture réelle du jeu pour la couverture (serveur lancé) |

## Structure

```
apps/web               Next.js 16 (App Router), site + lanceur de jeux, API embarquée sous /api
apps/api               Fastify 5 + Prisma 7 (PostgreSQL) : comptes, sessions, parties classées, classements
games/mini-golf-world  Jeu Three.js + Rapier, indépendant de React
packages/game-sdk      SDK commun aux jeux (profil, scores, progression, analytics)
packages/shared-types  Types partagés (manifestes de jeux, profils, scores)
assets/                Assets optimisés servis, sources et manifeste
scripts/assets/        Pipeline d'assets
```

Voir [ARCHITECTURE.md](ARCHITECTURE.md), [GAME_SDK.md](GAME_SDK.md), [PERFORMANCE.md](PERFORMANCE.md) et [PROJECT_STATUS.md](PROJECT_STATUS.md).
