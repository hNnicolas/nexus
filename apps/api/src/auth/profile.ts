import { levelForXp } from "@nexus/game-sdk";
import type { PlayerProfile } from "@nexus/shared-types";

export function toProfile(user: { id: string; displayName: string; xp: number }): PlayerProfile {
  return { id: user.id, displayName: user.displayName, kind: "account", xp: user.xp, level: levelForXp(user.xp) };
}
