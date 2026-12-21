import { describe, expect, it } from "vitest";
import type { PlayerProfile } from "@nexus/shared-types";
import { createOnlineSdk } from "./online";

const profile: PlayerProfile = { id: "u1", displayName: "Ada", kind: "account", xp: 0, level: 1 };
const result = { game: "mini-golf-world", track: "t", order: "asc", score: 9 } as const;

function fakeFetch(routes: Record<string, () => Response>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const route = routes[String(input)];
    if (!route) throw new TypeError("network");
    return route();
  }) as typeof fetch;
}

describe("online sdk", () => {
  it("adopts the server outcome and profile", async () => {
    const next = { ...profile, xp: 60 };
    const sdk = createOnlineSdk({
      profile,
      apiBase: "/api",
      fetch: fakeFetch({
        "/api/runs": () => Response.json({ id: "r1" }, { status: 201 }),
        "/api/runs/r1/finish": () =>
          Response.json({ status: "verified", personalBest: true, bestScore: 9, xpGained: 60, profile: next }),
      }),
    });
    const ticket = await sdk.runs.start("mini-golf-world", "t");
    expect(ticket.id).toBe("r1");
    expect((await sdk.runs.finish(ticket, result, {})).status).toBe("verified");
    expect(sdk.player.current().xp).toBe(60);
  });

  it("reports rejection and unavailability without throwing", async () => {
    const sdk = createOnlineSdk({
      profile,
      apiBase: "/api",
      fetch: fakeFetch({ "/api/runs/r1/finish": () => Response.json({ reason: "shot-rejected" }, { status: 422 }) }),
    });
    expect((await sdk.runs.start("mini-golf-world", "t")).id).toBeNull();
    expect((await sdk.runs.finish({ id: null }, result, {})).status).toBe("unavailable");
    expect((await sdk.runs.finish({ id: "r1" }, result, {})).status).toBe("rejected");
  });
});
