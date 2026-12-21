import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = {
  title: "Connexion",
  description: "Connectez-vous à NEXUS pour retrouver votre progression et entrer au classement.",
  robots: { index: false },
};

export default function LoginPage() {
  return <AuthPage mode="login" title="Connexion" intro="Retrouvez votre progression et vos scores classés." />;
}
