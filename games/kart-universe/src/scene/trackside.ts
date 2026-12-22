import * as THREE from "three";
import type { TrackGeometry } from "../track";
import { createCrowd, SEAT_DROP } from "./crowd";
import { partsOf } from "./parts";

/** Ce que le monde partage avec l'habillage du bord de piste. */
export interface TracksideContext {
  scene: THREE.Scene;
  track: TrackGeometry;
  lite: boolean;
  shadows: boolean;
  /** Circuit de nuit (colonie spatiale) plutôt que circuit de jour. */
  neon?: boolean;
  wallOffset: number;
  /** Racine des modèles de décor chargés (packs Kenney, KayKit…). */
  props: THREE.Object3D | null;
  rand(): number;
  /** Faux si le point (rayon r compris) empiète sur la piste ou sort du terrain. */
  free(x: number, z: number, r: number): boolean;
  /** Point à `off` m à droite (négatif : à gauche) de la ligne médiane, à l'abscisse s. */
  beside(s: number, off: number): { x: number; z: number; heading: number };
  placeFit(name: string, x: number, z: number, rotY: number, height: number): void;
  /** Pose un modèle avec une matrice complète (origine du modèle d'origine). */
  placeMatrix(name: string, matrix: THREE.Matrix4): void;
  instanced: THREE.InstancedMesh[];
  disposables: { dispose(): void }[];
}

const STAND = "grandStand";
const STAND_HEIGHT = 7.5;

/** Sièges d'une tribune, trouvés en lançant des rayons sur le modèle, et direction vers laquelle elle regarde. */
function standSeats(props: THREE.Object3D): { seats: THREE.Vector3[]; front: number; box: THREE.Box3 } | null {
  const info = partsOf(props, STAND);
  if (!info) return null;
  const probe = new THREE.Group();
  for (const part of info.parts) {
    const m = new THREE.Mesh(part.geometry);
    m.applyMatrix4(part.local);
    probe.add(m);
  }
  probe.updateMatrixWorld(true);
  const { box } = info;
  const size = box.getSize(new THREE.Vector3());
  const step = 0.75 / (STAND_HEIGHT / size.y);
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const seats: THREE.Vector3[] = [];
  for (let x = box.min.x + step / 2; x < box.max.x; x += step)
    for (let z = box.min.z + step / 2; z < box.max.z; z += step) {
      ray.set(new THREE.Vector3(x, box.max.y + 1, z), down);
      const hit = ray.intersectObject(probe, true)[0];
      // Ni le socle ni l'arête du sommet : seulement les gradins.
      if (!hit?.face || hit.point.y < box.min.y + size.y * 0.08 || hit.point.y > box.max.y - size.y * 0.14) continue;
      const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      if (n.y > 0.8) seats.push(hit.point.clone());
    }
  if (seats.length < 4) return null;
  // La tribune regarde du côté où les gradins descendent.
  const mean = seats.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(seats.length);
  let cx = 0;
  let cz = 0;
  for (const p of seats) {
    cx += (p.x - mean.x) * (p.y - mean.y);
    cz += (p.z - mean.z) * (p.y - mean.y);
  }
  return { seats, front: Math.atan2(-cx, -cz), box };
}

/** Abscisses des lignes droites (courbure faible sur au moins `min` m). */
function straights(track: TrackGeometry, min: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let start = -1;
  for (let i = 0; i <= track.count; i++) {
    const flat = i < track.count && track.curvature[i]! < 0.006;
    if (flat && start < 0) start = i;
    if (!flat && start >= 0) {
      if (track.s[i - 1]! - track.s[start]! >= min) out.push({ from: track.s[start]!, to: track.s[i - 1]! });
      start = -1;
    }
  }
  return out;
}

export interface Trackside {
  update(time: number): void;
}

export function dressTrackside(ctx: TracksideContext): Trackside {
  const { scene, track, lite, wallOffset, rand, free, beside, placeFit, placeMatrix } = ctx;
  const time = { value: 0 };
  const yAxis = new THREE.Vector3(0, 1, 0);
  // La foule ne projette pas d'ombre : des centaines de silhouettes doubleraient le coût de la passe d'ombre.
  const crowd = createCrowd(scene, ctx.props, { variants: lite ? 6 : 8, shadows: false, time }, ctx.instanced, ctx.disposables);
  // Places candidates, tirées ensuite jusqu'au plafond pour répartir le public sur toutes les tribunes.
  const spots: { pose: "sit" | "idle"; matrix: THREE.Matrix4 }[] = [];
  const maxPeople = lite ? 160 : 420;
  const stand = ctx.props && standSeats(ctx.props);

  /** Matrice d'un spectateur à (x, y, z), tourné vers `face` (angle de cap). */
  const person = (x: number, y: number, z: number, face: number) =>
    new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(yAxis, face + (rand() - 0.5) * 0.4), new THREE.Vector3(1, 1, 1).multiplyScalar(0.95 + rand() * 0.15));

  // Tribunes du Racing Kit côte à côte le long des lignes droites, garnies de spectateurs assis.
  const runs = straights(track, 45);
  const standAt = (s: number, side: number) => {
    if (!stand) return;
    const scale = STAND_HEIGHT / (stand.box.max.y - stand.box.min.y);
    const depth = (stand.box.max.z - stand.box.min.z) * scale;
    const width = (stand.box.max.x - stand.box.min.x) * scale;
    const p = beside(s, side * (wallOffset + 2 + depth / 2));
    // Toute l'emprise doit être libre : sur un circuit qui se croise, une autre route peut traverser la ligne droite.
    for (const k of [-0.5, 0, 0.5])
      for (const d of [-0.4, 0, 0.4]) {
        const q = beside(s + k * width, side * (wallOffset + 2 + depth / 2 + d * depth));
        if (!free(q.x, q.z, -2.5)) return;
      }
    // Cap vers la piste : la tribune est à droite (side > 0) ou à gauche de la ligne médiane.
    const toward = p.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    const rot = toward - stand.front;
    const c = stand.box.getCenter(new THREE.Vector3());
    const m = new THREE.Matrix4()
      .makeTranslation(p.x, 0, p.z)
      .multiply(new THREE.Matrix4().makeRotationY(rot))
      .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
      .multiply(new THREE.Matrix4().makeTranslation(-c.x, -stand.box.min.y, -c.z));
    placeMatrix(STAND, m);
    if (!crowd) return;
    for (const seat of stand.seats) {
      if (rand() < 0.12) continue;
      const w = seat.clone().applyMatrix4(m);
      spots.push({ pose: "sit", matrix: person(w.x, w.y - SEAT_DROP, w.z, toward) });
    }
  };
  runs.forEach((run, i) => {
    const length = run.to - run.from - 12;
    if (length < 16 || !stand) return;
    const scale = STAND_HEIGHT / (stand.box.max.y - stand.box.min.y);
    const width = (stand.box.max.x - stand.box.min.x) * scale;
    const count = Math.min(lite ? 2 : 3, Math.floor(length / width));
    // Les stands occupent la droite de la ligne de départ : tribunes à gauche, ailleurs en alternance.
    const side = run.from < 5 || run.to > track.length - 5 ? -1 : i % 2 ? 1 : -1;
    const mid = (run.from + run.to) / 2;
    for (let k = 0; k < count; k++) standAt(mid + (k - (count - 1) / 2) * width, side);
  });

  // Public debout le long du grillage, aux sorties de virage.
  if (crowd)
    for (let i = 0; i < track.count; i += 3) {
      if (track.curvature[i]! < 0.025 || rand() > (lite ? 0.25 : 0.5)) continue;
      const side = rand() < 0.5 ? 1 : -1;
      const p = beside(track.s[i]!, side * (wallOffset + 3.8 + rand() * 1.5));
      if (!free(p.x, p.z, -3)) continue;
      spots.push({ pose: "idle", matrix: person(p.x, 0, p.z, p.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2)) });
    }
  if (crowd) {
    for (let i = spots.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [spots[i], spots[j]] = [spots[j]!, spots[i]!];
    }
    for (const spot of spots.slice(0, maxPeople)) crowd.add(spot.pose, spot.matrix);
    crowd.finish();
  }

  // Panneaux publicitaires du Racing Kit, tous les 45 m des lignes droites, côtés alternés.
  let adIndex = 0;
  for (const run of runs)
    for (let s = run.from + 12; s < run.to - 12; s += 45) {
      const side = adIndex++ % 2 ? 1 : -1;
      const p = beside(s, side * (wallOffset + 1.6));
      if (free(p.x, p.z, -2.2)) placeFit(adIndex % 3 ? "billboardLow" : "billboard", p.x, p.z, p.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2), adIndex % 3 ? 3 : 5);
    }

  // Drapeaux, grillages aux grands virages, rails des stands, plots.
  for (const [k, run] of runs.entries())
    for (let s = run.from + 6; s < run.to - 6; s += lite ? 16 : 8) {
      const side = k % 2 ? 1 : -1;
      const flag = beside(s, -side * (wallOffset + 1.6));
      if (free(flag.x, flag.z, -2.6)) placeFit(["flagRed", "flagGreen", "flagCheckers"][Math.floor(rand() * 3)]!, flag.x, flag.z, flag.heading, 4.5);
    }
  for (let i = 0; i < track.count; i += lite ? 10 : 5) {
    if (track.curvature[i]! < 0.03) continue;
    const j = (i + 6) % track.count;
    const turn = Math.sign(track.tx[i]! * track.tz[j]! - track.tz[i]! * track.tx[j]!) || 1;
    const p = beside(track.s[i]!, -turn * (wallOffset + 3));
    if (free(p.x, p.z, -2.8)) placeFit("track_fence", p.x, p.z, Math.atan2(-track.tz[i]!, track.tx[i]!), 3.6);
  }
  for (let s = -40; s <= 60; s += 5) {
    const p = beside(s, wallOffset + 0.9);
    placeFit("track_safety_rail", p.x, p.z, p.heading - Math.PI / 2, 1.2);
  }
  const conesAt = [track.length - 30, track.length - 20, 70, 80, track.length * 0.5, track.length * 0.25];
  for (const s of conesAt)
    for (const off of [-0.8, 0.8]) {
      const p = beside(s, off * (track.halfWidth + 1.4));
      placeFit("track_cones", p.x, p.z, p.heading + rand(), 0.7);
    }

  // Feux de départ de part et d'autre de la grille, tournés vers les pilotes.
  for (const side of [-1, 1]) {
    const p = beside(-4, side * (wallOffset + 0.8));
    placeFit("lightRedDouble", p.x, p.z, p.heading + Math.PI, 4.5);
  }

  // Voitures de course garées devant les garages, zone de chantier à l'entrée des stands.
  const cars = ["raceCarRed", "raceCarGreen", "raceCarOrange", "raceCarWhite"];
  for (let k = -2; k <= 2; k++) {
    const p = beside(k * 8.5 + 4, wallOffset + 3.6);
    if (free(p.x, p.z, -3)) placeFit(cars[(k + 2) % cars.length]!, p.x, p.z, p.heading + Math.PI / 2 + (rand() - 0.5) * 0.3, 1.1);
  }
  for (let k = 0; k < 5; k++) {
    const p = beside(track.length - 40 + k * 4, wallOffset + 2.4);
    if (!free(p.x, p.z, -2.6)) continue;
    placeFit(k % 2 ? "construction-cone" : "construction-barrier", p.x, p.z, p.heading + Math.PI / 2, k % 2 ? 0.8 : 1.1);
  }
  const lightAt = beside(track.length - 46, wallOffset + 2.4);
  if (free(lightAt.x, lightAt.z, -2.6)) placeFit("construction-light", lightAt.x, lightAt.z, lightAt.heading, 2.6);

  // Lampadaires le long des lignes droites, équipes de caméra aux sorties de virage.
  for (const run of runs)
    for (let s = run.from + 20; s < run.to - 10; s += 30) {
      const p = beside(s, -(wallOffset + 1.1));
      if (free(p.x, p.z, -2.4)) placeFit(ctx.neon ? "light-square-double" : "light-curved", p.x, p.z, p.heading - Math.PI / 2, 6);
    }
  let crews = 0;
  for (let i = 0; i < track.count && crews < (lite ? 2 : 4); i += 40) {
    if (track.curvature[i]! < 0.02) continue;
    const p = beside(track.s[i]!, wallOffset + 4.5);
    if (!free(p.x, p.z, -3.5)) continue;
    placeFit(crews % 2 ? "radarEquipment" : "camera_exclusive", p.x, p.z, p.heading + Math.PI / 2, crews % 2 ? 2.2 : 1.8);
    crews++;
  }

  return {
    update(t) {
      time.value = t;
    },
  };
}
