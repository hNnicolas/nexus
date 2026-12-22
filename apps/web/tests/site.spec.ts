import { expect, test } from "@playwright/test";

test("home exposes a single h1 and links to the playable game @responsive", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Jouer à Mini Golf World" })).toBeVisible();
  const bodyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(bodyWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test("catalog filters, announces results and shows an empty state", async ({ page }) => {
  await page.goto("/games");
  await expect(page.getByRole("status")).toHaveText("6 jeux");
  await page.getByRole("button", { name: "Sport" }).click();
  await expect(page.getByRole("status")).toHaveText("1 jeu");
  await page.getByRole("button", { name: "Tous" }).click();
  await page.getByRole("searchbox", { name: "Rechercher un jeu" }).fill("zzz");
  await expect(page.getByText("Aucun jeu ne correspond.")).toBeVisible();
  await page.getByRole("button", { name: "Réinitialiser les filtres" }).click();
  await expect(page.getByRole("status")).toHaveText("6 jeux");
});

test("games in development have no play link", async ({ page }) => {
  await page.goto("/games/party-rush");
  await expect(page.getByText("pas encore jouable")).toBeVisible();
  await expect(page.getByRole("link", { name: /Jouer/ })).toHaveCount(0);
  expect((await page.goto("/games/party-rush/play"))?.status()).toBe(404);
});

test("every internal link resolves", async ({ page, request }) => {
  const seen = new Set<string>();
  for (const path of ["/", "/games", "/games/mini-golf-world", "/games/kart-universe", "/credits"]) {
    await page.goto(path);
    for (const href of await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")!))) seen.add(href);
  }
  for (const href of seen) expect((await request.get(href)).status(), href).toBe(200);
});

test("the game page lists every course with a play link", async ({ page }) => {
  await page.goto("/games/mini-golf-world");
  const tracks = page.getByRole("region", { name: "Parcours" });
  await expect(tracks.getByRole("heading", { name: "Tropical Island" })).toBeVisible();
  await expect(tracks.getByRole("listitem")).toHaveCount(4);
  await expect(tracks.getByRole("listitem").filter({ hasText: "Forêt Enchantée" })).toContainText("3 trous · par 8");
  await expect(tracks.getByRole("listitem").filter({ hasText: "Récif de Corail" })).toContainText("3 trous · par 8");
  await expect(page.getByRole("region", { name: "Classement · Récif de Corail" })).toBeVisible();
  await tracks.getByRole("link", { name: "Jouer : Tropical Island" }).click();
  await expect(page).toHaveURL(/\/play\?parcours=tropical-island$/);
  // Page de jeu chargée côté client : plus lente dans le conteneur de la CI.
  await expect(page.locator("h1")).toHaveText("Mini Golf World : Tropical Island", { timeout: 20_000 });
});

test("credits page names every asset author with its licence", async ({ page }) => {
  await page.goto("/credits");
  await expect(page.getByRole("heading", { level: 1, name: "Crédits" })).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: "Kart Universe" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Car Kit 3.1" })).toHaveAttribute("href", "https://kenney.nl/assets/car-kit");
  await expect(page.getByRole("link", { name: "CC0 1.0" }).first()).toHaveAttribute("href", /creativecommons\.org/);
});
