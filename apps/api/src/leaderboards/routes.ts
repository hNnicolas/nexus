import type { LeaderboardEntry } from "@nexus/shared-types";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AppContext } from "../app";
import { HttpError, parse } from "../http/errors";
import { findTrack } from "../runs/tracks";

const params = z.object({ game: z.string().max(64), track: z.string().max(64) });
const query = z.object({ limit: z.coerce.number().int().min(1).max(50).default(10) });

interface Row {
  display_name: string;
  score: number;
  finished_at: Date;
}

export function leaderboardRoutes(app: FastifyInstance, { db }: AppContext) {
  app.get("/leaderboards/:game/:track", async (req, reply) => {
    const { game, track } = parse(params, req.params);
    const { limit } = parse(query, req.query);
    const ranked = findTrack(game, track);
    if (!ranked) throw new HttpError(404, "unknown_track", "Parcours non classé.");
    const direction = ranked.order === "asc" ? "ASC" : "DESC";

    // Meilleure partie validée de chaque joueur ; à score égal, le premier à l'avoir réalisé passe devant.
    const rows = await db.$queryRawUnsafe<Row[]>(
      `SELECT u.display_name, b.score, b.finished_at
         FROM (SELECT DISTINCT ON (user_id) user_id, score, finished_at
                 FROM runs
                WHERE game = $1 AND track = $2 AND status = 'VERIFIED'
                ORDER BY user_id, score ${direction}, finished_at ASC) b
         JOIN users u ON u.id = b.user_id
        ORDER BY b.score ${direction}, b.finished_at ASC
        LIMIT $3`,
      game,
      track,
      limit,
    );

    const entries: LeaderboardEntry[] = [];
    rows.forEach((row, i) => {
      const prev = entries[i - 1];
      entries.push({
        rank: prev && prev.score === row.score ? prev.rank : i + 1,
        displayName: row.display_name,
        score: row.score,
        achievedAt: row.finished_at.toISOString(),
      });
    });
    reply.header("cache-control", "public, max-age=30");
    return { game, track, order: ranked.order, entries };
  });
}
