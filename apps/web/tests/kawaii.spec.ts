import { expect, test } from "@playwright/test";

test("kawaii town loads the city, starts the matsuri day and keeps keyboard controls", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  const assets = new Set<string>();
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/assets/kawaii-town/") && r.ok()) assets.add(path);
  });
  await page.goto("/games/kawaii-town/play?mode=matsuri");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kawaii Town : le matsuri");
  await expect(page.getByRole("list", { name: "Objectifs de la journée" })).toBeVisible();
  const start = page.getByRole("button", { name: "Commencer la journée" });
  await expect(start).toBeEnabled({ timeout: 90_000 });
  await start.click();
  const orders = page.getByRole("region", { name: "Commandes en cours" });
  await expect(orders.getByRole("article").first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("progressbar", { name: "Recette de la journée" })).toBeVisible();
  const map = page.getByRole("button", { name: "Carte" });
  await map.click();
  await expect(map).toHaveAttribute("aria-pressed", "true");
  const stage = page.getByRole("application", { name: "Ville de Kawaii Town" });
  await stage.focus();
  await page.keyboard.press("Escape");
  await expect(map).toHaveAttribute("aria-pressed", "false");
  await page.getByRole("button", { name: "Pause" }).click();
  const dialog = page.getByRole("dialog", { name: "Pause" });
  await expect(dialog.getByRole("button", { name: "Reprendre" })).toBeFocused();
  await expect(dialog).toContainText("trois stands à la fois passent commande");
  await page.keyboard.press("Escape");
  await expect(stage).toBeFocused();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(800);
  await page.keyboard.up("ArrowUp");
  expect(errors).toEqual([]);
  expect([...assets]).toEqual(
    expect.arrayContaining([
      "/assets/kawaii-town/environment/kawaii_town_street.glb",
      "/assets/kawaii-town/environment/kawaii_old_town.glb",
      "/assets/kawaii-town/environment/kawaii_pagoda.glb",
      "/assets/kawaii-town/characters/kawaii_mini_characters.glb",
      "/assets/kawaii-town/props/kawaii_yatai.glb",
      "/assets/kawaii-town/props/kawaii_hachiko.glb",
      "/assets/kawaii-town/items/kawaii_takoyaki.glb",
    ]),
  );
});
