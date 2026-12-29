import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import type { NexusGameSDK } from "@nexus/game-sdk";
import type { RunStatus, RunTicket } from "@nexus/shared-types";
import { createAudio } from "./audio";
import { COURSES, getCourse, holeBounds, type HoleDef } from "./course";
import { createInput, createRemoteInput, type RemoteControl } from "./input";
import { PHYSICS_STEP, SIM_HZ, loadRapier, spinnerAngle } from "./physics";
import { BALL_RADIUS, PENALTY_STROKES, PLAYER_COLORS, scoreLabel, shotSpeed, totals, type HoleScore } from "./rules";
import type { LogEntry } from "@nexus/shared-types";
import { createLockstep, type Lockstep, type OutgoingShot } from "./lockstep";
import { createMatch, type MatchEvent, type MiniGolfMatch } from "./match";
import type { MiniGolfSimulation, SimPhase } from "./simulation";
import { buildCourseVisual } from "./scene/course-mesh";
import { createGltfLoader, loadDecor } from "./scene/decor";
import { createEnvironment } from "./scene/environment";
import { createCityDecor } from "./scene/city";
import { createForestDecor } from "./scene/forest";
import { THEMES } from "./scene/themes";
import { createGreenMaterial, loadPbr } from "./scene/materials";

export type GamePhase = "loading" | SimPhase;

export interface GameEvent {
  id: number;
  kind: "sunk" | "out" | "cap" | "stopped" | "turn";
  /** Titre court affiché à l'écran. */
  title: string;
  /** Phrase complète annoncée aux lecteurs d'écran. */
  message: string;
}

export interface PlayerState {
  name: string;
  color: string;
  scorecard: HoleScore[];
}

export interface MiniGolfState {
  phase: GamePhase;
  /** Index du joueur dont c'est le tour ; toujours 0 en solo. */
  currentPlayer: number;
  /** Siège de ce navigateur en ligne ; null quand tous les joueurs sont sur cet appareil. */
  localSeat: number | null;
  /** En ligne : le joueur actif est distant et n'a pas encore joué. */
  waiting: boolean;
  players: PlayerState[];
  courseName: string;
  holeIndex: number;
  holeCount: number;
  holeName: string;
  par: number;
  strokes: number;
  power: number;
  overview: boolean;
  scorecard: HoleScore[];
  event: GameEvent | null;
}

export interface MiniGolfResult {
  status: RunStatus;
  strokes: number;
  toPar: number;
  personalBest: boolean;
  bestScore: number | null;
  xpGained: number;
  level: number;
}

export interface PlayerStanding {
  name: string;
  color: string;
  strokes: number;
  toPar: number;
  rank: number;
}

export interface PerfSample {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  pixelRatio: number;
}

export type MiniGolfError = "webgl" | "assets";

export interface OnlineOptions {
  seat: number;
  /** Journal de la salle : reçoit d'abord les entrées déjà connues, puis chaque nouvelle. */
  onEntry(fn: (entry: LogEntry) => void): () => void;
  send(shot: OutgoingShot): void;
  /** Salon : cet écran joue pour le téléphone du joueur actif, `seat` est ignoré. */
  remote?: RemoteControl;
}

export interface MountOptions {
  sdk: NexusGameSDK;
  /** URL de base des assets, ex. "/assets/mini-golf-world". */
  assetBase: string;
  reducedMotion: boolean;
  /** Identifiant du parcours ; parcours par défaut si absent ou inconnu. */
  courseId?: string | null;
  /** Noms des joueurs d'une partie locale à tour de rôle (2 à 4) ; absent ou un seul nom : partie solo classée. */
  players?: readonly string[];
  /** Partie en ligne : les coups des autres joueurs arrivent par le journal de la salle. */
  online?: OnlineOptions;
  onState(state: MiniGolfState): void;
  onProgress(fraction: number): void;
  onError(error: MiniGolfError): void;
  onResult(result: MiniGolfResult): void;
  /** Fin d'une partie à plusieurs : jamais envoyée au classement. */
  onMatchResult?(standings: PlayerStanding[]): void;
}

export { PLAYER_COLORS };

export interface MiniGolfHandle {
  restart(): void;
  setPaused(paused: boolean): void;
  setMuted(muted: boolean): void;
  toggleOverview(): void;
  perf(): PerfSample;
  dispose(): void;
}

function hasWebGL2(): boolean {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

export async function mountMiniGolf(container: HTMLElement, opts: MountOptions): Promise<MiniGolfHandle | null> {
  if (!hasWebGL2()) {
    opts.onError("webgl");
    return null;
  }
  const COURSE = getCourse(opts.courseId) ?? COURSES[0]!;
  const theme = THEMES[COURSE.theme ?? "tropical"];

  const lowPower = matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: !lowPower, powerPreference: "high-performance" });
  let pixelRatio = Math.min(devicePixelRatio, lowPower ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = theme.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.touchAction = "none";
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 260);
  const disposables: { dispose(): void }[] = [];

  const manager = new THREE.LoadingManager();
  manager.onProgress = (_url, loaded, total) => opts.onProgress(total ? loaded / total : 0);
  let assetError = false;
  manager.onError = () => {
    assetError = true;
  };
  const loaded = new Promise<void>((resolve) => {
    manager.onLoad = () => resolve();
  });

  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const textures = new THREE.TextureLoader(manager);
  const base = opts.assetBase;
  const ground = loadPbr(textures, `${base}/textures`, theme.ground.texture, anisotropy);
  const wood = loadPbr(textures, `${base}/textures`, "oak_wood_planks", anisotropy);
  const grassNormal = textures.load(`${base}/textures/leafy_grass_nor.webp`);
  grassNormal.wrapS = grassNormal.wrapT = THREE.RepeatWrapping;
  for (const set of [ground, wood]) disposables.push(set.map, set.normalMap, set.roughnessMap);
  disposables.push(grassNormal);

  const env = createEnvironment(scene, renderer, manager, base, theme, ground, lowPower ? 1024 : 2048);
  const green = createGreenMaterial(grassNormal, theme.green);
  disposables.push(green, env.water.geometry, env.water.material, env);
  const course = buildCourseVisual(COURSE, green, wood, theme);

  // Bloom pour les néons, hors mobile : les tubes passent au-dessus de 1 pour dépasser le seuil.
  let composer: EffectComposer | null = null;
  if (theme.neon && !lowPower) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.5, 1.0));
    composer.addPass(new OutputPass());
    renderer.info.autoReset = false;
  }
  const glow = (root: THREE.Object3D) =>
    root.traverse((o) => {
      if (!composer || (o.name !== "neon" && o.name !== "lamp-head") || o.userData.glow) return;
      o.userData.glow = true;
      ((o as THREE.Mesh).material as THREE.MeshBasicMaterial).color.multiplyScalar(1.6);
    });
  scene.add(course.group);
  loadDecor(createGltfLoader(manager), base, COURSE, theme, scene, (d) => disposables.push(d), lowPower);
  const extras =
    theme.procedural === "forest"
      ? createForestDecor(scene, COURSE, { pixelRatio, reducedMotion: opts.reducedMotion })
      : theme.procedural === "city"
        ? createCityDecor(scene, COURSE, { reducedMotion: opts.reducedMotion })
        : null;
  if (extras) disposables.push(extras);
  glow(scene);

  const ballGeo = new THREE.SphereGeometry(BALL_RADIUS, 32, 16);
  const ballMat = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.35, clearcoat: 0.6 });
  const ballMesh = new THREE.Mesh(ballGeo, ballMat);
  ballMesh.castShadow = true;
  scene.add(ballMesh);

  const arrowShape = new THREE.Shape()
    .moveTo(-0.028, 0.1)
    .lineTo(0.028, 0.1)
    .lineTo(0.028, 0.82)
    .lineTo(0.09, 0.82)
    .lineTo(0, 1)
    .lineTo(-0.09, 0.82)
    .lineTo(-0.028, 0.82)
    .closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrowShape).rotateX(Math.PI / 2);
  const arrowMat = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  const arrow = new THREE.Mesh(arrowGeo, arrowMat);
  arrow.renderOrder = 2;
  scene.add(arrow);
  disposables.push(ballGeo, ballMat, arrowGeo, arrowMat);

  // Traînée de la balle : derniers points de passage, qui s'estompent ; seulement quand elle file.
  const TRAIL = 24;
  const trailPos = new Float32Array(TRAIL * 3);
  const trailCol = new Float32Array(TRAIL * 4);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
  trailGeo.setAttribute("color", new THREE.BufferAttribute(trailCol, 4));
  const trailMat = new THREE.PointsMaterial({ size: BALL_RADIUS * 1.6, vertexColors: true, transparent: true, depthWrite: false });
  const trail = new THREE.Points(trailGeo, trailMat);
  trail.frustumCulled = false;
  scene.add(trail);
  disposables.push(trailGeo, trailMat);
  let trailCount = 0;
  const lastTrail = new THREE.Vector3(Infinity, 0, 0);
  const updateTrail = () => {
    const rolling = sim.phase === "rolling" && ballMesh.visible;
    if (!rolling) trailCount = Math.max(0, trailCount - 1);
    else if (ballMesh.position.distanceToSquared(lastTrail) > 0.0016) {
      trailPos.copyWithin(3, 0, (TRAIL - 1) * 3);
      ballMesh.position.toArray(trailPos, 0);
      lastTrail.copy(ballMesh.position);
      trailCount = Math.min(TRAIL, trailCount + 1);
    } else trailCount = Math.max(0, trailCount - 0.25);
    for (let i = 0; i < TRAIL; i++) {
      const a = i < trailCount ? (1 - i / TRAIL) * 0.45 : 0;
      trailCol.set([1, 1, 1, a], i * 4);
    }
    trailGeo.attributes.position!.needsUpdate = true;
    trailGeo.attributes.color!.needsUpdate = true;
  };

  const confettiCount = 90;
  const confettiGeo = new THREE.BufferGeometry();
  const confettiPos = new Float32Array(confettiCount * 3);
  const confettiVel = new Float32Array(confettiCount * 3);
  const confettiCol = new Float32Array(confettiCount * 3);
  const palette = ["#69D9E8", "#9A75FF", "#ff5a4e", "#ffd166", "#ffffff"].map((c) => new THREE.Color(c));
  for (let i = 0; i < confettiCount; i++) palette[i % palette.length]!.toArray(confettiCol, i * 3);
  confettiGeo.setAttribute("position", new THREE.BufferAttribute(confettiPos, 3));
  confettiGeo.setAttribute("color", new THREE.BufferAttribute(confettiCol, 3));
  const confettiMat = new THREE.PointsMaterial({ size: 0.06, vertexColors: true });
  const confetti = new THREE.Points(confettiGeo, confettiMat);
  confetti.visible = false;
  confetti.frustumCulled = false;
  scene.add(confetti);
  disposables.push(confettiGeo, confettiMat);

  const R = await loadRapier();
  const remote = opts.online?.remote ?? null;
  let activeSeat = 0;
  const input = remote ? createRemoteInput(remote, () => activeSeat) : createInput(container);
  const audio = createAudio();
  // Un salon peut ne compter qu'un téléphone : son nom reste affiché.
  const names = opts.players && (opts.players.length > 1 || remote) ? opts.players.slice(0, 4) : ["Vous"];
  const multiplayer = names.length > 1 || !!remote;
  const online = opts.online ?? null;
  // En ligne, tous les clients doivent compter les mêmes ticks : l'intro de chaque trou n'est pas raccourcie.
  const newMatch = () => createMatch(R, COURSE, names.length, { reducedMotion: online ? false : opts.reducedMotion });
  let match: MiniGolfMatch = newMatch();
  let sim: MiniGolfSimulation = match.sim;
  const lockstep: Lockstep | null = online ? createLockstep(match, remote ? "all" : online.seat) : null;
  let received = 0;
  const unsubscribe = online
    ? online.onEntry((e) => {
        received++;
        lockstep!.push(e);
      })
    : () => {};
  const backlog = received;
  const myTurn = () => !online || !!remote || match.active === online.seat;
  let silent = false;
  let ticket: Promise<RunTicket> = Promise.resolve({ id: null });

  // --- État de présentation ---
  let ready = false;
  let aim = 0;
  let overview = false;
  let paused = false;
  let eventId = 0;
  let event: GameEvent | null = null;
  let startedAt = 0;
  let elapsed = 0;
  const sinkTarget = new THREE.Vector3();

  const hole = (): HoleDef => sim.hole();
  const toVec = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
  const aimDir = () => new THREE.Vector3(Math.sin(aim), 0, Math.cos(aim));

  let lastEmitted = "";
  const emit = () => {
    const h = ready ? hole() : COURSE.holes[0]!;
    const emptyCard = () => COURSE.holes.map((x) => ({ par: x.par, strokes: null }));
    const state: MiniGolfState = {
      phase: ready ? sim.phase : "loading",
      currentPlayer: ready ? match.active : 0,
      localSeat: online && !remote ? online.seat : null,
      waiting: lockstep?.waiting ?? false,
      players: names.map((name, i) => ({
        name,
        color: PLAYER_COLORS[i]!,
        scorecard: ready ? [...match.sims[i]!.scorecard] : emptyCard(),
      })),
      courseName: COURSE.name,
      holeIndex: ready ? sim.holeIndex : 0,
      holeCount: COURSE.holes.length,
      holeName: h.name,
      par: h.par,
      strokes: ready ? sim.strokes : 0,
      power: Math.round(input.power * 100) / 100,
      overview,
      scorecard: ready ? [...sim.scorecard] : emptyCard(),
      event,
    };
    const key = JSON.stringify(state);
    if (key !== lastEmitted) {
      lastEmitted = key;
      opts.onState(state);
    }
  };
  const announce = (kind: GameEvent["kind"], title: string, message: string) => {
    event = { id: ++eventId, kind, title, message };
  };

  const startRound = () => {
    if (!multiplayer) ticket = opts.sdk.runs.start("mini-golf-world", COURSE.id);
    startedAt = performance.now();
    opts.sdk.analytics.track({ type: "game_started", game: "mini-golf-world", track: COURSE.id });
  };

  const finishCourse = async () => {
    if (multiplayer) {
      opts.sdk.analytics.track({ type: "game_finished", game: "mini-golf-world", track: COURSE.id, durationMs: performance.now() - startedAt });
      opts.onMatchResult?.(
        match.standings().map((s) => ({ name: names[s.player]!, color: PLAYER_COLORS[s.player]!, strokes: s.strokes, toPar: s.toPar, rank: s.rank })),
      );
      return;
    }
    const t = totals(sim.scorecard);
    const proof = sim.proof();
    const submission = { game: "mini-golf-world" as const, track: COURSE.id, score: t.strokes, order: "asc" as const, details: { toPar: t.toPar } };
    opts.sdk.analytics.track({ type: "game_finished", game: "mini-golf-world", track: COURSE.id, durationMs: performance.now() - startedAt });
    const outcome = await opts.sdk.runs.finish(await ticket, submission, proof);
    opts.onResult({
      status: outcome.status,
      strokes: t.strokes,
      toPar: t.toPar,
      personalBest: outcome.personalBest,
      bestScore: outcome.bestScore,
      xpGained: outcome.xpGained,
      level: outcome.profile.level,
    });
  };

  const handleEvent = (e: MatchEvent) => {
    const h = hole();
    switch (e.type) {
      case "turn":
        ballMat.color.set(PLAYER_COLORS[e.player]!);
        break;
      case "hole": {
        const tee = sim.tee();
        const cup = sim.cup();
        aim = h.teeHeading ?? Math.atan2(cup.x - tee.x, cup.z - tee.z);
        ballMesh.visible = true;
        ballMesh.scale.setScalar(1);
        confetti.visible = false;
        input.reset();
        snapCamera = opts.reducedMotion;
        if (multiplayer) {
          const name = names[match.active]!;
          announce("turn", `À ${name}`, `Au tour de ${name}. Trou ${e.hole + 1}, ${h.name}. Par ${h.par}.`);
        } else announce("stopped", h.name, `Trou ${e.hole + 1}, ${h.name}. Par ${h.par}.`);
        break;
      }
      case "shot":
        if (!silent) audio.hit(myTurn() ? input.power : 0.6);
        overview = false;
        input.reset();
        event = null;
        break;
      case "bounce":
        if (!silent) audio.bounce(Math.min(1, e.speed / 6));
        break;
      case "sunk": {
        sinkTarget.copy(toVec(sim.cup()));
        if (!silent) {
          audio.cup();
          spawnConfetti(sinkTarget);
        }
        const label = scoreLabel(e.strokes, h.par);
        announce("sunk", label, `${label} en ${e.strokes} coup${e.strokes > 1 ? "s" : ""}.`);
        break;
      }
      case "out":
        if (!silent) audio.splash();
        input.reset();
        announce("out", "Hors piste", `Hors piste : +${PENALTY_STROKES} coup de pénalité. La balle revient à sa dernière position.`);
        break;
      case "stopped":
        input.reset();
        announce("stopped", "", `Balle arrêtée à ${e.distance.toFixed(1).replace(".", ",")} m du trou.`);
        break;
      case "cap":
        ballMesh.visible = false;
        announce("cap", "Trou suivant", `Limite de ${e.strokes} coups atteinte, trou suivant.`);
        break;
      case "matchFinished":
        confetti.visible = false;
        void finishCourse();
        break;
    }
  };
  const drainEvents = () => {
    for (const e of match.takeEvents()) {
      sim = match.sim;
      handleEvent(e);
    }
  };

  // --- Caméra ---
  const camPos = new THREE.Vector3(0, 12, -10);
  const camLook = new THREE.Vector3();
  let snapCamera = true;
  const overviewView = (h: HoleDef) => {
    const b = holeBounds(h);
    const cx = (b.min[0] + b.max[0]) / 2;
    const cz = (b.min[1] + b.max[1]) / 2;
    const extent = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]);
    return {
      pos: new THREE.Vector3(cx, extent * 0.95 + 2.5, cz - extent * 0.55),
      look: new THREE.Vector3(cx, 0, cz),
    };
  };

  const updateCamera = (dt: number) => {
    const ball = ballMesh.position;
    const phase = sim.phase;
    let pos: THREE.Vector3;
    let look: THREE.Vector3;
    if (overview || phase === "intro" || phase === "finished") {
      ({ pos, look } = overviewView(hole()));
    } else {
      const dir = aimDir();
      const back = phase === "aiming" ? 2.4 : 3.1;
      pos = ball.clone().addScaledVector(dir, -back).add(new THREE.Vector3(0, phase === "aiming" ? 1.15 : 1.7, 0));
      look = ball.clone().addScaledVector(dir, phase === "aiming" ? 1.3 : 0.4);
    }
    const k = snapCamera ? 1 : 1 - Math.exp(-dt * (phase === "rolling" ? 3.5 : 5));
    snapCamera = false;
    camPos.lerp(pos, k);
    camLook.lerp(look, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  };

  // --- Confettis ---
  const spawnConfetti = (at: THREE.Vector3) => {
    if (opts.reducedMotion) return;
    confetti.visible = true;
    for (let i = 0; i < confettiCount; i++) {
      confettiPos.set([at.x, at.y + 0.1, at.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const s = 0.6 + Math.random() * 1.4;
      confettiVel.set([Math.cos(a) * s, 2.5 + Math.random() * 2.5, Math.sin(a) * s], i * 3);
    }
  };
  const updateConfetti = (dt: number) => {
    if (!confetti.visible) return;
    for (let i = 0; i < confettiCount; i++) {
      confettiVel[i * 3 + 1]! -= 6 * dt;
      for (let k = 0; k < 3; k++) confettiPos[i * 3 + k]! += confettiVel[i * 3 + k]! * dt;
    }
    confettiGeo.attributes.position!.needsUpdate = true;
  };

  const shoot = () => {
    const s = shotSpeed(input.power);
    const vx = Math.sin(aim) * s;
    const vz = Math.cos(aim) * s;
    if (lockstep) {
      const seat = match.active;
      const shot = lockstep.shoot(vx, vz);
      if (!shot) return;
      online!.send(remote ? { ...shot, seat } : shot);
      drainEvents();
    } else if (match.shoot(vx, vz)) drainEvents();
  };

  // --- Boucle ---
  let raf = 0;
  let last = performance.now();
  let acc = 0;
  let perfFrames = 0;
  let perfTime = 0;
  let slowWindows = 0;
  let perfSample: PerfSample = { fps: 0, frameMs: 0, drawCalls: 0, triangles: 0, pixelRatio };

  const resize = () => {
    const w = container.clientWidth || 1;
    const hgt = container.clientHeight || 1;
    renderer.setSize(w, hgt, false);
    composer?.setSize(w, hgt);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    camera.aspect = w / hgt;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (paused) return;
    elapsed += dt;
    activeSeat = match.active;
    input.update(dt);

    if (input.consumeOverviewToggle()) overview = !overview;
    if (sim.phase === "aiming" && myTurn()) {
      aim += input.consumeAimDelta();
      if (input.consumeShot()) shoot();
    } else {
      input.consumeAimDelta();
      input.consumeShot();
    }

    acc += dt;
    if (lockstep) {
      const steps = Math.floor(acc / PHYSICS_STEP);
      acc -= steps * PHYSICS_STEP;
      // Le rattrapage d'une longue visée distante est étalé sur quelques images.
      silent = lockstep.advance(steps, SIM_HZ * 5) > steps + SIM_HZ;
      drainEvents();
      silent = false;
    } else
      while (acc >= PHYSICS_STEP) {
        match.step();
        drainEvents();
        acc -= PHYSICS_STEP;
      }

    if (sim.phase === "sunk") {
      const k = Math.min(1, sim.phaseTicks / SIM_HZ / 0.35);
      if (ballMesh.visible) {
        ballMesh.position.lerp(sinkTarget.clone().setY(sinkTarget.y + BALL_RADIUS * (1 - 2 * k)), k);
        ballMesh.scale.setScalar(1 - k * 0.6);
      }
    } else if (sim.phase !== "finished") {
      const t = sim.physics.ball.translation();
      const r = sim.physics.ball.rotation();
      ballMesh.position.set(t.x, t.y, t.z);
      ballMesh.quaternion.set(r.x, r.y, r.z, r.w);
    }

    for (const s of sim.physics.spinners) {
      const mesh = course.spinners.find((c) => c.piece === s.piece)?.mesh;
      mesh?.rotation.set(0, spinnerAngle(s.piece, sim.tick), 0);
    }

    arrow.visible = sim.phase === "aiming" && !overview && myTurn();
    if (arrow.visible) {
      arrow.position.set(ballMesh.position.x, ballMesh.position.y - BALL_RADIUS + 0.012, ballMesh.position.z);
      arrow.rotation.y = aim;
      arrow.scale.set(1, 1, 0.45 + input.power * 1.9);
      arrowMat.color.setHSL(0.52 - input.power * 0.5, 0.85, 0.6);
    }

    updateConfetti(dt);
    updateTrail();
    env.update(elapsed);
    extras?.update(elapsed);
    course.update(elapsed);
    updateCamera(dt);
    if (composer) {
      renderer.info.reset();
      composer.render(dt);
    } else renderer.render(scene, camera);

    perfFrames++;
    perfTime += dt;
    if (perfTime >= 1) {
      const fps = perfFrames / perfTime;
      perfSample = {
        fps: Math.round(fps),
        frameMs: Math.round((perfTime / perfFrames) * 10000) / 10,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        pixelRatio,
      };
      slowWindows = fps < 45 ? slowWindows + 1 : 0;
      if (slowWindows >= 2) {
        // Bloom coupé d'abord, puis résolution réduite.
        if (composer) {
          composer.dispose();
          composer = null;
          renderer.info.autoReset = true;
        } else if (pixelRatio > 1) {
          pixelRatio = Math.max(1, pixelRatio - 0.25);
          renderer.setPixelRatio(pixelRatio);
          resize();
        }
        slowWindows = 0;
      }
      perfFrames = 0;
      perfTime = 0;
    }
    emit();
  };

  emit();
  await loaded;
  glow(scene);
  if (assetError) {
    opts.onError("assets");
  }
  ready = true;
  startRound();
  if (lockstep && backlog > 0) {
    // Reconnexion : rejoue tout le journal connu sans son ni confettis.
    silent = true;
    lockstep.advance(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true);
    drainEvents();
    silent = false;
    snapCamera = true;
  }
  drainEvents();
  last = performance.now();
  raf = requestAnimationFrame(frame);

  return {
    restart() {
      if (online) return;
      match.dispose();
      match = newMatch();
      sim = match.sim;
      ballMat.color.set(PLAYER_COLORS[0]);
      acc = 0;
      overview = false;
      startRound();
      drainEvents();
    },
    setPaused(p) {
      paused = p;
      if (!p) last = performance.now();
    },
    setMuted(m) {
      audio.muted = m;
    },
    toggleOverview() {
      overview = !overview;
    },
    perf: () => perfSample,
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      unsubscribe();
      input.dispose();
      audio.dispose();
      match.dispose();
      course.dispose();
      composer?.dispose();
      for (const d of disposables) d.dispose();
      scene.environment?.dispose();
      (scene.background as THREE.Texture | null)?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
