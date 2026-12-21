import { z } from "zod";

export const emailSchema = z.email("Adresse e-mail invalide.").max(254).transform((v) => v.trim().toLowerCase());
export const passwordSchema = z.string().min(10, "10 caractères minimum.").max(128);
export const displayNameSchema = z
  .string()
  .trim()
  .min(3, "3 caractères minimum.")
  .max(24, "24 caractères maximum.")
  .regex(/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u, "Lettres, chiffres, espaces, - et _ uniquement.");

export const DISPLAY_NAME_TAKEN = "Ce pseudo est déjà pris.";
