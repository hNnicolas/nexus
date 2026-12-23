export type Season = "spring" | "summer" | "autumn" | "winter";
export type Weather = "clear" | "cloudy" | "rain" | "snow";

export const SEASONS: Season[] = ["spring", "summer", "autumn", "winter"];
/** Une saison dure cinq journées de jeu (1 h 30 réelle). */
export const SEASON_DAYS = 5;

export const SEASON_INFO: Record<Season, { name: string; icon: string }> = {
  spring: { name: "Printemps", icon: "🌸" },
  summer: { name: "Été", icon: "🌻" },
  autumn: { name: "Automne", icon: "🍁" },
  winter: { name: "Hiver", icon: "❄️" },
};

export const WEATHER_INFO: Record<Weather, { name: string; icon: string }> = {
  clear: { name: "Beau temps", icon: "☀️" },
  cloudy: { name: "Nuageux", icon: "☁️" },
  rain: { name: "Pluie", icon: "🌧️" },
  snow: { name: "Neige", icon: "🌨️" },
};

const WEIGHTS: Record<Season, Partial<Record<Weather, number>>> = {
  spring: { clear: 55, cloudy: 25, rain: 20 },
  summer: { clear: 65, cloudy: 15, rain: 20 },
  autumn: { clear: 40, cloudy: 35, rain: 25 },
  winter: { clear: 35, cloudy: 25, snow: 40 },
};

export const seasonOf = (day: number): Season => SEASONS[Math.floor(Math.max(0, day - 1) / SEASON_DAYS) % SEASONS.length]!;

/** Hachage entier vers [0, 1) : même jour, même météo, sans rien sauvegarder. */
function hash(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Météo d'une demi-journée (avant ou après midi). Le premier matin est toujours beau. */
export function weatherAt(day: number, hour: number): Weather {
  const half = hour >= 12 ? 1 : 0;
  if (day <= 1 && !half) return "clear";
  const weights = Object.entries(WEIGHTS[seasonOf(day)]) as [Weather, number][];
  let r = hash(day * 2 + half) * weights.reduce((a, [, w]) => a + w, 0);
  for (const [w, n] of weights) if ((r -= n) < 0) return w;
  return "clear";
}

/** Intensités visées par la météo : nuages (ciel gris, soleil voilé), pluie, neige. */
export function weatherTargets(w: Weather): { overcast: number; rain: number; snow: number } {
  return { overcast: w === "clear" ? 0 : w === "cloudy" ? 0.55 : 0.8, rain: w === "rain" ? 1 : 0, snow: w === "snow" ? 1 : 0 };
}
