import type { TrackDef } from "./track";

export const AURORA_LOOP: TrackDef = {
  id: "aurora-loop",
  name: "Boucle Aurora",
  points: [
    [0, 0],
    [60, 0],
    [108, 8],
    [132, 42],
    [118, 80],
    [82, 92],
    [62, 120],
    [72, 160],
    [44, 188],
    [-8, 178],
    [-30, 142],
    [-62, 122],
    [-84, 82],
    [-72, 40],
    [-40, 8],
  ],
  width: 13,
  laps: 3,
  boostPads: [
    { s: 36, offset: 0 },
    { s: 300, offset: -3 },
    { s: 520, offset: 3 },
  ],
  theme: {
    sky: { top: "#02040d", horizon: "#3b1d5e" },
    ground: "#c98a6a",
    asphalt: "#2a2d38",
    curbs: ["#e8ecf5", "#ff3fa4"],
    accent: "#3ff0ff",
    glow: "#ff3fa4",
  },
};

export const TRACKS: readonly TrackDef[] = [AURORA_LOOP];

export function getTrack(id: string | null | undefined): TrackDef | undefined {
  return TRACKS.find((t) => t.id === id);
}
