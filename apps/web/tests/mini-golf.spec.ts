import { expect, test } from "@playwright/test";

test("mini golf loads its assets and plays real shots @gpu", async ({ page }) => {
  const errors: string[] = [];
  const failed: string[] = [];
  const assets = new Set<string>();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("requestfailed", (r) => failed.push(r.url()));
  page.on("response", (r) => {
    const url = new URL(r.url());
    if (url.pathname.startsWith("/assets/") && r.ok()) assets.add(url.pathname);
  });

  await page.goto("/games/mini-golf-world/play");
  await expect(page.getByText("Trou 1/3 · Par 2")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("meter", { name: "Puissance du tir" })).toBeVisible({ timeout: 10_000 });

  const stage = page.getByRole("application", { name: "Parcours de mini-golf" });
  await stage.focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowUp");
  await expect(page.getByRole("meter")).toHaveAttribute("aria-valuenow", "45");
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Coups : 1/)).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: /Balle arrêtée|Hors piste|en 1 coup/ })).toBeAttached({ timeout: 20_000 });

  if (await page.getByRole("meter").isVisible()) {
    const box = (await stage.boundingBox())!;
    await page.mouse.move(box.width / 2, box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.width / 2, box.height / 2 + 90, { steps: 8 });
    await page.mouse.up();
    await expect(page.getByText(/Coups : 2|Trou 2\/3/)).toBeVisible();
  }

  await page.screenshot({ path: "test-results/mini-golf.png" });
  expect(errors, errors.join("\n")).toEqual([]);
  expect(failed).toEqual([]);
  expect([...assets].sort()).toEqual(
    expect.arrayContaining([
      "/assets/mini-golf-world/environment/kloofendal_43d_clear_puresky.hdr",
      "/assets/mini-golf-world/props/rock_07.glb",
      "/assets/mini-golf-world/props/painted_wooden_bench.glb",
      "/assets/mini-golf-world/vegetation/fern_02.glb",
      "/assets/mini-golf-world/props/rock_09.glb",
      "/assets/mini-golf-world/vegetation/flower_gazania.glb",
      "/assets/mini-golf-world/textures/oak_wood_planks_diff.webp",
      "/assets/mini-golf-world/textures/coast_sand_01_diff.webp",
      "/assets/mini-golf-world/textures/leafy_grass_nor.webp",
      "/assets/mini-golf-world/vegetation/coconut_palm.glb",
      "/assets/mini-golf-world/props/lighthouse_low_poly.glb",
      "/assets/mini-golf-world/vegetation/tropical_plant.glb",
      "/assets/mini-golf-world/props/boat_lowpoly.glb",
      "/assets/mini-golf-world/props/low_poly_treasure_chest.glb",
      "/assets/mini-golf-world/props/kenney_pirate_kit.glb",
    ]),
  );
});

for (const [parcours, model] of [
  ["enchanted-forest", "/assets/mini-golf-world/vegetation/pine_tree_evolveduk.glb"],
  ["enchanted-forest", "/assets/mini-golf-world/props/crystal_rudolfs.glb"],
  ["enchanted-forest", "/assets/mini-golf-world/props/kenney_nature_kit.glb"],
  ["neon-city", "/assets/mini-golf-world/props/low_poly_street_lights.glb"],
  ["neon-city", "/assets/mini-golf-world/props/kaykit_city_builder_bits.glb"],
] as const) {
  test(`${parcours} loads ${model.split("/").pop()} @gpu`, async ({ page }) => {
    const loaded = page.waitForResponse((r) => new URL(r.url()).pathname === model && r.ok());
    await page.goto(`/games/mini-golf-world/play?parcours=${parcours}`);
    await expect(page.getByText(/Trou 1\/3/)).toBeVisible({ timeout: 60_000 });
    await loaded;
  });
}

test("pause dialog traps nothing and resumes with Escape", async ({ page }) => {
  await page.goto("/games/mini-golf-world/play");
  await expect(page.getByText("Trou 1/3 · Par 2")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  const dialog = page.getByRole("dialog", { name: "Pause" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Reprendre" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("application")).toBeFocused();
});

test("local match: setup form, active player and one scorecard row per player", async ({ page }) => {
  await page.goto("/games/mini-golf-world");
  const setup = page.getByRole("region", { name: "Jouer à plusieurs" });
  await setup.getByText("3 joueurs").click();
  await setup.getByLabel("Parcours").selectOption({ label: "Neon City" });
  await setup.getByLabel("Joueur 1").fill("Léa");
  await setup.getByLabel("Joueur 2").fill("Tom");
  await setup.getByRole("button", { name: "Lancer la partie" }).click();

  await expect(page).toHaveURL(/parcours=neon-city&mode=local/);
  await expect(page.getByText("Trou 1/3 · Par 2")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Partie locale · non classée")).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Au tour de Léa" })).toBeAttached();
  await expect(page.getByText(/Léa · Coups : 0/)).toBeVisible();

  await page.getByRole("button", { name: "Pause" }).click();
  const card = page.getByRole("dialog", { name: "Pause" }).getByRole("table", { name: "Carte de score" });
  for (const name of ["Léa", "Tom", "Joueur 3"]) await expect(card.getByRole("rowheader", { name })).toBeVisible();
});
