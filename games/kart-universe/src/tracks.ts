import type { TrackDef } from "./track";

export const AURORA_LOOP: TrackDef = {
  id: "aurora-loop",
  name: "Boucle Aurora",
  tagline: "Nuit martienne, colonie spatiale et néons sous l'aurore.",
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

export const CLIFF_CIRCUIT: TrackDef = {
  id: "circuit-des-falaises",
  name: "Circuit des Falaises",
  tagline: "Plein soleil sur une île : tribunes, épingles et lacets au bord de la mer.",
  points: [
    [0, 0],
    [70, 0],
    [112, 8],
    [132, 38],
    [118, 70],
    [84, 78],
    [58, 96],
    [62, 128],
    [96, 140],
    [126, 164],
    [114, 204],
    [70, 214],
    [26, 200],
    [-6, 170],
    [-44, 160],
    [-78, 136],
    [-88, 96],
    [-66, 62],
    [-78, 30],
    [-50, 4],
  ],
  width: 12,
  laps: 3,
  boostPads: [
    { s: 30, offset: 0 },
    { s: 330, offset: 2.5 },
    { s: 600, offset: -2.5 },
  ],
  theme: {
    sky: { top: "#3f8fe0", horizon: "#d6ecf7" },
    ground: "#6cbf3f",
    asphalt: "#3a3c42",
    curbs: ["#f4f4f4", "#e02a2f"],
    accent: "#ffffff",
    glow: "#2f6bff",
    style: "day",
  },
};

export const TRACKS: readonly TrackDef[] = [AURORA_LOOP, CLIFF_CIRCUIT];

export function getTrack(id: string | null | undefined): TrackDef | undefined {
  return TRACKS.find((t) => t.id === id);
}
