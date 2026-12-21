import * as THREE from "three";

export interface KartVisual {
  group: THREE.Group;
  /** Met à jour roues, inclinaison, flamme du turbo et étincelles de drift. */
  animate(opts: { speed: number; steer: number; drifting: number; driftLevel: number; boosting: boolean; dt: number }): void;
  dispose(): void;
}

const WHEEL_RADIUS = 0.3;
const SPARK_COLORS = [new THREE.Color("#8fd3ff"), new THREE.Color("#ffb347"), new THREE.Color("#ff5fd2")];

/** Longueur visée d'un kart, en mètres (le rayon de collision est de 0,9 m). */
const KART_LENGTH = 2.2;

/** Flamme du turbo et étincelles de drift, communes aux deux karts. */
function effects(group: THREE.Group, flameZ: number, flameY: number, sparkX: number, disposables: { dispose(): void }[]) {
  const flameMat = new THREE.MeshBasicMaterial({ color: "#7fe6ff", transparent: true, opacity: 0.85, toneMapped: false });
  const flameGeo = new THREE.ConeGeometry(0.16, 0.7, 10).rotateX(-Math.PI / 2);
  const flame = new THREE.Mesh(flameGeo, flameMat);
  flame.position.set(0, flameY, flameZ);
  group.add(flame);
  const sparkMat = new THREE.MeshBasicMaterial({ color: SPARK_COLORS[0]!, toneMapped: false });
  const sparkGeo = new THREE.OctahedronGeometry(0.12);
  const sparks = [sparkX, -sparkX].map((x) => {
    const m = new THREE.Mesh(sparkGeo, sparkMat);
    m.position.set(x, 0.12, flameZ + 0.3);
    group.add(m);
    return m;
  });
  disposables.push(flameMat, flameGeo, sparkMat, sparkGeo);
  let flicker = 0;
  return (boosting: boolean, drifting: number, driftLevel: number, dt: number) => {
    flicker += dt * 30;
    flame.visible = boosting;
    flame.scale.setScalar(0.85 + 0.25 * Math.abs(Math.sin(flicker)));
    const show = drifting !== 0 && driftLevel > 0;
    sparkMat.color.copy(SPARK_COLORS[Math.min(driftLevel, 2)]!);
    for (const sp of sparks) {
      sp.visible = show;
      sp.rotation.y += dt * 12;
    }
  };
}

// GLTFLoader suffixe les noms en double (character_1…), d'où le préfixe.
function findDriver(root: THREE.Object3D): THREE.Object3D | undefined {
  let found: THREE.Object3D | undefined;
  root.traverse((o) => {
    if (!found && o.name.startsWith("character")) found = o;
  });
  return found;
}

/** Kart Kenney (glTF) : roues et pilote sont des nœuds nommés du modèle ; la carrosserie prend la couleur de l'écurie. */
export function buildModelKart(source: THREE.Object3D, color: string): KartVisual {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const model = source.clone(true);
  model.position.set(0, 0, 0);
  const box = new THREE.Box3().setFromObject(model);
  const scale = KART_LENGTH / (box.max.z - box.min.z);
  model.scale.setScalar(scale);
  const disposables: { dispose(): void }[] = [];
  const bodyTint = new THREE.Color("#ffffff").lerp(new THREE.Color(color), 0.75).multiplyScalar(1.35);
  const driverTint = new THREE.Color("#ffffff").lerp(new THREE.Color(color), 0.6).multiplyScalar(1.2);
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    if (o.name.startsWith("wheel-")) return;
    const driver = o.name.startsWith("character");
    const paint = (o.material as THREE.MeshStandardMaterial).clone();
    paint.color.copy(driver ? driverTint : bodyTint);
    paint.metalness = driver ? 0.1 : 0.35;
    paint.roughness = driver ? 0.5 : 0.4;
    o.material = paint;
    disposables.push(paint);
  });
  body.add(model);
  group.add(body);
  const wheels: THREE.Object3D[] = [];
  const front: THREE.Object3D[] = [];
  model.traverse((o) => {
    if (!o.name.startsWith("wheel-")) return;
    o.rotation.order = "YXZ";
    wheels.push(o);
    if (o.name.startsWith("wheel-front")) front.push(o);
  });
  const driver = findDriver(model);
  const wheelRadius = 0.21 * scale;
  const fx = effects(group, box.min.z * scale - 0.25, 0.45 * scale, 0.42 * scale, disposables);
  let spin = 0;
  return {
    group,
    animate({ speed, steer, drifting, driftLevel, boosting, dt }) {
      spin += (speed / wheelRadius) * dt;
      for (const w of wheels) w.rotation.x = spin;
      for (const w of front) w.rotation.y = -steer * 0.45;
      if (driver) driver.rotation.z = THREE.MathUtils.lerp(driver.rotation.z, steer * 0.18, 1 - Math.exp(-dt * 8));
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, drifting * 0.07, 1 - Math.exp(-dt * 10));
      fx(boosting, drifting, driftLevel, dt);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Kart Atomic (une seule pièce, avant vers -Z) avec le pilote Kenney assis dedans. */
export function buildAtomicKart(source: THREE.Object3D, kenney: THREE.Object3D, color: string): KartVisual {
  const group = new THREE.Group();
  const body = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const kart = source.clone(true);
  const box = new THREE.Box3().setFromObject(kart);
  const scale = KART_LENGTH / (box.max.z - box.min.z);
  kart.scale.setScalar(scale);
  kart.rotation.y = Math.PI;
  kart.position.y = -box.min.y * scale;
  const accent = new THREE.Color(color);
  kart.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    if (!o.name.includes("AccenntPurple") && !o.name.includes("BlueSeat")) return;
    const paint = (o.material as THREE.MeshStandardMaterial).clone();
    paint.color.copy(accent);
    o.material = paint;
    disposables.push(paint);
  });
  body.add(kart);

  // Pilote Kenney réduit à la largeur du siège.
  const driver = findDriver(kenney)?.clone(true);
  if (driver) {
    const pivot = new THREE.Group();
    driver.position.set(0, 0, 0);
    const tint = new THREE.Color("#ffffff").lerp(accent, 0.6).multiplyScalar(1.2);
    driver.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = true;
      const paint = (o.material as THREE.MeshStandardMaterial).clone();
      paint.color.copy(tint);
      paint.metalness = 0.1;
      paint.roughness = 0.5;
      o.material = paint;
      disposables.push(paint);
    });
    pivot.add(driver);
    const raw = new THREE.Box3().setFromObject(pivot);
    pivot.scale.setScalar((0.55 * (box.max.x - box.min.x) * scale) / (raw.max.x - raw.min.x));
    const db = new THREE.Box3().setFromObject(pivot);
    pivot.position.set(-(db.min.x + db.max.x) / 2, 0.42 * scale - db.min.y + 0.05, -0.44 * scale - (db.min.z + db.max.z) / 2);
    body.add(pivot);
  }
  group.add(body);
  const fx = effects(group, -KART_LENGTH / 2 - 0.25, 0.5, 0.6, disposables);
  return {
    group,
    animate({ steer, drifting, driftLevel, boosting, dt }) {
      if (driver) driver.rotation.z = THREE.MathUtils.lerp(driver.rotation.z, steer * 0.18, 1 - Math.exp(-dt * 8));
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, drifting * 0.07, 1 - Math.exp(-dt * 10));
      fx(boosting, drifting, driftLevel, dt);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Kart de repli construit en code, si le modèle glTF n'a pas pu être chargé. */
export function buildKart(color: string): KartVisual {
  const group = new THREE.Group();
  const body = new THREE.Group();
  group.add(body);
  const disposables: { dispose(): void }[] = [];
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: "#1d2028", roughness: 0.8 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: "#f4f1ea", roughness: 0.3 });
  disposables.push(paint, dark, helmetMat);
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    disposables.push(geo);
    return m;
  };

  part(new THREE.BoxGeometry(1.15, 0.28, 1.9), paint, 0, 0.36, 0);
  const nose = part(new THREE.CylinderGeometry(0.0, 0.55, 0.7, 4, 1), paint, 0, 0.36, 1.25);
  nose.rotation.set(Math.PI / 2, Math.PI / 4, 0);
  nose.scale.set(1, 1, 0.45);
  part(new THREE.BoxGeometry(1.3, 0.08, 0.3), dark, 0, 0.78, -0.95);
  part(new THREE.BoxGeometry(0.08, 0.3, 0.08), dark, 0.45, 0.6, -0.95);
  part(new THREE.BoxGeometry(0.08, 0.3, 0.08), dark, -0.45, 0.6, -0.95);
  part(new THREE.BoxGeometry(0.6, 0.35, 0.55), dark, 0, 0.62, -0.25);
  part(new THREE.SphereGeometry(0.24, 16, 12), helmetMat, 0, 0.98, -0.2);
  part(new THREE.BoxGeometry(0.3, 0.08, 0.06), dark, 0, 0.98, 0.03);

  const wheelGeo = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.28, 16).rotateZ(Math.PI / 2);
  disposables.push(wheelGeo);
  const wheels: THREE.Mesh[] = [];
  const steerPivots: THREE.Group[] = [];
  for (const [x, z, front] of [
    [0.68, 0.72, true],
    [-0.68, 0.72, true],
    [0.72, -0.7, false],
    [-0.72, -0.7, false],
  ] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_RADIUS, z);
    group.add(pivot);
    const w = new THREE.Mesh(wheelGeo, dark);
    w.castShadow = true;
    pivot.add(w);
    wheels.push(w);
    if (front) steerPivots.push(pivot);
  }

  const fx = effects(group, -1.35, 0.42, 0.72, disposables);

  let spin = 0;
  return {
    group,
    animate({ speed, steer, drifting, driftLevel, boosting, dt }) {
      spin += (speed / WHEEL_RADIUS) * dt;
      for (const w of wheels) w.rotation.x = spin;
      for (const p of steerPivots) p.rotation.y = -steer * 0.45;
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, drifting * 0.09, 1 - Math.exp(-dt * 10));
      fx(boosting, drifting, driftLevel, dt);
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
