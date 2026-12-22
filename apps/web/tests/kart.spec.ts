import { expect, test } from "@playwright/test";

test("kart race loads, counts down and accepts keyboard driving", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const assets = new Set<string>();
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/assets/kart-universe/") && r.ok()) assets.add(path);
  });
  await page.goto("/games/kart-universe/play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kart Universe : Boucle Aurora");
  await expect(page.getByText("Tour 1/3")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("list", { name: "Classement en direct" }).getByRole("listitem")).toHaveCount(5);
  await expect(page.getByRole("meter", { name: "Charge du mini-turbo" })).toHaveAttribute("aria-valuenow", "0");
  await page.getByRole("button", { name: "Pause" }).click();
  const dialog = page.getByRole("dialog", { name: "Pause" });
  await expect(dialog.getByRole("button", { name: "Reprendre" })).toBeFocused();
  await expect(dialog).toContainText("Maintenez Espace en tournant pour drifter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("application", { name: "Course de karts" })).toBeFocused();
  expect(errors).toEqual([]);
  expect([...assets]).toEqual(
    expect.arrayContaining([
      "/assets/kart-universe/vehicles/kenney_car_kit.glb",
      "/assets/kart-universe/vehicles/atomic_go_kart.glb",
      "/assets/kart-universe/props/scifi_tower.glb",
      "/assets/kart-universe/props/scifi_laser_barrier.glb",
      "/assets/kart-universe/props/scifi_terminal.glb",
      "/assets/kart-universe/characters/moon_walk_astronaut.glb",
      "/assets/kart-universe/items/scifi_drone.glb",
      "/assets/kart-universe/items/thorned_mine.glb",
      "/assets/kart-universe/props/scifi_gate.glb",
      "/assets/kart-universe/props/quad_drone.glb",
      "/assets/kart-universe/props/track_cones.glb",
      "/assets/kart-universe/props/track_safety_rail.glb",
      "/assets/kart-universe/props/track_fence.glb",
      "/assets/kart-universe/characters/lost_astronaut.glb",
      "/assets/kart-universe/characters/low_poly_robot.glb",
      "/assets/kart-universe/characters/scifi_pilot.glb",
      "/assets/kart-universe/characters/low_poly_character.glb",
      "/assets/kart-universe/props/kaykit_space_base_bits.glb",
      "/assets/kart-universe/textures/asphalt_track_diff.webp",
      "/assets/kart-universe/textures/cracked_red_ground_diff.webp",
    ]),
  );
});

test("kart accelerates once the countdown is over @gpu", async ({ page }) => {
  await page.goto("/games/kart-universe/play");
  await expect(page.getByText("Tour 1/3")).toBeVisible({ timeout: 60_000 });
  await page.getByRole("application", { name: "Course de karts" }).focus();
  await expect(page.getByRole("status").filter({ hasText: "Partez" })).toBeAttached({ timeout: 10_000 });
  await expect(page.getByRole("group", { name: "Objet" })).toContainText("Aucun objet");
  await page.keyboard.down("ArrowUp");
  await expect(page.getByText(/^[4-9]\dkm\/h$|^\d{3}km\/h$/)).toBeVisible({ timeout: 10_000 });
  await page.keyboard.up("ArrowUp");
  await page.screenshot({ path: "test-results/kart.png" });
});

test("the coastal circuit loads its Racing Kit decor and is listed on the game page @gpu", async ({ page }) => {
  await page.goto("/games/kart-universe");
  await expect(page.getByRole("link", { name: "Jouer : Vallée du Couchant" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Jouer : Huit Émeraude" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Jouer : Viaduc des Lagons" })).toBeVisible();
  const link = page.getByRole("link", { name: "Jouer : Circuit des Falaises" });
  await expect(link).toBeVisible();
  const decor = page.waitForResponse((r) => new URL(r.url()).pathname === "/assets/kart-universe/props/kenney_racing_kit.glb" && r.ok());
  const crowd = page.waitForResponse((r) => new URL(r.url()).pathname === "/assets/kart-universe/props/kenney_mini_characters.glb" && r.ok());
  const boats = page.waitForResponse((r) => new URL(r.url()).pathname === "/assets/kart-universe/props/kenney_watercraft.glb" && r.ok());
  await link.click();
  await expect(page).toHaveURL(/circuit=circuit-des-falaises/);
  await decor;
  await crowd;
  await boats;
  await expect(page.getByText("Tour 1/3")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/Circuit des Falaises · Course/)).toBeVisible();
});

test("the viaduct circuit races in autopilot without errors @gpu", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/games/kart-universe/play?circuit=viaduc-des-lagons&pilote=auto");
  await expect(page.getByText(/Viaduc des Lagons · Course/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText("Tour 1/3")).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(6000);
  expect(errors).toEqual([]);
});
