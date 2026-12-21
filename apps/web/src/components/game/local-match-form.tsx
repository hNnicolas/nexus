"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { COURSES } from "@nexus/mini-golf-world/courses";

export const LOCAL_PLAYERS_KEY = "nexus:golf:players";
const NAME_MAX = 16;
const COUNTS = [2, 3, 4] as const;

/** Les noms restent dans l'onglet (sessionStorage) : ils ne passent ni par l'URL ni par le serveur. */
export function LocalMatchForm() {
  const router = useRouter();
  const id = useId();
  const [count, setCount] = useState<number>(2);
  const [names, setNames] = useState<string[]>(["", "", "", ""]);
  const [course, setCourse] = useState(COURSES[0]!.id);

  return (
    <form
      className="mt-6 grid gap-6 rounded-2xl border border-line bg-coal p-6 lg:grid-cols-[1fr_2fr]"
      onSubmit={(e) => {
        e.preventDefault();
        const players = names.slice(0, count).map((n, i) => n.trim().slice(0, NAME_MAX) || `Joueur ${i + 1}`);
        sessionStorage.setItem(LOCAL_PLAYERS_KEY, JSON.stringify(players));
        router.push(`/games/mini-golf-world/play?parcours=${course}&mode=local`);
      }}
    >
      <div className="grid content-start gap-5">
        <fieldset>
          <legend className="text-sm text-silver">Nombre de joueurs</legend>
          <div className="mt-2 flex gap-2">
            {COUNTS.map((n) => (
              <label
                key={n}
                className="cursor-pointer rounded-full border border-line px-4 py-2 text-sm has-checked:border-ivory has-checked:bg-ivory has-checked:font-medium has-checked:text-void has-focus-visible:outline-2 has-focus-visible:outline-cyan"
              >
                <input type="radio" name={`${id}-count`} value={n} checked={count === n} onChange={() => setCount(n)} className="sr-only" />
                {n} joueurs
              </label>
            ))}
          </div>
        </fieldset>
        <div>
          <label htmlFor={`${id}-course`} className="text-sm text-silver">
            Parcours
          </label>
          <select
            id={`${id}-course`}
            value={course}
            onChange={(e) => setCourse(e.target.value)}
            className="mt-2 block w-full rounded-xl border border-line bg-void px-3 py-2 text-ivory"
          >
            {COURSES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="grid content-start gap-3 sm:grid-cols-2">
        <legend className="mb-2 text-sm text-silver">Noms (facultatifs, {NAME_MAX} caractères au plus)</legend>
        {Array.from({ length: count }, (_, i) => (
          <div key={i}>
            <label htmlFor={`${id}-name-${i}`} className="text-sm">
              Joueur {i + 1}
            </label>
            <input
              id={`${id}-name-${i}`}
              value={names[i]}
              maxLength={NAME_MAX}
              autoComplete="off"
              placeholder={`Joueur ${i + 1}`}
              onChange={(e) => setNames((prev) => prev.map((n, j) => (j === i ? e.target.value : n)))}
              className="mt-1 block w-full rounded-xl border border-line bg-void px-3 py-2 text-ivory placeholder:text-silver"
            />
          </div>
        ))}
        <div className="sm:col-span-2">
          <button type="submit" className="btn-primary mt-2">
            Lancer la partie
          </button>
        </div>
      </fieldset>
    </form>
  );
}
