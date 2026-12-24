import { expect, test, type Page } from "@playwright/test";

test.skip(!process.env.E2E_REALTIME_URL, "serveur temps réel non démarré (E2E_REALTIME_URL)");

const pick = (page: Page, name: string) => page.getByRole("group", { name: "Votre combattant" }).getByText(name, { exact: true }).click();

test("online duel: two players fight the same match on their own screens @gpu", async ({ browser }) => {
  const host = await (await browser.newContext()).newPage();
  const errors: string[] = [];
  host.on("pageerror", (e) => errors.push(e.message));
  await host.goto("/games/lantern-duel/en-ligne");
  await host.getByLabel("Votre nom").fill("Léa");
  await host.getByRole("button", { name: "Créer la salle" }).click();
  await expect(host).toHaveURL(/salle=[A-Z0-9]{5}/);
  const code = new URL(host.url()).searchParams.get("salle")!;
  await pick(host, "Tetsu");
  await expect(host.getByRole("button", { name: "Lancer le duel" })).toBeDisabled();

  const guest = await (await browser.newContext()).newPage();
  guest.on("pageerror", (e) => errors.push(e.message));
  await guest.goto(`/games/lantern-duel/en-ligne?salle=${code}`);
  await guest.getByLabel("Votre nom").fill("Tom");
  await guest.getByRole("button", { name: "Rejoindre" }).click();
  await pick(guest, "Hana");
  await expect(guest.getByText("En attente du lancement par l'hôte…")).toBeVisible();
  await expect(host.getByRole("listitem").filter({ hasText: "Tom" })).toContainText("Hana");

  await host.getByLabel("Arène").selectOption({ label: "Temple des nuages" });
  await host.getByRole("button", { name: "Lancer le duel" }).click();

  const hana = (page: Page) => page.getByRole("meter", { name: "Santé de Hana" });
  for (const page of [host, guest]) await expect(hana(page)).toBeVisible({ timeout: 90_000 });
  await expect(host.getByRole("button", { name: "Pause" })).toHaveCount(0);

  await expect(host.getByText("Combattez !").first()).toBeAttached({ timeout: 20_000 });
  // L'hôte avance et frappe : les deux écrans voient la même santé.
  const arena = host.getByRole("application", { name: "Arène de Lantern Duel" });
  await arena.focus();
  await host.keyboard.down("d");
  await host.waitForTimeout(1500);
  await host.keyboard.up("d");
  await expect(async () => {
    await host.keyboard.press("j");
    await host.keyboard.press("j");
    await host.keyboard.down("d");
    await host.waitForTimeout(150);
    await host.keyboard.up("d");
    expect(Number(await hana(guest).getAttribute("aria-valuenow"))).toBeLessThan(Number(await hana(guest).getAttribute("aria-valuemax")));
  }).toPass({ timeout: 30_000 });
  await expect(async () => {
    expect(await hana(host).getAttribute("aria-valuenow")).toBe(await hana(guest).getAttribute("aria-valuenow"));
  }).toPass({ timeout: 5_000 });
  expect(errors).toEqual([]);
});
