# Game SDK — v0.2.0

`@nexus/game-sdk` est le seul point de contact entre un jeu et la plateforme.

```ts
interface NexusGameSDK {
  version: string;
  mode: "guest" | "online";
  player: { current(): PlayerProfile };
  runs: {
    start(game, track): Promise<RunTicket>;                       // { id: string | null }
    finish(ticket, result: ScoreSubmission, proof: unknown): Promise<RunOutcome>;
  };
  scores: { submit(r: ScoreSubmission): Promise<{ personalBest; best }>; best(game, track) };   // invité uniquement
  progression: { reportResult(r: ScoreSubmission): Promise<{ xpGained; profile }> };         // invité uniquement
  analytics: { track(e: AnalyticsEvent): void };
}
```

`RunOutcome.status` : `verified` (rejouée par le serveur), `local` (mode invité), `rejected` (preuve incohérente), `unavailable` (serveur injoignable). Le jeu affiche toujours ce statut au joueur.

## Règles

- Un jeu **déclare un résultat et fournit sa preuve** ; il ne s'attribue jamais d'XP ni de monnaie. En ligne, le serveur recalcule le score par rejeu, puis l'XP (`xpForResult`, règle partagée avec le mode invité).
- `createGuestSdk(storage)` : hors ligne, données locales, un `localStorage` corrompu ne casse rien. `runs.start` renvoie un ticket sans id.
- `createOnlineSdk({ profile, apiBase })` : joueur connecté. Aucune méthode ne lève d'exception réseau : un échec se traduit par un statut `unavailable`.
- Chaque jeu déclare la version du SDK qu'il cible (`sdkVersion` dans son manifeste). On ne casse pas l'API sans incrémenter la majeure.

## Ajouter un jeu

1. Créer `games/<slug>` avec un `mount(container, { sdk, assetBase, ... })`.
2. Pour un jeu classé : isoler une simulation déterministe sans rendu (point d'entrée `headless`), définir le format de preuve, et l'enregistrer dans `apps/api/src/runs/tracks.ts` et `replay.ts`.
3. Déclarer ses assets dans `assets/sources.json`, puis `pnpm assets:fetch && pnpm assets:optimize`.
4. Ajouter son manifeste dans `apps/web/src/content/games.ts` et le passer en `playable` seulement quand il est jouable de bout en bout, tests E2E compris.
