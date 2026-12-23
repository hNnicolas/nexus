"use client";

import { useEffect, useRef } from "react";
import type { FishingGauge as Gauge } from "@nexus/kawaii-town";

/**
 * Jauge de ferrage : mise à jour directement dans le DOM à chaque image, sans re-rendu React.
 * `bind` reçoit la fonction à appeler avec l'état de la jauge.
 */
export function FishingGauge({ bind }: { bind(update: ((g: Gauge | null) => void) | null): void }) {
  const zoneRef = useRef<HTMLDivElement>(null);
  const fishRef = useRef<HTMLSpanElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let lastStep = -1;
    let lastIn: boolean | null = null;
    bind((g) => {
      if (!g || !zoneRef.current || !fishRef.current || !barRef.current || !progressRef.current || !textRef.current) return;
      zoneRef.current.style.bottom = `${(g.zone - g.size / 2) * 100}%`;
      zoneRef.current.style.height = `${g.size * 100}%`;
      fishRef.current.style.bottom = `calc(${g.fish * 100}% - 0.75rem)`;
      const pct = Math.max(0, Math.min(100, g.progress * 100));
      barRef.current.style.width = `${pct}%`;
      const step = Math.round(pct / 10) * 10;
      if (step !== lastStep) {
        lastStep = step;
        progressRef.current.setAttribute("aria-valuenow", String(step));
      }
      if (g.inZone !== lastIn) {
        lastIn = g.inZone;
        textRef.current.textContent = g.inZone ? "✓ Dans la zone" : "✗ Hors de la zone";
        zoneRef.current.dataset.in = String(g.inZone);
      }
    });
    return () => bind(null);
  }, [bind]);

  return (
    <section aria-label="Combat avec le poisson" className="flex items-end gap-3 rounded-2xl bg-void/80 p-3 backdrop-blur">
      <div aria-hidden="true" className="relative h-44 w-10 overflow-hidden rounded-full border border-ivory/30 bg-[#1d4f63]">
        <div
          ref={zoneRef}
          className="absolute inset-x-0.5 rounded-full border-2 border-dashed border-ivory/70 bg-ivory/20 data-[in=true]:border-solid data-[in=true]:border-[#9ff0b0] data-[in=true]:bg-[#9ff0b0]/35"
        />
        <span ref={fishRef} className="absolute left-1/2 -translate-x-1/2 text-xl leading-none">
          🐟
        </span>
      </div>
      <div className="w-36 text-sm">
        <p className="font-semibold">Maintenez E</p>
        <p className="text-xs text-silver">La zone monte tant que vous maintenez, et redescend quand vous relâchez. Gardez-y le poisson.</p>
        <span ref={textRef} className="mt-2 block text-xs font-semibold" />
        <div ref={progressRef} role="progressbar" aria-label="Prise du poisson" aria-valuemin={0} aria-valuemax={100} aria-valuenow={30} className="mt-1 h-2 overflow-hidden rounded-full bg-ivory/15">
          <div ref={barRef} className="h-full w-[30%] rounded-full bg-[#ffd166]" />
        </div>
      </div>
    </section>
  );
}
