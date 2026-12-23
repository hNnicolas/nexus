"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { createGuestSdk } from "@nexus/game-sdk";
import { CHARACTER_NAMES, ENERGY_MAX, GOALS, QUESTS, SEASON_INFO, WEATHER_INFO, newProgress, parseSave, type ExploreHandle, type ExploreState, type FishingGauge as Gauge, type Progress } from "@nexus/kawaii-town";
import { FishingGauge } from "./fishing-gauge";
import { DebugPanel, InventoryContent, MenuContent, Panel, QuestContent, ShopContent, yen } from "./sakura-panels";

const SAVE_KEY = "nexus:sakura:save";
const MATSURI_BEST_KEY = "nexus:kawaii:best";
const ASSIST_KEY = "nexus:sakura:fishing-assist";
const STICK_RADIUS = 48;

const coarse = (cb: () => void) => {
  const mq = matchMedia("(pointer: coarse)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

type PanelId = "inventory" | "quests" | "shop" | "menu";

export function SakuraPlayer() {
  const hostRef = useRef<HTMLDivElement>(null);
  const minimapRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<ExploreHandle | null>(null);
  const dialogueRef = useRef<HTMLDialogElement>(null);
  const panels = useRef<Record<PanelId, HTMLDialogElement | null>>({ inventory: null, quests: null, shop: null, menu: null });
  const stickRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const runRef = useRef(false);
  const vecRef = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [state, setState] = useState<ExploreState | null>(null);
  const [error, setError] = useState<"webgl" | "assets" | "crash" | null>(null);
  const [saved, setSaved] = useState<Progress | null>(null);
  const [muted, setMuted] = useState(false);
  const [debug, setDebug] = useState(false);
  const [line, setLine] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);
  const [assist, setAssist] = useState(() => typeof window !== "undefined" && localStorage.getItem(ASSIST_KEY) === "1");
  const gaugeRef = useRef<((g: Gauge | null) => void) | null>(null);
  const bindGauge = useCallback((fn: ((g: Gauge | null) => void) | null) => {
    gaugeRef.current = fn;
  }, []);
  const helpId = useId();
  const touchDevice = useSyncExternalStore(
    coarse,
    () => matchMedia("(pointer: coarse)").matches,
    () => false,
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const progress = parseSave(localStorage.getItem(SAVE_KEY));
    setSaved(progress);
    const best = Number(localStorage.getItem(MATSURI_BEST_KEY) ?? 0);
    import("@nexus/kawaii-town")
      .then(({ mountExplore }) => {
        if (disposed) return;
        handleRef.current = mountExplore(host, {
          sdk: createGuestSdk(window.localStorage),
          assetBase: "/assets/kawaii-town",
          reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
          progress: progress ?? newProgress(),
          matsuriStars: GOALS.filter((g) => best >= g).length,
          minimap: minimapRef.current,
          onState: (s) => !disposed && setState(s),
          onGauge: (g) => gaugeRef.current?.(g),
          onError: (e) => !disposed && setError(e),
          onSave: (p) => {
            try {
              localStorage.setItem(SAVE_KEY, JSON.stringify(p));
            } catch {
              // Stockage plein ou interdit : la partie continue sans sauvegarde.
            }
          },
        });
        handleRef.current?.setFishingAssist(localStorage.getItem(ASSIST_KEY) === "1");
      })
      .catch((err: unknown) => {
        console.error(err);
        if (!disposed) setError("crash");
      });
    return () => {
      disposed = true;
      handleRef.current?.dispose();
      handleRef.current = null;
    };
  }, []);

  useEffect(() => handleRef.current?.setMuted(muted), [muted]);
  useEffect(() => handleRef.current?.setDebug(debug), [debug]);
  const toggleAssist = (on: boolean) => {
    setAssist(on);
    handleRef.current?.setFishingAssist(on);
    try {
      localStorage.setItem(ASSIST_KEY, on ? "1" : "0");
    } catch {
      // Préférence non retenue si le stockage est indisponible.
    }
  };

  const phase = state?.phase ?? "loading";
  const dialogue = state?.dialogue ?? null;

  // Une conversation s'ouvre en fenêtre modale ; elle repart de la première réplique.
  const dialogueId = dialogue?.id;
  useEffect(() => {
    const d = dialogueRef.current;
    if (!d) return;
    if (dialogueId && !d.open) {
      setLine(0);
      d.showModal();
      d.querySelector<HTMLElement>("button")?.focus();
    } else if (!dialogueId && d.open) d.close();
  }, [dialogueId]);

  const openPanel = useCallback((id: PanelId) => {
    if (dialogueRef.current?.open) return;
    for (const [k, d] of Object.entries(panels.current)) if (k !== id) d?.close();
    const d = panels.current[id];
    if (!d || d.open) return;
    handleRef.current?.setPaused(true);
    d.showModal();
    d.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, []);
  const closePanels = () => {
    for (const d of Object.values(panels.current)) d?.close();
  };
  const closedPanel = () => {
    if (Object.values(panels.current).some((d) => d?.open)) return;
    setConfirmReset(false);
    handleRef.current?.setPaused(false);
    hostRef.current?.focus();
  };

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && phase === "playing") openPanel("menu");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [openPanel, phase]);

  const start = () => {
    handleRef.current?.start();
    hostRef.current?.focus();
  };
  const newGame = () => {
    localStorage.removeItem(SAVE_KEY);
    handleRef.current?.reset();
    setSaved(null);
    setConfirmReset(false);
    closePanels();
    start();
  };
  const toggleMap = () => handleRef.current?.setMapView(!state?.mapView);

  const pushTouch = () => handleRef.current?.setTouch(vecRef.current, runRef.current);
  const moveStick = (e: ReactPointerEvent) => {
    const s = stickRef.current;
    if (!s || s.id !== e.pointerId) return;
    let dx = e.clientX - s.x;
    let dy = e.clientY - s.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) {
      dx = (dx / len) * STICK_RADIUS;
      dy = (dy / len) * STICK_RADIUS;
    }
    setKnob({ x: dx, y: dy });
    vecRef.current = { x: dx / STICK_RADIUS, y: -dy / STICK_RADIUS };
    pushTouch();
  };
  const releaseStick = (e: ReactPointerEvent) => {
    if (stickRef.current?.id !== e.pointerId) return;
    stickRef.current = null;
    setKnob({ x: 0, y: 0 });
    vecRef.current = { x: 0, y: 0 };
    pushTouch();
  };
  const onRun = (e: ReactPointerEvent) => {
    e.preventDefault();
    runRef.current = e.type === "pointerdown";
    pushTouch();
  };

  const playing = phase === "playing";
  const lastNotice = state?.notices.at(-1);
  const questsDone = saved ? Object.values(saved.quests).filter((q) => q.status === "done").length : 0;
  const energy = state?.energy ?? ENERGY_MAX;

  return (
    <main id="contenu" className="fixed inset-0 bg-[#2b1a2a] text-ivory select-none">
      <h1 className="sr-only">Sakura World</h1>
      <div
        ref={hostRef}
        tabIndex={0}
        role="application"
        aria-roledescription="monde ouvert en 3D"
        aria-label="Sakura Village"
        aria-describedby={helpId}
        className="absolute inset-0 touch-none focus-visible:outline-none"
        onKeyDown={(e) => {
          if (!playing) return;
          const k = e.key.toLowerCase();
          if (e.key === "F3") {
            e.preventDefault();
            setDebug((d) => !d);
          } else if (k === "escape") {
            e.preventDefault();
            if (state?.mapView) toggleMap();
            else openPanel("menu");
          } else if (k === "m") toggleMap();
          else if (k === "i") openPanel("inventory");
          else if (k === "j") openPanel("quests");
        }}
      />
      <p id={helpId} className="sr-only">
        Flèches ou ZQSD pour marcher, Maj pour courir, Espace pour sauter, E pour interagir, I pour le sac, J pour les missions, M pour la carte, Échap pour le menu.
      </p>

      <canvas
        ref={minimapRef}
        width={220}
        height={246}
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-2xl border-2 border-void/60 bg-void/40 shadow-lg ${playing && !state?.mapView ? "" : "hidden"} ${
          touchDevice ? "top-28 right-2 w-24" : "right-5 bottom-5 w-44"
        }`}
      />

      {playing && state && (
        <>
          <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-5">
            <section aria-label="Votre personnage" className="flex items-center gap-3 rounded-2xl bg-void/70 px-3 py-2 backdrop-blur">
              <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full bg-[#f5afcb] text-lg font-bold text-[#2b1a2a]">
                {CHARACTER_NAMES[state.character]?.charAt(0)}
              </span>
              <div className="text-sm">
                <p className="font-semibold">
                  {CHARACTER_NAMES[state.character]} · {yen(state.yen)}
                </p>
                <p className="text-silver">
                  Jour {state.day} · {state.clock}
                  {state.night ? " · nuit" : ""}
                </p>
                <p className="text-xs text-silver">
                  <span aria-hidden="true">{SEASON_INFO[state.season].icon} </span>
                  {SEASON_INFO[state.season].name} · <span aria-hidden="true">{WEATHER_INFO[state.weather].icon} </span>
                  {WEATHER_INFO[state.weather].name}
                </p>
                <div
                  role="meter"
                  aria-label="Énergie"
                  aria-valuemin={0}
                  aria-valuemax={ENERGY_MAX}
                  aria-valuenow={energy}
                  aria-valuetext={`${energy} sur ${ENERGY_MAX}${state.boostSeconds ? `, turbo ${state.boostSeconds} s` : ""}`}
                  className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-ivory/20"
                >
                  <div className={`h-full ${energy < 25 ? "bg-[#ff8a7a]" : "bg-[#a9cfa2]"}`} style={{ width: `${energy}%` }} />
                </div>
              </div>
            </section>
            <nav aria-label="Menus du jeu" className="pointer-events-auto flex max-w-[11rem] flex-wrap justify-end gap-1 sm:max-w-none sm:gap-1.5">
              <button type="button" className="rounded-full bg-void/70 px-2.5 py-1.5 text-xs whitespace-nowrap backdrop-blur hover:bg-void sm:px-3 sm:py-2 sm:text-sm" onClick={() => setMuted((m) => !m)}>
                <span className="sm:hidden">{muted ? "Muet" : "Son"}</span>
                <span className="hidden sm:inline">{muted ? "Son coupé" : "Son actif"}</span>
              </button>
              <button type="button" className="rounded-full bg-void/70 px-2.5 py-1.5 text-xs whitespace-nowrap backdrop-blur hover:bg-void sm:px-3 sm:py-2 sm:text-sm" aria-pressed={state.mapView} aria-keyshortcuts="M" onClick={() => toggleMap()}>
                Carte
              </button>
              <button type="button" className="rounded-full bg-void/70 px-2.5 py-1.5 text-xs whitespace-nowrap backdrop-blur hover:bg-void sm:px-3 sm:py-2 sm:text-sm" aria-keyshortcuts="I" onClick={() => openPanel("inventory")}>
                Sac
              </button>
              <button type="button" className="rounded-full bg-void/70 px-2.5 py-1.5 text-xs whitespace-nowrap backdrop-blur hover:bg-void sm:px-3 sm:py-2 sm:text-sm" aria-keyshortcuts="J" onClick={() => openPanel("quests")}>
                Missions
              </button>
              <button type="button" className="rounded-full bg-void/70 px-2.5 py-1.5 text-xs whitespace-nowrap backdrop-blur hover:bg-void sm:px-3 sm:py-2 sm:text-sm" aria-keyshortcuts="Escape" onClick={() => openPanel("menu")}>
                Menu
              </button>
            </nav>
          </header>

          {debug && state.stats && <DebugPanel stats={state.stats} />}

          <ul aria-hidden="true" className={`pointer-events-none absolute inset-x-0 flex flex-col items-center gap-1.5 px-3 ${touchDevice ? "top-24 pr-28" : "top-24 sm:top-6"}`}>
            {state.notices.slice(-3).map((n) => (
              <li
                key={n.id}
                className={`animate-[fade_6s_forwards] rounded-full px-4 py-1.5 text-sm shadow backdrop-blur motion-reduce:animate-none ${
                  n.kind === "done" ? "bg-[#ffd166] text-[#2b1a2a]" : n.kind === "missing" ? "bg-[#ff8a7a] text-[#2b1a2a]" : "bg-void/75"
                }`}
              >
                {n.text}
              </li>
            ))}
          </ul>

          {!state.mapView && (
            <div className={`pointer-events-none absolute left-3 flex max-w-[min(24rem,calc(100%-8rem))] flex-col gap-2 sm:left-5 ${touchDevice ? "bottom-44" : "bottom-5"}`}>
              {state.objective ? (
                <section aria-label="Objectif" className="rounded-2xl bg-void/75 px-4 py-3 backdrop-blur">
                  <p className="text-xs font-semibold tracking-wide text-[#f5afcb] uppercase">{state.objective.title}</p>
                  <p className="text-sm">{state.objective.text}</p>
                  {state.objective.distance !== null && state.objective.distance > 4 && (
                    <p className="text-xs text-silver">
                      ➜ {state.objective.distance} m {state.objective.direction}
                    </p>
                  )}
                </section>
              ) : (
                <section aria-label="Objectif" className="rounded-2xl bg-void/75 px-4 py-3 text-sm backdrop-blur">
                  Toutes les missions sont terminées : profitez du village !
                </section>
              )}
            </div>
          )}

          {state.prompt && !state.mapView && (
            <button
              type="button"
              onClick={() => handleRef.current?.interact()}
              aria-keyshortcuts="E"
              className={`absolute left-1/2 -translate-x-1/2 rounded-full bg-ivory px-5 py-2.5 font-semibold text-[#2b1a2a] shadow-lg ${touchDevice ? "bottom-44" : "bottom-24"}`}
            >
              <kbd aria-hidden="true" className="mr-2 rounded bg-[#2b1a2a] px-1.5 text-ivory">
                E
              </kbd>
              {state.prompt}
            </button>
          )}

          {state.fishing && !state.mapView && (
            <div className="absolute top-1/2 right-3 flex -translate-y-1/2 flex-col items-end gap-2 sm:right-5">
              {state.fishing === "reel" ? (
                <FishingGauge bind={bindGauge} />
              ) : (
                <p className="max-w-52 rounded-2xl bg-void/80 px-4 py-3 text-sm backdrop-blur">
                  {state.fishing === "bite" ? (
                    <strong>Ça mord ! Appuyez sur E.</strong>
                  ) : (
                    "Ligne lancée… attendez que le flotteur plonge, puis appuyez sur E. Trop tôt, le poisson s'enfuit."
                  )}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  aria-keyshortcuts="E"
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    handleRef.current?.reel(true);
                  }}
                  onPointerUp={() => handleRef.current?.reel(false)}
                  onPointerCancel={() => handleRef.current?.reel(false)}
                  onKeyDown={(e) => {
                    if ((e.key === " " || e.key === "Enter") && !e.repeat) handleRef.current?.reel(true);
                  }}
                  onKeyUp={(e) => {
                    if (e.key === " " || e.key === "Enter") handleRef.current?.reel(false);
                  }}
                  className="touch-none rounded-full bg-ivory px-4 py-2.5 text-sm font-semibold text-[#2b1a2a] shadow-lg"
                >
                  {state.fishing === "reel" ? "Mouliner (maintenir)" : "Ferrer"}
                </button>
                <button type="button" onClick={() => {
                    handleRef.current?.stopFishing();
                    hostRef.current?.focus();
                  }} className="rounded-full bg-void/70 px-4 py-2.5 text-sm font-semibold backdrop-blur">
                  Ranger la canne
                </button>
              </div>
            </div>
          )}

          {state.mapView && (
            <section aria-label="Légende de la carte" className="absolute inset-x-3 bottom-4 mx-auto max-w-xl rounded-2xl bg-void/80 p-4 text-sm backdrop-blur">
              <p className="font-semibold">Carte de Sakura Village</p>
              <p className="text-silver">
                Gare et place de départ au sud, shōtengai au centre, sanctuaire au nord, vieille ville et jardin à l&apos;ouest, néons à l&apos;est. Les habitants portent
                l&apos;initiale de leur prénom. M ou Échap pour revenir.
              </p>
            </section>
          )}

          {touchDevice && !state.mapView && (
            <div className="absolute inset-x-0 bottom-0 flex items-end justify-between p-4 pb-6">
              <div
                role="presentation"
                className="relative size-32 touch-none rounded-full bg-void/40 backdrop-blur"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const r = e.currentTarget.getBoundingClientRect();
                  stickRef.current = { id: e.pointerId, x: r.left + r.width / 2, y: r.top + r.height / 2 };
                  moveStick(e);
                }}
                onPointerMove={moveStick}
                onPointerUp={releaseStick}
                onPointerCancel={releaseStick}
              >
                <span
                  aria-hidden="true"
                  className="absolute top-1/2 left-1/2 size-14 rounded-full bg-ivory/80"
                  style={{ transform: `translate(calc(-50% + ${knob.x}px), calc(-50% + ${knob.y}px))` }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    handleRef.current?.jump();
                  }}
                  className="size-16 touch-none rounded-full bg-void/60 text-sm font-semibold backdrop-blur active:bg-ivory/30"
                >
                  Sauter
                </button>
                <button
                  type="button"
                  aria-label="Courir (maintenir)"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onRun(e);
                  }}
                  onPointerUp={onRun}
                  onPointerCancel={onRun}
                  onPointerLeave={onRun}
                  className="size-16 touch-none rounded-full bg-void/60 text-sm font-semibold backdrop-blur active:bg-ivory/30"
                >
                  Courir
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {playing ? (lastNotice?.text ?? "") : ""}
      </p>

      {!error && (phase === "loading" || phase === "ready") && (
        <div className="absolute inset-0 overflow-y-auto bg-[#2b1a2a]/80 backdrop-blur-sm">
          <div className="mx-auto flex min-h-full max-w-2xl flex-col justify-center gap-5 px-5 py-8">
            <div>
              <p className="eyebrow">Un village japonais à explorer</p>
              <h2 className="font-display mt-2 text-5xl sm:text-6xl">Sakura World</h2>
              <p className="mt-3 text-silver">
                Promenez-vous de la gare au sanctuaire, rencontrez Momo, Hana, Kaito, Yuki et Ren, retrouvez un chat fugueur, suivez un renard jusqu&apos;à sa cachette.
                Ramassez pétales, fleurs et pièces, faites vos courses, et revenez demain : votre partie est sauvegardée dans ce navigateur.
              </p>
            </div>
            {saved && (
              <section aria-label="Votre partie" className="rounded-2xl border border-ivory/15 bg-ivory/5 p-4 text-sm">
                Partie en cours : jour {saved.day}, {yen(saved.yen)}, {questsDone} mission{questsDone > 1 ? "s" : ""} terminée{questsDone > 1 ? "s" : ""} sur{" "}
                {Object.keys(QUESTS).length}.
              </section>
            )}
            {phase === "loading" ? (
              <div>
                <div
                  role="progressbar"
                  aria-label="Chargement du village"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round((state?.loaded ?? 0) * 100)}
                  className="h-2 overflow-hidden rounded-full bg-ivory/20"
                >
                  <div className="h-full bg-[#f5afcb] transition-[width]" style={{ width: `${(state?.loaded ?? 0) * 100}%` }} />
                </div>
                <p className="mt-2 text-sm text-silver">Construction du village… {Math.round((state?.loaded ?? 0) * 100)} %</p>
              </div>
            ) : (
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn-primary" onClick={start} autoFocus>
                  {saved ? "Continuer" : "Commencer l'aventure"}
                </button>
                {saved &&
                  (confirmReset ? (
                    <button type="button" className="btn-ghost" onClick={newGame}>
                      Confirmer : tout effacer
                    </button>
                  ) : (
                    <button type="button" className="btn-ghost" onClick={() => setConfirmReset(true)}>
                      Nouvelle partie
                    </button>
                  ))}
              </div>
            )}
            <p className="text-sm text-silver">
              Envie d&apos;un défi chronométré ?{" "}
              <Link href="/games/kawaii-town/play?mode=matsuri" className="underline">
                Jouer au défi Matsuri
              </Link>
              , 4 minutes pour servir les stands du festival.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="absolute inset-0 flex items-center justify-center bg-[#2b1a2a] p-6 text-center">
          <div className="max-w-md">
            <p className="font-display text-3xl">Le village ne peut pas s&apos;afficher</p>
            <p className="mt-3 text-silver">
              {error === "webgl"
                ? "Votre navigateur ou votre appareil ne prend pas en charge WebGL 2, nécessaire à ce jeu en 3D."
                : "Le chargement du village a échoué. Vérifiez votre connexion puis rechargez la page."}
            </p>
            <Link href="/games/kawaii-town" className="btn-primary mt-6 inline-flex">
              Retour
            </Link>
          </div>
        </div>
      )}

      <dialog
        ref={dialogueRef}
        aria-labelledby="sakura-dialogue-name"
        aria-describedby="sakura-dialogue-line"
        onClose={() => handleRef.current?.closeDialogue()}
        className="mx-auto mt-auto mb-6 w-[min(40rem,calc(100%-1.5rem))] rounded-3xl border border-[#f5afcb]/40 bg-[#2b1a2a]/95 p-5 text-ivory shadow-2xl backdrop:bg-transparent"
      >
        {dialogue && (
          <>
            <h2 id="sakura-dialogue-name" className="font-semibold">
              {dialogue.name} <span className="text-sm font-normal text-silver">· {dialogue.role}</span>
            </h2>
            <p id="sakura-dialogue-line" aria-live="polite" className="mt-2 text-lg">
              {dialogue.lines[line]}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              {line < dialogue.lines.length - 1 ? (
                <button type="button" className="btn-primary" autoFocus onClick={() => setLine((l) => l + 1)}>
                  Suivant
                </button>
              ) : (
                <>
                  {dialogue.shop && (
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        dialogueRef.current?.close();
                        openPanel("shop");
                      }}
                    >
                      Voir la boutique
                    </button>
                  )}
                  <button type="button" className="btn-primary" autoFocus onClick={() => dialogueRef.current?.close()}>
                    Au revoir
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </dialog>

      {state && (
        <>
          <Panel register={(el) => void (panels.current.inventory = el)} id="sakura-inventory" title="Sac" onClose={closedPanel}>
            <InventoryContent state={state} onUse={(id) => handleRef.current?.use(id)} onDrop={(id) => handleRef.current?.drop(id)} />
          </Panel>
          <Panel register={(el) => void (panels.current.quests = el)} id="sakura-quests" title="Missions" onClose={closedPanel}>
            <QuestContent state={state} />
          </Panel>
          <Panel register={(el) => void (panels.current.shop = el)} id="sakura-shop" title="Boutique de Momo" onClose={closedPanel} wide>
            <ShopContent
              state={state}
              onBuy={(id) => handleRef.current?.buy(id)}
              onSell={(id) => handleRef.current?.sell(id)}
              onBuyCharacter={(i) => handleRef.current?.buyCharacter(i)}
            />
          </Panel>
          <Panel register={(el) => void (panels.current.menu = el)} id="sakura-menu" title="Menu" onClose={closedPanel}>
            <MenuContent
              state={state}
              debug={debug}
              onDebug={setDebug}
              onCharacter={(i) => handleRef.current?.setCharacter(i)}
              onQuality={(q) => handleRef.current?.setQuality(q)}
              assist={assist}
              onAssist={toggleAssist}
            >
              <button type="button" className="btn-primary" data-autofocus onClick={closePanels}>
                Reprendre
              </button>
              <button type="button" className="btn-ghost" onClick={() => handleRef.current?.save()}>
                Sauvegarder
              </button>
              {confirmReset ? (
                <button type="button" className="btn-ghost" onClick={newGame}>
                  Confirmer : tout effacer
                </button>
              ) : (
                <button type="button" className="btn-ghost" onClick={() => setConfirmReset(true)}>
                  Nouvelle partie
                </button>
              )}
              <Link href="/games/kawaii-town" className="btn-ghost">
                Quitter
              </Link>
            </MenuContent>
          </Panel>
        </>
      )}
    </main>
  );
}
