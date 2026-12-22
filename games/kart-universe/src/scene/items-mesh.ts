import * as THREE from "three";
import type { Race } from "../race";

const MAX_MINES = 12;
const MAX_DRONES = 8;
const BOX_SIZE = 1.3;
const POP_TICKS = 24;

const HOLO_VERT = /* glsl */ `
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vUv;
varying float vY;
void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vNormal = normalize(mat3(modelMatrix * instanceMatrix) * normal);
  vView = normalize(cameraPosition - world.xyz);
  vUv = uv;
  vY = world.y + world.x * 0.15;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const HOLO_FRAG = /* glsl */ `
uniform float uTime;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vUv;
varying float vY;
vec3 hue(float h) {
  return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
}
void main() {
  float rim = pow(1.0 - abs(dot(vNormal, vView)), 2.0);
  vec2 d = abs(vUv - 0.5) * 2.0;
  float edge = smoothstep(0.8, 0.96, max(d.x, d.y));
  vec3 col = mix(vec3(0.35, 0.95, 1.0), hue(uTime * 0.25 + vY * 0.3), 0.55);
  float a = 0.18 + rim * 0.5 + edge * 0.8;
  gl_FragColor = vec4(col * (0.8 + edge * 1.6), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const BUBBLE_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uColor;
varying vec3 vNormal;
varying vec3 vView;
varying vec2 vUv;
varying float vY;
void main() {
  float rim = pow(1.0 - abs(dot(vNormal, vView)), 2.5);
  float bands = 0.5 + 0.5 * sin(vY * 9.0 - uTime * 4.0);
  gl_FragColor = vec4(uColor * (0.7 + rim * 1.6), rim * 0.75 + bands * 0.06);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface ModelInstances {
  meshes: THREE.InstancedMesh[];
  set(i: number, m: THREE.Matrix4): void;
  setCount(n: number): void;
}

/** Instancie un modèle glTF ramené à `size` mètres (plus grande dimension), centré sur son origine. */
function modelInstances(root: THREE.Object3D, size: number, max: number): ModelInstances {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const parts: { geometry: THREE.BufferGeometry; material: THREE.Material; local: THREE.Matrix4 }[] = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const local = inv.clone().multiply(o.matrixWorld);
    parts.push({ geometry: o.geometry, material: o.material as THREE.Material, local });
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox!.clone().applyMatrix4(local));
  });
  const dims = box.getSize(new THREE.Vector3());
  const scale = size / (Math.max(dims.x, dims.y, dims.z) || 1);
  const center = box.getCenter(new THREE.Vector3());
  const fit = new THREE.Matrix4().makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
  const locals = parts.map((p) => fit.clone().multiply(p.local));
  const meshes = parts.map((p) => {
    const inst = new THREE.InstancedMesh(p.geometry, p.material, max);
    inst.castShadow = true;
    inst.frustumCulled = false;
    inst.count = 0;
    return inst;
  });
  const tmp = new THREE.Matrix4();
  return {
    meshes,
    set(i, m) {
      meshes.forEach((mesh, k) => mesh.setMatrixAt(i, tmp.multiplyMatrices(m, locals[k]!)));
    },
    setCount(n) {
      for (const mesh of meshes) {
        mesh.count = n;
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

export interface ItemsVisual {
  /** `positions` : position rendue de chaque kart (interpolée), pour y accrocher les boucliers. */
  update(race: Race, time: number, positions: readonly THREE.Vector3[]): void;
  dispose(): void;
}

/** Boîtes d'objets, mines, drones et boucliers : tout est instancié, quelques draw calls au total. */
export function buildItemsVisual(scene: THREE.Scene, race: Race, models: { drone: THREE.Object3D | null; mine: THREE.Object3D | null }): ItemsVisual {
  const disposables: { dispose(): void }[] = [];
  const group = new THREE.Group();
  scene.add(group);
  const uniforms = { uTime: { value: 0 } };

  const boxCount = race.boxes.length;
  const boxGeo = new THREE.BoxGeometry(BOX_SIZE, BOX_SIZE, BOX_SIZE);
  const boxMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: HOLO_VERT,
    fragmentShader: HOLO_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const boxes = new THREE.InstancedMesh(boxGeo, boxMat, Math.max(1, boxCount));
  const coreGeo = new THREE.OctahedronGeometry(0.34);
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#c9fbff").multiplyScalar(1.6), toneMapped: false });
  const cores = new THREE.InstancedMesh(coreGeo, coreMat, Math.max(1, boxCount));
  boxes.frustumCulled = cores.frustumCulled = false;
  group.add(boxes, cores);
  disposables.push(boxGeo, boxMat, coreGeo, coreMat);

  const mineGeo = new THREE.IcosahedronGeometry(0.55, 0);
  const mineMat = new THREE.MeshStandardMaterial({ color: "#20222c", metalness: 0.7, roughness: 0.35, flatShading: true });
  const mines = new THREE.InstancedMesh(mineGeo, mineMat, MAX_MINES);
  const lightGeo = new THREE.TorusGeometry(0.62, 0.07, 6, 20).rotateX(Math.PI / 2);
  const lightMat = new THREE.MeshBasicMaterial({ color: "#ff3a5c", toneMapped: false });
  const mineLights = new THREE.InstancedMesh(lightGeo, lightMat, MAX_MINES);
  mines.castShadow = true;
  mines.frustumCulled = mineLights.frustumCulled = false;
  // Modèle glTF quand il est chargé, géométrie du code sinon.
  const mineModel = models.mine ? modelInstances(models.mine, 1.3, MAX_MINES) : null;
  if (mineModel) group.add(...mineModel.meshes);
  else group.add(mines);
  group.add(mineLights);
  disposables.push(mineGeo, mineMat, lightGeo, lightMat);

  const droneGeo = new THREE.ConeGeometry(0.35, 1.1, 6).rotateX(Math.PI / 2);
  const droneMat = new THREE.MeshStandardMaterial({ color: "#d8dcf0", metalness: 0.6, roughness: 0.3, flatShading: true });
  const drones = new THREE.InstancedMesh(droneGeo, droneMat, MAX_DRONES);
  const ringGeo = new THREE.TorusGeometry(0.55, 0.06, 6, 24).rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color("#ffb347").multiplyScalar(1.8), toneMapped: false });
  const droneRings = new THREE.InstancedMesh(ringGeo, ringMat, MAX_DRONES);
  drones.castShadow = true;
  drones.frustumCulled = droneRings.frustumCulled = false;
  const droneModel = models.drone ? modelInstances(models.drone, 1.6, MAX_DRONES) : null;
  if (droneModel) group.add(...droneModel.meshes);
  else group.add(drones);
  group.add(droneRings);
  disposables.push(droneGeo, droneMat, ringGeo, ringMat);

  const bubbleGeo = new THREE.SphereGeometry(1.75, 24, 16);
  const bubbleMat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uColor: { value: new THREE.Color("#5ad8ff") } },
    vertexShader: HOLO_VERT,
    fragmentShader: BUBBLE_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const bubbles = new THREE.InstancedMesh(bubbleGeo, bubbleMat, race.karts.length);
  bubbles.frustumCulled = false;
  group.add(bubbles);
  disposables.push(bubbleGeo, bubbleMat);

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  return {
    update(r, time, positions) {
      uniforms.uTime.value = time;

      r.boxes.forEach((box, i) => {
        const pop = THREE.MathUtils.clamp((r.tick - box.readyTick) / POP_TICKS, 0, 1);
        if (pop <= 0) {
          boxes.setMatrixAt(i, hidden);
          cores.setMatrixAt(i, hidden);
          return;
        }
        const ease = 1 - (1 - pop) ** 3;
        p.set(box.x, box.y + 1.25 + Math.sin(time * 2 + i) * 0.15, box.z);
        q.setFromEuler(e.set(time * 0.6 + i, time * 0.9 + i * 0.7, 0));
        boxes.setMatrixAt(i, m.compose(p, q, sc.setScalar(ease)));
        q.setFromEuler(e.set(0, -time * 2.4, 0));
        cores.setMatrixAt(i, m.compose(p, q, sc.setScalar(ease * (1 + Math.sin(time * 5 + i) * 0.12))));
      });
      boxes.instanceMatrix.needsUpdate = cores.instanceMatrix.needsUpdate = true;

      const pulse = 0.6 + 0.4 * Math.sin(time * 8);
      lightMat.color.setRGB(2.4 * pulse, 0.35 * pulse, 0.5 * pulse);
      const mineCount = Math.min(MAX_MINES, r.mines.length);
      for (let i = 0; i < mineCount; i++) {
        const mine = r.mines[i]!;
        const armed = r.tick >= mine.armTick;
        p.set(mine.x, mine.y + 0.5, mine.z);
        q.setFromEuler(e.set(0, time * 1.5 + mine.id, 0));
        mines.setMatrixAt(i, m.compose(p, q, sc.setScalar(1)));
        mineModel?.set(i, m);
        mineLights.setMatrixAt(i, m.compose(p, q, sc.setScalar(armed ? 1 : 0.6)));
      }
      mines.count = mineLights.count = mineCount;
      mineModel?.setCount(mineCount);
      mines.instanceMatrix.needsUpdate = mineLights.instanceMatrix.needsUpdate = true;

      const droneCount = Math.min(MAX_DRONES, r.drones.length);
      for (let i = 0; i < droneCount; i++) {
        const drone = r.drones[i]!;
        const target = drone.target === null ? null : r.karts[drone.target]!;
        const yaw = target ? Math.atan2(target.x - drone.x, target.z - drone.z) : 0;
        p.set(drone.x, drone.y + 1.6 + Math.sin(time * 9 + drone.id) * 0.12, drone.z);
        q.setFromEuler(e.set(0, yaw, 0));
        drones.setMatrixAt(i, m.compose(p, q, sc.setScalar(1)));
        droneModel?.set(i, m);
        q.setFromEuler(e.set(0, time * 12, 0));
        droneRings.setMatrixAt(i, m.compose(p, q, sc.setScalar(1)));
      }
      drones.count = droneRings.count = droneCount;
      droneModel?.setCount(droneCount);
      drones.instanceMatrix.needsUpdate = droneRings.instanceMatrix.needsUpdate = true;

      r.karts.forEach((k, i) => {
        if (k.shieldTicks <= 0 || !positions[i]) {
          bubbles.setMatrixAt(i, hidden);
          return;
        }
        // Le bouclier clignote pendant sa dernière seconde.
        const fading = k.shieldTicks < 60 && Math.floor(time * 10) % 2 === 0;
        p.copy(positions[i]!).setY(positions[i]!.y + 0.9);
        bubbles.setMatrixAt(i, fading ? hidden : m.compose(p, q.identity(), sc.setScalar(1)));
      });
      bubbles.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(group);
      for (const mesh of [...(mineModel?.meshes ?? []), ...(droneModel?.meshes ?? [])]) mesh.dispose();
      for (const d of disposables) d.dispose();
    },
  };
}
