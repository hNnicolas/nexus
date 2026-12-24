# @nexus/realtime

Salles de jeu en ligne sur Cloudflare Workers + Durable Objects (offre gratuite : stockage SQLite, WebSocket en hibernation).

Le serveur ne simule rien : il attribue les sièges, fixe l'ordre des coups et les diffuse. Chaque client rejoue la même physique déterministe (`games/mini-golf-world/src/lockstep.ts`).

- `src/room.ts` : logique pure de la salle (testée sous Node), mode salon compris : écran partagé hors siège, visée des téléphones relayée à l'écran, état de partie diffusé par l'écran.
- `src/duel-room.ts` : salle de duel de Lantern Duel (deux sièges, entrées relayées image par image, reprise après reconnexion).
- `src/index.ts` : Worker (création de salle, origines autorisées), Durable Objects `GolfRoom` (`/rooms`) et `DuelRoom` (`/duels`).

## Développement

```sh
pnpm --filter @nexus/realtime run dev   # http://localhost:8787
```

Côté site : `NEXT_PUBLIC_REALTIME_URL=http://localhost:8787` dans `apps/web/.env.local`.

## Mise en ligne

Nécessite un compte Cloudflare (gratuit, sans carte bancaire) et Node 24 (`nvm use`) : wrangler refuse les versions antérieures à 22.19. `run` est indispensable : `pnpm deploy` est une commande intégrée de pnpm.

```sh
pnpm --filter @nexus/realtime exec wrangler login
pnpm --filter @nexus/realtime run deploy
```

Puis renseigner l'URL du Worker (`https://nexus-realtime.<sous-domaine>.workers.dev`) dans la variable Vercel `NEXT_PUBLIC_REALTIME_URL` et redéployer. Les origines autorisées sont dans `wrangler.jsonc` (`ALLOWED_ORIGINS`).
