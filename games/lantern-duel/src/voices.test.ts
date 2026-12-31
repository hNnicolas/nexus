import { describe, expect, it } from "vitest";
import { FIGHTER_IDS, FIGHTERS } from "./fighters";
import { ANNOUNCER, VOICES, voiceFiles } from "./voices";

declare global {
  interface ImportMeta {
    glob(pattern: string): Record<string, unknown>;
  }
}

/** Sons livrés, résolus par Vite sans les charger. */
const shipped = new Set(Object.keys(import.meta.glob("../../../assets/lantern-duel/audio/*.ogg")).map((p) => p.split("/").pop()));
const exists = (f: string) => shipped.has(f);

describe("voix", () => {
  it("chaque combattant a une voix dont tous les fichiers existent, à une hauteur raisonnable", () => {
    for (const id of FIGHTER_IDS) {
      const { id: voice, pitch } = FIGHTERS[id].voice;
      expect(pitch, id).toBeGreaterThanOrEqual(0.8);
      expect(pitch, id).toBeLessThanOrEqual(1.2);
      for (const f of voiceFiles(VOICES[voice])) expect(exists(f), f).toBe(true);
    }
  });

  it("deux combattants ne partagent pas à la fois la voix et la hauteur", () => {
    const keys = FIGHTER_IDS.map((id) => `${FIGHTERS[id].voice.id}@${FIGHTERS[id].voice.pitch}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("les répliques de l'annonceur existent", () => {
    for (const f of Object.values(ANNOUNCER).flat()) expect(exists(f), f).toBe(true);
  });
});
