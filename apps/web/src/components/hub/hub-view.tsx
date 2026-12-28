"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { GameSlug } from "@nexus/shared-types";
import { HUB_PORTALS } from "@/content/hub";
import type { HubSceneHandle } from "./hub-scene";

type SceneState =
  | "checking"
  | "deferred"
  | "loading"
  | "ready"
  | "unsupported"
  | "error";

const SCENE_NOTES: Partial<Record<SceneState, string>> = {
  checking: "Chargement de la cité…",
  loading: "Chargement de la cité…",
  unsupported:
    "La vue 3D nécessite WebGL 2, indisponible sur cet appareil. Tous les portails restent accessibles dans la liste.",
  error:
    "La vue 3D n'a pas pu démarrer. Tous les portails restent accessibles dans la liste.",
};

type Capability = "unknown" | "webgl" | "save-data" | "none";

const noop = () => () => {};

function readCapability(): Capability {
  let webgl = false;
  try {
    webgl = document.createElement("canvas").getContext("webgl2") !== null;
  } catch {}
  if (!webgl) return "none";
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  return connection?.saveData === true ? "save-data" : "webgl";
}

let capability: Capability | null = null;
const getCapability = () => (capability ??= readCapability());

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
const subscribeReducedMotion = (cb: () => void) => {
  const mq = matchMedia(REDUCED_MOTION);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

export function HubView() {
  const router = useRouter();
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HubSceneHandle | null>(null);
  const support = useSyncExternalStore(
    noop,
    getCapability,
    () => "unknown" as const,
  );
  const reducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    () => matchMedia(REDUCED_MOTION).matches,
    () => true,
  );
  const [requested, setRequested] = useState(false);
  const [load, setLoad] = useState<"loading" | "ready" | "error">("loading");
  const [pauseChoice, setPauseChoice] = useState<boolean | null>(null);
  const [focused, setFocused] = useState<GameSlug | null>(null);
  const [hovered, setHovered] = useState<GameSlug | null>(null);

  const enabled = support === "webgl" || (support === "save-data" && requested);
  const sceneState: SceneState =
    support === "unknown"
      ? "checking"
      : support === "none"
        ? "unsupported"
        : !enabled
          ? "deferred"
          : load;
  const paused = pauseChoice ?? reducedMotion;

  const openPortal = useEffectEvent((slug: GameSlug) => {
    const portal = HUB_PORTALS.find((p) => p.slug === slug);
    if (portal) router.push(portal.href);
  });
  const previewPortal = useEffectEvent((slug: GameSlug | null) => {
    setHovered(slug);
    const portal = HUB_PORTALS.find((p) => p.slug === slug);
    if (portal) router.prefetch(portal.href);
  });
  const initialMotion = useEffectEvent(() => ({ reducedMotion, paused }));

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !enabled) return;
    let disposed = false;
    const motion = initialMotion();
    import("./hub-scene")
      .then(({ createHubScene }) => {
        if (disposed) return;
        const scene = createHubScene(stage, {
          portals: HUB_PORTALS,
          reducedMotion: motion.reducedMotion,
          onHover: (slug) => previewPortal(slug),
          onSelect: (slug) => openPortal(slug),
        });
        scene.setPaused(motion.paused);
        sceneRef.current = scene;
        setLoad("ready");
      })
      .catch((err: unknown) => {
        console.error(err);
        if (!disposed) setLoad("error");
      });

    return () => {
      disposed = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    sceneRef.current?.focus(focused);
  }, [focused, sceneState]);

  useEffect(() => {
    sceneRef.current?.setPaused(paused);
  }, [paused, sceneState]);

  const togglePause = () => setPauseChoice(!paused);

  const active = HUB_PORTALS.find((p) => p.slug === (hovered ?? focused));
  const note = SCENE_NOTES[sceneState];

  return (
    <div className="grid lg:min-h-dvh lg:grid-cols-[minmax(0,1fr)_26rem]">
      <section
        aria-labelledby="hub-title"
        className="relative h-[66dvh] min-h-96 overflow-hidden border-b border-line/60 lg:h-auto lg:border-r lg:border-b-0"
      >
        <div
          ref={stageRef}
          aria-hidden="true"
          data-testid="hub-stage"
          data-scene-state={sceneState}
          data-focused={focused ?? ""}
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_60%,rgba(154,117,255,0.18),transparent_60%)]"
        />
        <div className="pointer-events-none absolute top-24 left-5 sm:left-8 lg:top-28">
          <p className="eyebrow">Hub NEXUS</p>
          <h1 id="hub-title" className="font-display mt-3 text-5xl sm:text-6xl">
            La cité flottante
          </h1>
        </div>
        {note && (
          <p
            role="status"
            className="absolute inset-x-5 bottom-6 mx-auto max-w-md rounded-2xl border border-line bg-coal/90 px-5 py-4 text-center text-sm text-silver"
          >
            {note}
          </p>
        )}
        {sceneState === "deferred" && (
          <div className="absolute inset-x-5 bottom-6 mx-auto max-w-md rounded-2xl border border-line bg-coal/90 px-5 py-4 text-center text-sm text-silver">
            <p>
              Le mode économie de données est actif : la vue 3D (environ 150 ko)
              n&apos;est pas chargée automatiquement.
            </p>
            <button
              type="button"
              className="btn-ghost mt-3"
              onClick={() => setRequested(true)}
            >
              Charger la vue 3D
            </button>
          </div>
        )}
        {sceneState === "ready" && (
          <>
            <p
              aria-hidden="true"
              className="pointer-events-none absolute bottom-5 left-5 max-w-[55%] text-xs tracking-[0.2em] text-silver uppercase sm:left-8"
            >
              {active
                ? `${active.district} · ${active.title}`
                : "Faites glisser pour tourner autour de la cité"}
            </p>
            <button
              type="button"
              onClick={togglePause}
              className="btn-ghost absolute right-4 bottom-4 bg-void/70 px-4 py-2 text-xs backdrop-blur"
            >
              {paused ? "Reprendre l'animation" : "Mettre l'animation en pause"}
            </button>
          </>
        )}
      </section>

      <section
        aria-labelledby="hub-portals-title"
        className="px-5 pt-8 pb-16 sm:px-8 lg:pt-32"
      >
        <h2 id="hub-portals-title" className="font-display text-4xl">
          Les portails
        </h2>
        <p className="mt-3 text-sm text-silver">
          Chaque quartier de la cité ouvre sur un univers. Un portail éteint
          mène à un jeu encore en développement.
        </p>
        <ul className="mt-8 grid gap-3" onMouseLeave={() => setFocused(null)}>
          {HUB_PORTALS.map((p) => {
            const isActive = p.slug === focused || p.slug === hovered;
            return (
              <li key={p.slug}>
                <Link
                  href={p.href}
                  onFocus={() => setFocused(p.slug)}
                  onBlur={() => setFocused(null)}
                  onMouseEnter={() => setFocused(p.slug)}
                  aria-describedby={`portal-${p.slug}`}
                  className={`group block rounded-2xl border p-5 transition duration-300 ease-cinematic ${
                    isActive
                      ? "border-silver bg-white/5"
                      : "border-line hover:border-silver"
                  }`}
                >
                  <span className="flex items-center justify-between gap-3">
                    <span className="text-lg font-medium">{p.title}</span>
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{
                        background: p.palette.accent,
                        opacity: p.playable ? 1 : 0.45,
                      }}
                    />
                  </span>
                  <span
                    id={`portal-${p.slug}`}
                    className="mt-1 block text-sm text-silver"
                  >
                    <span className="block">
                      {p.district} — {p.blurb}
                    </span>
                    <span
                      className={`mt-2 block text-xs font-medium tracking-wide uppercase ${p.playable ? "text-cyan" : "text-silver"}`}
                    >
                      {p.playable
                        ? "Portail ouvert · jouer maintenant"
                        : "Portail en construction · voir la fiche"}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
