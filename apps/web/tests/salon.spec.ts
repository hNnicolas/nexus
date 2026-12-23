import { expect, test, type Browser, type Page } from "@playwright/test";

test.skip(!process.env.E2E_REALTIME_URL, "serveur temps réel non démarré (E2E_REALTIME_URL)");

async function openSalon(browser: Browser): Promise<{ screen: Page; phone: Page }> {
  const screen = await (await browser.newContext()).newPage();
  await screen.goto("/games/mini-golf-world/salon");
  await expect(screen).toHaveURL(/salle=[A-Z0-9]{5}/);
  const code = new URL(screen.url()).searchParams.get("salle")!;
  await expect(screen.getByRole("img", { name: `QR code du salon ${code}` })).toBeVisible();
  await expect(screen.getByRole("button", { name: "Lancer la partie" })).toBeDisabled();
  await screen.getByText("Récif de Corail").click();
  await expect(screen.getByRole("radio", { name: /Récif de Corail/ })).toBeChecked();

  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
  await phone.goto(`/games/mini-golf-world/manette?salle=${code}`);
  await expect(phone.getByLabel("Code du salon")).toHaveValue(code);
  await phone.getByLabel("Votre nom").fill("Léa");
  await phone.getByRole("button", { name: "Prendre une manette" }).click();
  await expect(phone.getByText("La partie se lance depuis l'écran.", { exact: false })).toBeVisible();
  await expect(screen.getByRole("listitem").filter({ hasText: "Léa" })).toBeVisible();

  await screen.getByRole("button", { name: "Lancer la partie" }).click();
  await expect(screen.getByText("Trou 1/3 · par 2")).toBeVisible({ timeout: 60_000 });
  return { screen, phone };
}

test("salon: the screen shows a QR code, a phone joins and the screen starts the game", async ({ browser }) => {
  const { phone } = await openSalon(browser);
  await expect(phone.getByRole("heading", { name: "Léa" })).toBeVisible();
});

test("salon: the phone aims and shoots, the screen plays the shot @gpu", async ({ browser }) => {
  const { screen, phone } = await openSalon(browser);
  await expect(phone.getByText("À vous de jouer !")).toBeVisible({ timeout: 30_000 });
  await phone.getByLabel(/Puissance/).fill("40");
  await phone.getByRole("button", { name: "Frapper" }).click();
  await expect(screen.getByRole("region", { name: "Scores" }).getByText("1", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(phone.getByText("À vous de jouer !")).toBeVisible({ timeout: 30_000 });
});
