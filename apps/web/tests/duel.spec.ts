import { expect, test } from "@playwright/test";

test("lantern duel: pick fighters, fight the CPU, pause and resume", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  await page.goto("/games/lantern-duel/play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lantern Duel");
  await page.getByRole("group", { name: "Joueur 1 : votre combattant" }).getByText("Kaede").click();
  await page.getByRole("group", { name: "Adversaire" }).getByText("Sora").click();
  await page.getByRole("group", { name: "Difficulté" }).getByText("Facile").click();
  await page.getByRole("button", { name: "Combattre" }).click();

  const arena = page.getByRole("application", { name: "Arène de Lantern Duel" });
  const p2 = page.getByRole("meter", { name: "Santé de Sora" });
  await expect(p2).toHaveAttribute("aria-valuetext", "950 sur 950", { timeout: 90_000 });
  await expect(page.getByRole("meter", { name: "Santé de Kaede" })).toBeVisible();
  // Après « Combattez ! », l'ordinateur peut déjà annoncer une technique.
  await expect(page.getByRole("status")).toHaveText(/^(?!Manche)./, { timeout: 20_000 });
  await expect(arena).toBeFocused();

  await page.keyboard.down("d");
  await page.waitForTimeout(1500);
  await page.keyboard.up("d");
  await expect(async () => {
    await page.keyboard.press("j");
    await page.keyboard.press("j");
    await page.keyboard.down("d");
    await page.waitForTimeout(200);
    await page.keyboard.up("d");
    expect(Number((await p2.getAttribute("aria-valuenow")) ?? 950)).toBeLessThan(950);
  }).toPass({ timeout: 20_000 });

  await page.keyboard.press("Escape");
  const pause = page.getByRole("dialog", { name: "Pause" });
  await expect(pause.getByRole("button", { name: "Reprendre" })).toBeFocused();
  await pause.getByRole("button", { name: "Reprendre" }).click();
  await expect(pause).toBeHidden();
  expect(errors).toEqual([]);
});

test("lantern duel: training without timer, health refills and the pause lists the moves", async ({ page }) => {
  await page.goto("/games/lantern-duel/play");
  await page.getByRole("group", { name: "Mode" }).getByText("Entraînement").click();
  await page.getByRole("group", { name: "Partenaire d'entraînement" }).getByText("Sora").click();
  await page.getByRole("group", { name: "Partenaire", exact: true }).getByText("Immobile").click();
  await page.getByRole("button", { name: "Combattre" }).click();

  const p2 = page.getByRole("meter", { name: "Santé de Sora" });
  await expect(p2).toHaveAttribute("aria-valuetext", "950 sur 950", { timeout: 90_000 });
  await expect(page.getByLabel("Sans limite de temps")).toHaveText("∞");
  await expect(page.getByRole("status")).toHaveText(/^(?!Entraînement)./, { timeout: 20_000 });

  await expect(async () => {
    // Rendu logiciel de la CI : le jeu y tourne au ralenti, la marche doit durer pour arriver à portée.
    await page.keyboard.down("d");
    await page.waitForTimeout(600);
    await page.keyboard.up("d");
    await page.keyboard.press("k");
    // Sur une machine lente, la santé peut remonter avant d'être affichée : le compteur de dégâts, lui, reste à l'écran.
    await expect(page.getByText(/^\d+ dégâts$/)).toBeVisible({ timeout: 4_000 });
  }).toPass({ timeout: 60_000 });
  // Santé rendue après 45 images de calme : au ralenti du rendu logiciel, plusieurs secondes réelles.
  await expect(p2).toHaveAttribute("aria-valuenow", "950", { timeout: 30_000 });

  await page.keyboard.press("Escape");
  const pause = page.getByRole("dialog", { name: "Pause" });
  await pause.getByText("Coups de Tetsu").click();
  await expect(pause.getByText("Vague de ki")).toBeVisible();
  await expect(pause.getByRole("button", { name: "Replacer les combattants" })).toBeVisible();
});

test("lantern duel: arcade chains every other fighter", async ({ page }) => {
  await page.goto("/games/lantern-duel/play");
  await page.getByRole("group", { name: "Mode" }).getByText("Arcade").click();
  await expect(page.getByRole("group", { name: "Adversaire" })).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Difficulté" })).toHaveCount(0);
  await page.getByRole("button", { name: "Combattre" }).click();
  await expect(page.getByText(/^Arcade : combat 1\/\d+$/)).toBeAttached({ timeout: 90_000 });
  await page.getByRole("application", { name: "Arène de Lantern Duel" }).press("Escape");
  await page.getByRole("dialog", { name: "Pause" }).getByRole("button", { name: "Changer de combattants" }).click();
  await expect(page.getByRole("button", { name: "Combattre" })).toBeVisible();
});
