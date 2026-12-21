import type { MetadataRoute } from "next";
import { GAMES } from "@/content/games";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3400";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, priority: 1 },
    { url: `${SITE_URL}/games`, priority: 0.8 },
    ...GAMES.map((g) => ({ url: `${SITE_URL}/games/${g.slug}`, priority: 0.7 })),
    { url: `${SITE_URL}/privacy`, priority: 0.2 },
  ];
}
