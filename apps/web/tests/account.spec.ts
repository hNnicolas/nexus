import { expect, test } from "@playwright/test";

const password = "correct horse battery staple";

test("register, play a full ranked round validated by the server, then log out @gpu", async ({ page }) => {
  test.setTimeout(300_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  const name = `E2E${Date.now().toString(36)}`;

  await page.goto("/register?next=/games/mini-golf-world/play");
  await page.getByLabel("Pseudo").fill(name);
  await page.getByLabel("Adresse e-mail").fill(`${name.toLowerCase()}@example.com`);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await expect(page).toHaveURL(/\/games\/mini-golf-world\/play$/);
  await expect(page.getByText("Partie classée")).toBeVisible({ timeout: 60_000 });

  // Tirs à puissance fixe : chaque trou se termine au plus tard à la limite de coups.
  const stage = page.getByRole("application", { name: "Parcours de mini-golf" });
  const result = page.getByRole("dialog", { name: /coups/ });
  const meter = page.getByRole("meter", { name: "Puissance du tir" });
  while (!(await result.isVisible())) {
    if (await meter.isVisible()) {
      await stage.focus();
      for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
    }
    await page.waitForTimeout(250);
  }

  await expect(result.getByText("Partie rejouée et validée par le serveur")).toBeVisible();
  await expect(result.getByText(/Nouveau record personnel/)).toBeVisible();
  const score = Number((await result.getByRole("heading").textContent())!.match(/(\d+) coups/)![1]);

  await page.goto("/games/mini-golf-world");
  const board = page.getByRole("region", { name: "Classement · Tropical Island" });
  await expect(board.getByRole("row", { name: new RegExp(name) })).toContainText(`${score} coups`);

  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
  expect(errors, errors.join("\n")).toEqual([]);
});

test("login shows a single accessible error for bad credentials", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Adresse e-mail").fill("nobody@example.com");
  await page.getByLabel("Mot de passe").fill("wrong password");
  await page.getByRole("button", { name: "Se connecter" }).click();
  const alert = page.getByRole("alert").filter({ hasText: /\S/ });
  await expect(alert).toHaveText("Adresse e-mail ou mot de passe incorrect.");
  await expect(alert).toBeFocused();
});

test("guests see that their round is not ranked", async ({ page }) => {
  await page.goto("/games/mini-golf-world/play");
  await expect(page.getByText("Mode invité · non classé")).toBeVisible({ timeout: 60_000 });
});

test("account page exports data and deletes the account after password confirmation", async ({ page }) => {
  const name = `Del${Date.now().toString(36)}`;
  await page.goto("/register?next=/account");
  await page.getByLabel("Pseudo").fill(name);
  await page.getByLabel("Adresse e-mail").fill(`${name.toLowerCase()}@example.com`);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Créer mon compte" }).click();

  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { name, level: 2 })).toBeVisible();
  await expect(page.getByText("Aucune partie classée pour l'instant.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Mon compte/ })).toHaveAttribute("aria-current", "page");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Télécharger mes données (JSON)" }).click();
  expect((await download).suggestedFilename()).toBe("nexus-mes-donnees.json");

  await page.getByRole("button", { name: "Supprimer mon compte" }).click();
  const dialog = page.getByRole("dialog", { name: "Supprimer votre compte ?" });
  await expect(dialog.getByLabel("Confirmez avec votre mot de passe")).toBeFocused();
  await dialog.getByLabel("Confirmez avec votre mot de passe").fill("wrong password");
  await dialog.getByRole("button", { name: "Supprimer définitivement" }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Mot de passe incorrect.");
  await dialog.getByLabel("Confirmez avec votre mot de passe").fill(password);
  await dialog.getByRole("button", { name: "Supprimer définitivement" }).click();

  await expect(page.getByText("Votre compte a été supprimé.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Se connecter" })).toBeVisible();
});

test("account page sends guests to the login page", async ({ page }) => {
  await page.goto("/account");
  await expect(page).toHaveURL(/\/login\?next=%2Faccount|\/login\?next=\/account/);
});

test("account settings rename the player and change the password", async ({ page }) => {
  const name = `Set${Date.now().toString(36)}`;
  const email = `${name.toLowerCase()}@example.com`;
  await page.goto("/register?next=/account");
  await page.getByLabel("Pseudo").fill(name);
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(password);
  await page.getByRole("button", { name: "Créer mon compte" }).click();
  await expect(page).toHaveURL(/\/account$/);

  await page.getByLabel("Pseudo affiché au classement").fill(`${name}x`);
  await page.getByRole("button", { name: "Changer de pseudo" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Pseudo mis à jour." })).toBeVisible();
  await expect(page.getByRole("link", { name: /Mon compte/ })).toContainText(`${name}x`);

  await page.getByLabel("Mot de passe actuel").fill("not my password");
  await page.getByLabel("Nouveau mot de passe").fill("another strong passphrase");
  await page.getByRole("button", { name: "Changer de mot de passe" }).click();
  await expect(page.getByText("Mot de passe incorrect.")).toBeVisible();
  await expect(page.getByLabel("Mot de passe actuel")).toHaveAttribute("aria-invalid", "true");

  await page.getByLabel("Mot de passe actuel").fill(password);
  await page.getByRole("button", { name: "Changer de mot de passe" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Mot de passe changé." })).toBeVisible();

  await page.getByRole("main").getByRole("button", { name: "Se déconnecter" }).click();
  await page.goto("/login");
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill("another strong passphrase");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/games$/);
});
