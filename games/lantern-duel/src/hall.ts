import * as THREE from "three";

/** Taille d'un module du kit Machiya dans la scène chargée (export FBX au centième). */
const KIT_UNIT = 0.01;
/** Murs et plafond : un module fait 3,2 m (salle haute) ; tatamis et plancher à leur vraie taille (1,8 m). */
const WALL = 3.2;
const TILE = 1.8;

/** Salle : murs du fond et des côtés, plafond et sol, en mètres autour de l'aire de combat. */
const BACK = -4.6;
const FRONT = 12;
const SIDE = 11.2;
/** Aire de tatamis, le reste en plancher. */
const MAT = { x: 8.1, back: -3.6, front: 3.6 };

type Placement = { name: string; x: number; y?: number; z: number; rot: number; size: number };

/** Pièces posées dans une autre (rouleau dans le tokonoma, portes dans leur cloison) : cadrées sur celle-ci. */
const ANCHOR: Record<string, string> = { SM_painting: "SM_displayWall", SM_doorL: "SM_doorWall", SM_doorR: "SM_doorWall" };

/** Un module du kit : ses maillages et leur matrice, ramenés à un module posé au sol, centré, mur tourné vers +z. */
function piece(kit: THREE.Object3D, name: string) {
  const node = kit.getObjectByName(name);
  const anchor = kit.getObjectByName(ANCHOR[name] ?? name);
  if (!node || !anchor) return [];
  const box = new THREE.Box3().setFromObject(anchor);
  const c = box.getCenter(new THREE.Vector3());
  // Murs du kit dans le plan YZ : un quart de tour les met face à la caméra.
  const wall = box.max.x - box.min.x < (box.max.z - box.min.z) * 0.5;
  const norm = new THREE.Matrix4()
    .makeScale(1 / KIT_UNIT, 1 / KIT_UNIT, 1 / KIT_UNIT)
    .multiply(new THREE.Matrix4().makeRotationY(wall ? -Math.PI / 2 : 0))
    .multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
  const out: { geo: THREE.BufferGeometry; mat: THREE.Material; m: THREE.Matrix4 }[] = [];
  node.traverse((o) => {
    if (o instanceof THREE.Mesh) out.push({ geo: o.geometry, mat: o.material as THREE.Material, m: norm.clone().multiply(o.matrixWorld) });
  });
  return out;
}

function layout(): Placement[] {
  const p: Placement[] = [];
  // Fond : le tokonoma et son rouleau au centre, des cloisons à fenêtres de part et d'autre.
  const back = ["SM_wall", "SM_windowWall", "SM_wall", "SM_displayWall", "SM_wall", "SM_windowWall", "SM_wall"];
  back.forEach((name, i) => p.push({ name, x: (i - 3) * WALL, z: BACK, rot: 0, size: WALL }));
  p.push({ name: "SM_painting", x: 0, z: BACK, rot: 0, size: WALL });
  // Côtés : portes coulissantes et cloisons en alternance, jusqu'à la caméra.
  for (let z = BACK + WALL / 2, i = 0; z < FRONT; z += WALL, i++) {
    const name = i % 3 === 1 ? "SM_doorWall" : i % 3 === 2 ? "SM_windowWallHigh" : "SM_wall";
    for (const s of [-1, 1]) {
      p.push({ name, x: s * SIDE, z, rot: s * -Math.PI / 2, size: WALL });
      if (name === "SM_doorWall") for (const d of ["SM_doorL", "SM_doorR"]) p.push({ name: d, x: s * SIDE, z, rot: s * -Math.PI / 2, size: WALL });
    }
  }
  // Plafond à caissons et suspensions.
  for (let x = -SIDE + WALL / 2; x < SIDE; x += WALL)
    for (let z = BACK + WALL / 2; z < FRONT; z += WALL) {
      p.push({ name: "SM_ceiling", x, y: WALL, z, rot: 0, size: WALL });
      // Suspension : 0,28 module de haut, accrochée sous le plafond.
      if (Math.abs(x) < SIDE - WALL && z < 0) p.push({ name: "SM_light", x, y: WALL * 0.72, z, rot: 0, size: WALL });
    }
  // Sol : tatamis sur l'aire de combat, plancher autour.
  for (let x = -SIDE + TILE / 2; x < SIDE; x += TILE)
    for (let z = BACK + TILE / 2; z < FRONT; z += TILE) {
      const mat = Math.abs(x) < MAT.x && z > MAT.back && z < MAT.front;
      p.push({ name: mat ? "SM_tatami" : "SM_floor", x, z, rot: mat ? (Math.round(x / TILE) % 2 ? Math.PI / 2 : 0) : 0, size: TILE });
    }
  return p;
}

/**
 * Salle de dojo assemblée à partir du kit Machiya (Sketchfab, CC BY) : un maillage instancié par pièce du kit,
 * soit une vingtaine d'appels de rendu pour plusieurs centaines de modules.
 */
export function buildHall(kit: THREE.Object3D): THREE.Group {
  kit.updateMatrixWorld(true);
  const group = new THREE.Group();
  const cache = new Map<string, ReturnType<typeof piece>>();
  const byName = new Map<string, Placement[]>();
  for (const pl of layout()) byName.set(pl.name, [...(byName.get(pl.name) ?? []), pl]);
  for (const [name, list] of byName) {
    const parts = cache.get(name) ?? piece(kit, name);
    cache.set(name, parts);
    for (const part of parts) {
      const mesh = new THREE.InstancedMesh(part.geo, part.mat, list.length);
      list.forEach((pl, i) => {
        const at = new THREE.Matrix4().makeTranslation(pl.x, pl.y ?? 0, pl.z).multiply(new THREE.Matrix4().makeRotationY(pl.rot)).multiply(new THREE.Matrix4().makeScale(pl.size, pl.size, pl.size));
        mesh.setMatrixAt(i, at.multiply(part.m));
      });
      // Ombres portées sur le sol seulement : murs et plafond n'en reçoivent pas, et le rendu logiciel suit.
      mesh.receiveShadow = name === "SM_tatami" || name === "SM_floor";
      mesh.frustumCulled = false;
      group.add(mesh);
    }
  }
  // Bois, paille et papier mats : un éclairage de Lambert, sans relief ni reflet, coûte peu même en rendu logiciel.
  // Le papier des shōji laisse passer la lumière du dehors.
  const matte = new Map<THREE.Material, THREE.MeshLambertMaterial>();
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
    const src = o.material;
    let m = matte.get(src);
    if (!m) {
      const paper = /window/i.test(src.name);
      m = new THREE.MeshLambertMaterial({ name: src.name, map: src.map, color: src.color, side: src.side, emissive: paper ? "#ffcf8a" : "#000000", emissiveIntensity: paper ? 0.55 : 0 });
      matte.set(src, m);
      src.dispose();
    }
    o.material = m;
  });
  return group;
}
