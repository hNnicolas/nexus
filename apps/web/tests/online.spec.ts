import { expect, test, type Browser, type Page } from "@playwright/test";

test.skip(!process.env.E2E_REALTIME_URL, "serveur temps réel non démarré (E2E_REALTIME_URL)");

async function openRoom(browser: Browser): Promise<{ host: Page; guest: Page }> {
  const host = await (await browser.newContext()).newPage();
  await host.goto("/games/mini-golf-world/en-ligne");
  await host.getByLabel("Votre nom").fill("Léa");
  await host.getByLabel("Parcours").selectOption({ label: "Récif de Corail" });
  await host.getByRole("button", { name: "Créer la salle" }).click();
  await expect(host).toHaveURL(/salle=[A-Z0-9]{5}/);
  const code = new URL(host.url()).searchParams.get("salle")!;
  await expect(host.getByText(code, { exact: true })).toBeVisible();
  await expect(host.getByRole("button", { name: "Lancer la partie" })).toBeDisabled();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/games/mini-golf-world/en-ligne?salle=${code}`);
  await expect(guest.getByLabel("Code de la salle")).toHaveValue(code);
  await guest.getByLabel("Votre nom").fill("Tom");
  await guest.getByRole("button", { name: "Rejoindre" }).click();
  await expect(guest.getByText("En attente du lancement par l'hôte…")).toBeVisible();
  await expect(host.getByRole("listitem").filter({ hasText: "Tom" })).toBeVisible();

  await host.getByRole("button", { name: "Lancer la partie" }).click();
  for (const page of [host, guest]) {
    await expect(page.getByText("Trou 1/3 · Par 2")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText("Partie en ligne · non classée")).toBeVisible();
  }
  return { host, guest };
}

test("online room: create, share the code, join and start", async ({ browser }) => {
  const { host, guest } = await openRoom(browser);
  await expect(host.getByText(/Léa \(vous\) · Coups : 0/)).toBeVisible();
  await expect(guest.getByText(/Léa · Coups : 0/)).toBeVisible();
});

test("online room: a shot played by the host replays on the guest @gpu", async ({ browser }) => {
  const { host, guest } = await openRoom(browser);
  await expect(guest.getByText("Léa vise…")).toBeVisible({ timeout: 20_000 });
  await expect(host.getByRole("meter", { name: "Puissance du tir" })).toBeVisible({ timeout: 20_000 });
  await host.getByRole("application", { name: "Parcours de mini-golf" }).focus();
  for (let i = 0; i < 8; i++) await host.keyboard.press("ArrowUp");
  await host.keyboard.press("Enter");
  await expect(host.getByText(/Coups : 1/)).toBeVisible();
  await expect(guest.getByText(/Léa · Coups : 1/)).toBeVisible({ timeout: 20_000 });
  await expect(guest.getByRole("meter")).toHaveCount(0);
});
