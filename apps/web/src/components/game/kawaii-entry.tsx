"use client";

import { useSearchParams } from "next/navigation";
import { KawaiiPlayer } from "./kawaii-player";
import { SakuraPlayer } from "./sakura-player";

/** Sakura World (exploration) par défaut, le défi Matsuri avec ?mode=matsuri. */
export function KawaiiEntry() {
  return useSearchParams().get("mode") === "matsuri" ? <KawaiiPlayer /> : <SakuraPlayer />;
}
