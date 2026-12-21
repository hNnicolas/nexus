import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = {
  title: "Créer un compte",
  description: "Créez un compte NEXUS : vos parties sont validées par le serveur et comptent pour le classement.",
  robots: { index: false },
};

export default function RegisterPage() {
  return (
    <AuthPage
      mode="register"
      title="Créer un compte"
      intro="Vos parties sont rejouées et validées par le serveur avant d'entrer au classement public."
    />
  );
}
