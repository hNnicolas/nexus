import { hash, verify } from "@node-rs/argon2";

// Paramètres OWASP pour Argon2id : 19 Mio, 2 itérations.
const OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (password: string) => hash(password, OPTIONS);

/** Haché factice : un e-mail inconnu coûte le même temps qu'un mot de passe faux. */
let dummyHash: Promise<string> | null = null;

export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  dummyHash ??= hashPassword("nexus-timing-equalizer");
  try {
    const ok = await verify(stored ?? (await dummyHash), password);
    return stored !== null && ok;
  } catch {
    return false;
  }
}
