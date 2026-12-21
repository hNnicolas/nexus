# NEXUS

One Platform. Infinite Ways to Play.

Plateforme de jeux 3D jouables dans le navigateur, tous développés par le studio. Monorepo pnpm + Turborepo.

## Démarrage

```bash
nvm use            # Node 24
pnpm install
pnpm assets:fetch && pnpm assets:optimize   # assets Poly Haven (CC0), une seule fois
cp apps/api/.env.example apps/api/.env
pnpm db:up         # Postgres 17 (Docker) sur 127.0.0.1:5441, bases nexus et nexus_test
pnpm --filter @nexus/api db:deploy
pnpm dev           # site http://localhost:3400, API http://127.0.0.1:3401
```

Sans API, le site et le jeu restent utilisables en mode invité ; le classement s'affiche comme indisponible.

## Scripts

| Commande | Rôle |
|---|---|
| `pnpm dev` | Site Next.js (synchronise les assets dans `public/`) et API en watch |
| `pnpm db:up` / `pnpm db:migrate` | Démarre Postgres / crée une migration Prisma |
| `pnpm build` | Build de production |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` | Types, lint, tests Vitest (les tests de l'API utilisent `nexus_test`) |
| `pnpm test:e2e` | Playwright sur le build de production, ports 3410/3411, base `nexus_test` remise à zéro |
| `pnpm assets:fetch` | Télécharge les assets listés dans `assets/sources.json` (contrôle md5) |
| `pnpm assets:optimize` | GLB meshopt + textures WebP vers `assets/<jeu>/` |
| `pnpm assets:check` | Présence et budget de taille de chaque asset |
| `pnpm assets:manifest` | Régénère `assets/ASSET_MANIFEST.md` |
| `pnpm --filter @nexus/web capture:cover` | Capture réelle du jeu pour la couverture (serveur lancé) |

## Structure

```
apps/web               Next.js 16 (App Router), site + lanceur de jeux, relais /api
apps/api               Fastify 5 + Prisma 7 (PostgreSQL) : comptes, sessions, parties classées, classements
games/mini-golf-world  Jeu Three.js + Rapier, indépendant de React
packages/game-sdk      SDK commun aux jeux (profil, scores, progression, analytics)
packages/shared-types  Types partagés (manifestes de jeux, profils, scores)
assets/                Assets optimisés servis, sources et manifeste
scripts/assets/        Pipeline d'assets
```

Voir [ARCHITECTURE.md](ARCHITECTURE.md), [GAME_SDK.md](GAME_SDK.md), [PERFORMANCE.md](PERFORMANCE.md) et [PROJECT_STATUS.md](PROJECT_STATUS.md).
