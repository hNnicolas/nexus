import { expect, test } from "@playwright/test";

test("sakura world starts, shows the quest log, the bag and saves the game", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  const assets = new Set<string>();
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/assets/") && r.ok()) assets.add(path);
  });
  await page.goto("/games/kawaii-town/play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sakura World");
  await expect(page.getByRole("link", { name: "Jouer au défi Matsuri" })).toHaveAttribute("href", "/games/kawaii-town/play?mode=matsuri");
  const start = page.getByRole("button", { name: "Commencer l'aventure" });
  await expect(start).toBeEnabled({ timeout: 90_000 });
  await start.click();

  const stage = page.getByRole("application", { name: "Sakura Village" });
  await expect(stage).toBeFocused();
  await expect(page.getByRole("meter", { name: "Énergie" })).toHaveAttribute("aria-valuenow", "100");
  await expect(page.getByText(/Printemps · .*Beau temps/)).toBeVisible();
  await expect(page.getByRole("region", { name: "Objectif" })).toContainText("Parlez à Momo");

  await page.keyboard.press("j");
  const quests = page.getByRole("dialog", { name: "Missions" });
  await expect(quests).toContainText("Bienvenue à Sakura Village");
  await expect(quests).toContainText("En cours");
  await page.keyboard.press("Escape");
  await expect(stage).toBeFocused();

  await page.keyboard.press("i");
  await expect(page.getByRole("dialog", { name: "Sac" })).toContainText("Rien ici pour l'instant");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Menu" }).click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu.getByRole("button", { name: "Reprendre" })).toBeFocused();
  await menu.getByRole("button", { name: "Sauvegarder" }).click();
  await expect(page.getByRole("status")).toHaveText("Partie sauvegardée.");
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("nexus:sakura:save") ?? "null") as { v: number; quests: Record<string, { status: string }> } | null);
  expect(saved?.v).toBe(1);
  expect(saved?.quests.welcome?.status).toBe("active");
  await menu.getByRole("button", { name: "Reprendre" }).click();
  await expect(stage).toBeFocused();

  expect(errors).toEqual([]);
  expect([...assets]).toEqual(
    expect.arrayContaining([
      "/assets/kawaii-town/characters/kawaii_cube_pets.glb",
      "/assets/kawaii-town/characters/kawaii_mini_characters.glb",
      "/assets/kawaii-town/vegetation/kawaii_maple_tree.glb",
      "/assets/mini-golf-world/props/kenney_nature_kit.glb",
      "/assets/kawaii-town/props/kawaii_garden_kit.glb",
    ]),
  );
});

test("sakura world harvests the garden and casts a fishing line", async ({ page }) => {
  await page.goto("/");
  const save = (pos: { x: number; z: number }) =>
    page.evaluate(
      (pos) =>
        localStorage.setItem(
          "nexus:sakura:save",
          JSON.stringify({ v: 1, hour: 12, pos, inventory: { rod: 1 }, plots: [null, null, { crop: "pumpkin", growth: 20, water: 0 }] }),
        ),
      pos,
    );
  const play = async () => {
    await page.goto("/games/kawaii-town/play");
    const resume = page.getByRole("button", { name: "Continuer" });
    await expect(resume).toBeEnabled({ timeout: 90_000 });
    await resume.click();
  };

  await save({ x: 64, z: 29.4 });
  await play();
  const action = page.locator("button[aria-keyshortcuts=E]");
  await expect(action).toContainText("Récolter : potiron");
  await page.keyboard.press("e");
  await expect(page.getByRole("status")).toContainText("Récolte : 1 × potiron");
  await page.keyboard.press("i");
  await page.getByRole("dialog", { name: "Sac" }).getByRole("button", { name: "Potager" }).click();
  await expect(page.getByRole("button", { name: "Potiron, 1" })).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/");
  await save({ x: 7, z: 68.6 });
  await play();
  await expect(action).toContainText("Pêcher dans l'étang");
  await page.keyboard.press("e");
  await expect(page.getByRole("button", { name: "Ferrer" })).toBeVisible();
  await page.getByRole("button", { name: "Ranger la canne" }).click();
  await expect(page.getByRole("status")).toHaveText("Vous rangez la canne.");
  await expect(page.getByRole("application", { name: "Sakura Village" })).toBeFocused();
});
