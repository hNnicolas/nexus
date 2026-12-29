import { expect, test } from "@playwright/test";

type Page = import("@playwright/test").Page;
const stage = (page: Page) => page.getByTestId("hub-stage");
const portal = (page: Page, name: string) => page.getByRole("region", { name: "Les portails" }).getByRole("link", { name });

test("hub renders the 3D city and lists every portal @responsive", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const island = page.waitForResponse((r) => new URL(r.url()).pathname === "/assets/hub/props/kaykit_medieval_hexagon.glb" && r.ok());
  const knight = page.waitForResponse((r) => new URL(r.url()).pathname === "/assets/hub/characters/kaykit_knight.glb" && r.ok());
  await page.goto("/hub");
  await expect(page.locator("h1")).toHaveText("La cité flottante");
  const portals = page.getByRole("region", { name: "Les portails" }).getByRole("link");
  await expect(portals).toHaveCount(7);
  await expect(portal(page, "Mini Golf World")).toHaveAttribute("href", "/games/mini-golf-world/play");
  await expect(portal(page, "Kart Universe")).toHaveAttribute("href", "/games/kart-universe/play");
  await expect(portal(page, "Party Rush")).toHaveAttribute("href", "/games/party-rush");
  await expect(stage(page)).toHaveAttribute("data-scene-state", "ready");
  await expect(stage(page).locator("canvas")).toBeVisible();
  await island;
  await knight;
  const bodyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(bodyWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(errors).toEqual([]);
});

test("keyboard focus on a portal drives the scene, Enter opens it", async ({ page }) => {
  await page.goto("/hub");
  await expect(stage(page)).toHaveAttribute("data-scene-state", "ready");
  const party = portal(page, "Party Rush");
  await party.focus();
  await expect(stage(page)).toHaveAttribute("data-focused", "party-rush");
  await expect(party).toHaveAccessibleDescription(/Quartier de l'Arène.*Portail en construction/);
  await page.keyboard.press("Enter");
  // La CI charge le code de la page à la demande : la navigation peut y dépasser cinq secondes.
  await expect(page).toHaveURL(/\/games\/party-rush$/, { timeout: 15_000 });
});

test("clicking a portal in the 3D view enters it", async ({ page }) => {
  await page.goto("/hub");
  await expect(stage(page)).toHaveAttribute("data-scene-state", "ready");
  await page.getByRole("button", { name: "Mettre l'animation en pause" }).click();
  await portal(page, "Mini Golf World").focus();
  await portal(page, "Mini Golf World").blur();
  // Caméra recentrée sur le premier portail : il se trouve au centre bas de la vue.
  const box = (await stage(page).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height * 0.62);
  await expect(page).toHaveURL(/\/games\/mini-golf-world\/play$/);
});

test("reduced motion starts paused and the animation can be resumed", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/hub");
  await expect(stage(page)).toHaveAttribute("data-scene-state", "ready");
  await page.getByRole("button", { name: "Reprendre l'animation" }).click();
  await expect(page.getByRole("button", { name: "Mettre l'animation en pause" })).toBeVisible();
});

test("without WebGL the portals stay usable", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      return type.startsWith("webgl") ? null : (original as (...a: unknown[]) => unknown).call(this, type, ...args);
    } as typeof original;
  });
  await page.goto("/hub");
  await expect(page.getByRole("status")).toContainText("WebGL 2");
  await expect(stage(page).locator("canvas")).toHaveCount(0);
  await portal(page, "Mini Golf World").click();
  await expect(page).toHaveURL(/\/games\/mini-golf-world\/play$/);
});

test("data saver defers the 3D view until asked", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "connection", { value: { saveData: true }, configurable: true });
  });
  await page.goto("/hub");
  await expect(stage(page)).toHaveAttribute("data-scene-state", "deferred");
  await expect(stage(page).locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: "Charger la vue 3D" }).click();
  await expect(stage(page)).toHaveAttribute("data-scene-state", "ready");
});

test("header fits a phone screen when signed in with a long pseudo @responsive", async ({ page }) => {
  await page.route("**/api/auth/me", (route) =>
    route.fulfill({
      json: { profile: { id: "u1", displayName: "UnPseudoVraimentTrèsLong", kind: "account", xp: 6000, level: 12 } },
    }),
  );
  await page.goto("/hub");
  await expect(page.getByRole("link", { name: /Mon compte : UnPseudo/ })).toBeVisible();
  const bodyWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(bodyWidth).toBeLessThanOrEqual(page.viewportSize()!.width);
});
