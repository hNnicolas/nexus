import type { MetadataRoute } from "next";
import { GAMES } from "@/content/games";
import { SITE_URL } from "@/lib/site-url";


export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE_URL}/`, priority: 1 },
    { url: `${SITE_URL}/hub`, priority: 0.8 },
    { url: `${SITE_URL}/games`, priority: 0.8 },
    ...GAMES.map((g) => ({ url: `${SITE_URL}/games/${g.slug}`, priority: 0.7 })),
    { url: `${SITE_URL}/privacy`, priority: 0.2 },
    { url: `${SITE_URL}/credits`, priority: 0.2 },
  ];
}
