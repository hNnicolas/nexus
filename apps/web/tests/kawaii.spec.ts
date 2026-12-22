import { expect, test } from "@playwright/test";

test("kawaii town loads the street, the stall orders and keyboard controls", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !m.text().includes("Failed to load resource") && errors.push(m.text()));
  const assets = new Set<string>();
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/assets/kawaii-town/") && r.ok()) assets.add(path);
  });
  await page.goto("/games/kawaii-town/play");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Kawaii Town");
  const orders = page.getByRole("region", { name: "Commandes des stands" });
  await expect(orders.getByRole("article")).toHaveCount(3, { timeout: 60_000 });
  await expect(page.getByRole("meter", { name: "Patience du Food truck" })).toBeVisible();
  await expect(page.getByText("Distributeur prêt")).toBeVisible();
  await page.getByRole("button", { name: "Pause" }).click();
  const dialog = page.getByRole("dialog", { name: "Pause" });
  await expect(dialog.getByRole("button", { name: "Reprendre" })).toBeFocused();
  await expect(dialog).toContainText("trois stands passent commande");
  await page.keyboard.press("Escape");
  const stage = page.getByRole("application", { name: "Ville de Kawaii Town" });
  await expect(stage).toBeFocused();
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(800);
  await page.keyboard.up("ArrowUp");
  expect(errors).toEqual([]);
  expect([...assets]).toEqual(
    expect.arrayContaining([
      "/assets/kawaii-town/environment/kawaii_town_street.glb",
      "/assets/kawaii-town/characters/kawaii_mini_characters.glb",
      "/assets/kawaii-town/props/kawaii_yatai.glb",
      "/assets/kawaii-town/props/kawaii_kakigori_stall.glb",
      "/assets/kawaii-town/props/kawaii_vending_machine.glb",
      "/assets/kawaii-town/items/kawaii_takoyaki.glb",
    ]),
  );
});
