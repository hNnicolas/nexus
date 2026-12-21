import type { GameAvailability } from "@nexus/shared-types";

export function AvailabilityBadge({ availability }: { availability: GameAvailability }) {
  const playable = availability === "playable";
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium backdrop-blur ${
        playable ? "border-cyan/50 bg-void/70 text-cyan" : "border-line bg-void/70 text-silver"
      }`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${playable ? "bg-cyan" : "bg-silver"}`} />
      {playable ? "Jouable" : "En développement"}
    </span>
  );
}
