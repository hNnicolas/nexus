// Capture une image réelle du jeu (canvas seul, sans HUD) pour la couverture du catalogue.
import { chromium } from "@playwright/test";
import sharp from "sharp";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3400";
const [slug = "mini-golf-world", out = `public/images/games/${slug}.webp`] = process.argv.slice(2);

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
await page.goto(`${base}/games/${slug}/play`);
await page.getByRole("meter", { name: "Puissance du tir" }).waitFor({ timeout: 60_000 });
await page.waitForTimeout(1500);
// Une capture d'élément inclut tout ce qui le recouvre : on masque HUD et outils de dev.
await page.addStyleTag({ content: "main > :not([role=application]), nextjs-portal { display: none !important; }" });
const png = await page.locator("canvas").screenshot();
await sharp(png).webp({ quality: 78 }).toFile(out);
console.log(`couverture : ${out}`);
await browser.close();
