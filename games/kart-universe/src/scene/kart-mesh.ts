import * as THREE from "three";

export interface KartVisual {
  group: THREE.Group;
  /** Met à jour roues, inclinaison, flamme du turbo et étincelles de drift. */
  animate(opts: { speed: number; steer: number; drifting: number; driftLevel: number; boosting: boolean; dt: number }): void;
  dispose(): void;
}

const WHEEL_RADIUS = 0.3;
const SPARK_COLORS = [new THREE.Color("#8fd3ff"), new THREE.Color("#ffb347"), new THREE.Color("#ff5fd2")];

/** Kart low-poly construit en code : châssis, nez, aileron, pilote, quatre roues. */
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

  const flameMat = new THREE.MeshBasicMaterial({ color: "#7fe6ff", transparent: true, opacity: 0.85, toneMapped: false });
  const flame = part(new THREE.ConeGeometry(0.16, 0.7, 10).rotateX(-Math.PI / 2), flameMat, 0, 0.42, -1.35);
  flame.castShadow = false;
  disposables.push(flameMat);

  const sparkMat = new THREE.MeshBasicMaterial({ color: SPARK_COLORS[0]!, toneMapped: false });
  disposables.push(sparkMat);
  const sparks = [0.72, -0.72].map((x) => {
    const s = part(new THREE.OctahedronGeometry(0.12), sparkMat, x, 0.12, -1.0, group);
    s.castShadow = false;
    return s;
  });

  let spin = 0;
  let flicker = 0;
  return {
    group,
    animate({ speed, steer, drifting, driftLevel, boosting, dt }) {
      spin += (speed / WHEEL_RADIUS) * dt;
      for (const w of wheels) w.rotation.x = spin;
      for (const p of steerPivots) p.rotation.y = -steer * 0.45;
      body.rotation.z = THREE.MathUtils.lerp(body.rotation.z, drifting * 0.09, 1 - Math.exp(-dt * 10));
      flicker += dt * 30;
      flame.visible = boosting;
      flame.scale.setScalar(0.85 + 0.25 * Math.abs(Math.sin(flicker)));
      const showSparks = drifting !== 0 && driftLevel > 0;
      sparkMat.color.copy(SPARK_COLORS[Math.min(driftLevel, 2)]!);
      for (const s of sparks) {
        s.visible = showSparks;
        s.rotation.y += dt * 12;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
