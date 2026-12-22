import * as THREE from "three";
import { KART_RADIUS } from "../race";
import { pointAt, project, type TrackGeometry } from "../track";
import type { PbrSet } from "./assets";
import { batchPlacements } from "./batch";
import { partsOf } from "./parts";
import { bridgePillars } from "./track-mesh";
import { dressTrackside, type Trackside } from "./trackside";

export { partsOf };

export interface World {
  update(time: number, focus: THREE.Vector3): void;
  dispose(): void;
}

/** Échelle des modules KayKit (une case de 2 unités ≈ 12 m). */
const MODULE_SCALE = 6;

const SKY_FRAG = /* glsl */ `
uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uAurora; uniform vec3 uPlanet; uniform float uTime;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.45));
  // Étoiles : une cellule sur ~200 s'allume, scintillement lent.
  vec3 cell = floor(d * 380.0);
  float star = step(0.995, hash(cell)) * smoothstep(0.02, 0.25, h);
  col += star * (0.6 + 0.4 * sin(uTime * 2.0 + hash(cell + 7.0) * 40.0)) * vec3(0.9, 0.95, 1.0);
  // Aurore : rubans ondulants au-dessus de l'horizon.
  float a = atan(d.z, d.x);
  float band = sin(a * 3.0 + uTime * 0.05) * 0.06 + sin(a * 7.0 - uTime * 0.08) * 0.025 + 0.32;
  float ribbon = exp(-pow((h - band) * 9.0, 2.0)) * (0.55 + 0.45 * sin(a * 23.0 + uTime * 0.3));
  col += uAurora * ribbon * 0.9 * smoothstep(0.05, 0.2, h);
  // Planète géante sur l'horizon.
  vec3 pc = normalize(vec3(0.55, 0.2, -0.8));
  float pd = acos(clamp(dot(d, pc), -1.0, 1.0));
  float disc = smoothstep(0.205, 0.2, pd);
  float lit = clamp(dot(d - pc, normalize(vec3(-1.0, 0.6, 0.2))) * 6.0 + 0.5, 0.0, 1.0);
  vec3 planet = uPlanet * (0.15 + 0.85 * lit) * (0.85 + 0.15 * sin(d.y * 140.0));
  col = mix(col, planet, disc);
  col += uPlanet * 0.25 * smoothstep(0.32, 0.2, pd) * (1.0 - disc);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Ciel étoilé avec aurore, sol martien, falaises et colonie KayKit hors de la piste. */
export function buildWorld(
  scene: THREE.Scene,
  track: TrackGeometry,
  opts: { shadows: boolean; props: THREE.Object3D | null; ground: PbrSet | null; lite: boolean },
): World {
  const { theme } = track.def;
  const disposables: { dispose(): void }[] = [];

  const skyGeo = new THREE.SphereGeometry(500, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(theme.sky.top) },
      uHorizon: { value: new THREE.Color(theme.sky.horizon) },
      uAurora: { value: new THREE.Color(theme.accent).lerp(new THREE.Color("#5dff9a"), 0.5) },
      uPlanet: { value: new THREE.Color("#ff9a6b") },
      uTime: { value: 0 },
    },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: SKY_FRAG,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);
  disposables.push(skyGeo, skyMat);
  scene.fog = new THREE.Fog(new THREE.Color(theme.sky.horizon).multiplyScalar(0.55), 110, 420);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < track.count; i++) {
    minX = Math.min(minX, track.x[i]!);
    maxX = Math.max(maxX, track.x[i]!);
    minZ = Math.min(minZ, track.z[i]!);
    maxZ = Math.max(maxZ, track.z[i]!);
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const span = Math.max(maxX - minX, maxZ - minZ);
  const radius = span * 1.6;

  const groundGeo = new THREE.CircleGeometry(radius, 64).rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({ color: theme.ground, roughness: 1 });
  if (opts.ground) {
    const tile = (radius * 2) / 9;
    const { map, normalMap, roughnessMap } = opts.ground;
    for (const t of [map, normalMap, roughnessMap]) t?.repeat.set(tile, tile);
    groundMat.map = map;
    if (normalMap) groundMat.normalMap = normalMap;
    if (roughnessMap) groundMat.roughnessMap = roughnessMap;
  }
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set(cx, -0.02, cz);
  ground.receiveShadow = true;
  scene.add(ground);
  disposables.push(groundGeo, groundMat);

  let seed = 1234;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wallOffset = track.halfWidth + track.shoulder + KART_RADIUS;
  const clear = (x: number, z: number, r: number) => Math.abs(project(track, x, z).offset) > wallOffset + 3 + r;

  // Placements regroupés par modèle, puis une InstancedMesh par pièce.
  const placements = new Map<string, THREE.Matrix4[]>();
  const place = (name: string, x: number, z: number, rotY: number, scale: number, y = 0) => {
    const list = placements.get(name) ?? [];
    list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(scale, scale, scale)));
    placements.set(name, list);
  };
  // Modèles Sketchfab à l'échelle d'origine arbitraire : posés au sol à une hauteur donnée (m).
  const placeFit = (name: string, x: number, z: number, rotY: number, height: number) => {
    const info = opts.props && partsOf(opts.props, name);
    if (!info) return;
    const scale = height / (info.box.max.y - info.box.min.y || 1);
    // Certains modèles ont leur origine loin de leur géométrie : on recentre leur emprise sur (x, z).
    const ox = ((info.box.min.x + info.box.max.x) / 2) * scale;
    const oz = ((info.box.min.z + info.box.max.z) / 2) * scale;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    place(name, x - (ox * cos + oz * sin), z - (oz * cos - ox * sin), rotY, scale, -info.box.min.y * scale);
  };

  if (opts.props) {
    // Falaises en anneau au-delà du circuit.
    const cliffs = ["terrain_tall", "terrain_tall_curved", "terrain_slope"];
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2 + rand() * 0.08;
      const r = span * (0.82 + rand() * 0.25);
      const s = 9 + rand() * 10;
      place(cliffs[Math.floor(rand() * cliffs.length)]!, cx + Math.cos(a) * r, cz + Math.sin(a) * r, rand() * Math.PI * 2, s, s * (rand() * 0.5 - 0.3));
    }

    // Quartiers de la colonie : modules en grille, pad d'atterrissage, éoliennes, panneaux solaires.
    const centers: [number, number][] = [];
    for (let tries = 0; centers.length < 8 && tries < 600; tries++) {
      const x = cx + (rand() - 0.5) * span * 1.25;
      const z = cz + (rand() - 0.5) * span * 1.25;
      if (!clear(x, z, 16) || centers.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 45)) continue;
      centers.push([x, z]);
    }
    const modules = ["basemodule_A", "basemodule_B", "basemodule_C", "basemodule_garage", "cargodepot_A", "cargodepot_B"];
    const cell = 2 * MODULE_SCALE;
    centers.forEach(([x, z], c) => {
      const rot = Math.floor(rand() * 4) * (Math.PI / 2);
      const cos = Math.cos(rot);
      const sin = Math.sin(rot);
      const at = (gx: number, gz: number) => [x + (gx * cos - gz * sin) * cell, z + (gx * sin + gz * cos) * cell] as const;
      for (let gx = -1; gx <= 1; gx++)
        for (let gz = 0; gz <= 1; gz++) {
          if (rand() < 0.2) continue;
          const [px, pz] = at(gx, gz);
          if (clear(px, pz, cell * 0.7)) place(modules[Math.floor(rand() * modules.length)]!, px, pz, rot, MODULE_SCALE);
        }
      const [lx, lz] = at(0, -1.4);
      if (c % 2 === 0 && clear(lx, lz, cell)) {
        place("landingpad_large", lx, lz, rot, MODULE_SCALE);
        place("lander_A", lx, lz, rot + rand(), MODULE_SCALE * 0.9, 0.5 * MODULE_SCALE);
      } else if (clear(lx, lz, cell)) {
        for (let k = -1; k <= 1; k++) {
          const [sx, sz] = at(k * 0.6, -1.3);
          place("solarpanel", sx, sz, rot, MODULE_SCALE);
        }
      }
      for (const [gx, gz, name] of [
        [2, 0.5, "windturbine_tall"],
        [-2, 1.2, "structure_tall"],
        [1.6, -0.9, "lights"],
        [-1.7, -0.6, "containers_A"],
        [2.1, 1.6, "spacetruck_large"],
        [-1.2, -1.1, "spacetruck"],
      ] as const) {
        const [px, pz] = at(gx, gz);
        if (clear(px, pz, 4)) place(name, px, pz, rot + (rand() - 0.5) * 0.6, MODULE_SCALE);
      }
    });

    // Une tour par quartier, en retrait des modules.
    for (const [x, z] of centers) {
      const a = rand() * Math.PI * 2;
      const tx = x + Math.cos(a) * cell * 2.2;
      const tz = z + Math.sin(a) * cell * 2.2;
      if (clear(tx, tz, 6)) placeFit("scifi_tower", tx, tz, rand() * Math.PI * 2, 26 + rand() * 10);
    }

    // Barrières laser alignées sur la piste, juste derrière les murs, côtés alternés.
    const barriers = opts.lite ? 16 : 28;
    for (let i = 0; i < barriers; i++) {
      const p = pointAt(track, (i / barriers) * track.length);
      const side = i % 2 === 0 ? 1 : -1;
      const off = wallOffset + 1.4;
      placeFit("scifi_laser_barrier", p.x - p.tz * off * side, p.z + p.tx * off * side, Math.atan2(-p.tz, p.tx), 1.8);
    }

    // Terminaux de part et d'autre de la ligne de départ.
    const start = pointAt(track, 0);
    for (const side of [1, -1]) {
      const off = wallOffset + 5;
      placeFit("scifi_terminal", start.x - start.tz * off * side, start.z + start.tx * off * side, Math.atan2(-start.tz, start.tx) + (side > 0 ? Math.PI : 0), 2.8);
    }

    // Hangars des stands, en retrait des terminaux, portes tournées vers la piste.
    for (const side of [1, -1]) {
      const along = 16 * side;
      const off = wallOffset + 13;
      const x = start.x + start.tx * along - start.tz * off * side;
      const z = start.z + start.tz * along + start.tx * off * side;
      placeFit("scifi_gate", x, z, Math.atan2(-start.tz, start.tx) + (side > 0 ? Math.PI : 0), 6.5);
    }

    // Éoliennes et rochers épars.
    for (let i = 0, n = 0; n < 14 && i < 400; i++) {
      const x = cx + (rand() - 0.5) * span * 1.5;
      const z = cz + (rand() - 0.5) * span * 1.5;
      if (!clear(x, z, 8)) continue;
      place("windturbine_tall", x, z, rand() * Math.PI * 2, MODULE_SCALE * (0.9 + rand() * 0.4));
      n++;
    }
    const rocks = ["rocks_A", "rocks_B", "rock_A"];
    for (let i = 0, n = 0; n < (opts.lite ? 70 : 150) && i < 3000; i++) {
      const x = cx + (rand() - 0.5) * span * 1.7;
      const z = cz + (rand() - 0.5) * span * 1.7;
      if (clear(x, z, 2)) {
        place(rocks[Math.floor(rand() * rocks.length)]!, x, z, rand() * Math.PI * 2, 2.5 + rand() * 5);
        n++;
      }
    }
  }

  // Piles du viaduc (City Kit Roads), à la hauteur du tablier.
  const pillarInfo = opts.props && partsOf(opts.props, "bridge-pillar-wide");
  if (pillarInfo)
    for (const p of bridgePillars(track)) {
      const dims = pillarInfo.box.getSize(new THREE.Vector3());
      const c = pillarInfo.box.getCenter(new THREE.Vector3());
      const list = placements.get("bridge-pillar-wide") ?? [];
      list.push(
        new THREE.Matrix4()
          .makeTranslation(p.x, 0, p.z)
          .multiply(new THREE.Matrix4().makeRotationY(p.heading))
          .multiply(new THREE.Matrix4().makeScale(2.2 / dims.x, p.height / dims.y, 2.2 / dims.z))
          .multiply(new THREE.Matrix4().makeTranslation(-c.x, -pillarInfo.box.min.y, -c.z)),
      );
      placements.set("bridge-pillar-wide", list);
    }

  const instanced: THREE.InstancedMesh[] = [];
  let trackside: Trackside | null = null;
  if (opts.props) {
    const radius2 = span * 1.6;
    trackside = dressTrackside({
      scene,
      track,
      lite: opts.lite,
      shadows: opts.shadows,
      neon: true,
      wallOffset,
      rand,
      free: (x, z, r) => Math.hypot(x - cx, z - cz) < radius2 - 10 && Math.abs(project(track, x, z).offset) > wallOffset + 0.6 + Math.max(r, 0),
      beside: (s, off) => {
        const p = pointAt(track, s);
        return { x: p.x - p.tz * off, z: p.z + p.tx * off, heading: Math.atan2(p.tx, p.tz) };
      },
      placeFit,
      placeMatrix: (name: string, matrix: THREE.Matrix4) => {
        const list = placements.get(name) ?? [];
        list.push(matrix);
        placements.set(name, list);
      },
      props: opts.props,
      instanced,
      disposables,
    });
  }
  // Décor statique regroupé par matériau : quelques draw calls pour la colonie et le bord de piste.
  if (opts.props) {
    const batch = batchPlacements(scene, opts.props, placements, {
      castShadow: (name) => opts.shadows && !name.startsWith("terrain") && !name.startsWith("rock"),
      material: (_name, material) => {
        if (!(material instanceof THREE.MeshStandardMaterial) || !(material.transparent && material.map)) return material;
        const m = material.clone();
        m.transparent = false;
        m.alphaTest = 0.5;
        m.side = THREE.DoubleSide;
        disposables.push(m);
        return m;
      },
    });
    disposables.push(batch);
  }

  if (!opts.props) {
    // Repli sans modèles : collines low-poly.
    const hillGeo = new THREE.ConeGeometry(1, 1, 7);
    const hillMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.ground).multiplyScalar(0.6), roughness: 1, flatShading: true });
    const hills = new THREE.InstancedMesh(hillGeo, hillMat, 28);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + rand() * 0.2;
      const r = span * (1.05 + rand() * 0.35);
      const h = 25 + rand() * 45;
      const w = 40 + rand() * 50;
      m.compose(new THREE.Vector3(cx + Math.cos(a) * r, h / 2 - 1, cz + Math.sin(a) * r), q, new THREE.Vector3(w, h, w));
      hills.setMatrixAt(i, m);
    }
    scene.add(hills);
    instanced.push(hills);
    disposables.push(hillGeo, hillMat);
  }

  // Drones caméra qui survolent la piste, à hauteur de tribune.
  const camDrones = opts.props && partsOf(opts.props, "quad_drone");
  const droneCount = opts.lite ? 4 : 7;
  const droneMeshes: THREE.InstancedMesh[] = [];
  const droneFit = new THREE.Matrix4();
  if (camDrones) {
    const dims = camDrones.box.getSize(new THREE.Vector3());
    const scale = 1.8 / (Math.max(dims.x, dims.z) || 1);
    const c = camDrones.box.getCenter(new THREE.Vector3());
    droneFit.makeScale(scale, scale, scale).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    for (const part of camDrones.parts) {
      const inst = new THREE.InstancedMesh(part.geometry, part.material, droneCount);
      inst.castShadow = opts.shadows;
      inst.frustumCulled = false;
      inst.userData.local = droneFit.clone().multiply(part.local);
      scene.add(inst);
      droneMeshes.push(inst);
      instanced.push(inst);
    }
  }
  const dm = new THREE.Matrix4();
  const dtmp = new THREE.Matrix4();
  const dq = new THREE.Quaternion();
  const dp = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  const hemi = new THREE.HemisphereLight("#a9b6ff", "#7a4a36", 1.6);
  const moon = new THREE.DirectionalLight("#eef1ff", 2.8);
  moon.castShadow = opts.shadows;
  moon.shadow.mapSize.set(2048, 2048);
  const cam = moon.shadow.camera;
  cam.left = cam.bottom = -40;
  cam.right = cam.top = 40;
  cam.near = 1;
  cam.far = 160;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.04;
  scene.add(hemi, moon, moon.target);
  const moonOffset = new THREE.Vector3(40, 70, -30);

  return {
    update(time, focus) {
      // L'ombre suit le joueur : une carte de 80 m suffit autour de lui.
      moon.position.copy(focus).add(moonOffset);
      moon.target.position.copy(focus);
      sky.position.copy(focus);
      skyMat.uniforms.uTime!.value = time;
      trackside?.update(time);
      if (droneMeshes.length) {
        for (let d = 0; d < droneCount; d++) {
          // Chaque drone balaie un tronçon de piste en va-et-vient, légèrement décalé sur le côté.
          const base = (d / droneCount) * track.length;
          const p = pointAt(track, base + Math.sin(time * 0.25 + d) * 18);
          const off = (d % 2 === 0 ? 1 : -1) * (track.halfWidth + 1.5);
          dp.set(p.x - p.tz * off, 7.5 + Math.sin(time * 1.7 + d * 2) * 0.5, p.z + p.tx * off);
          dq.setFromAxisAngle(yAxis, Math.atan2(p.tx, p.tz) + Math.sin(time * 0.6 + d) * 0.4);
          dm.compose(dp, dq, one);
          for (const inst of droneMeshes) inst.setMatrixAt(d, dtmp.multiplyMatrices(dm, inst.userData.local as THREE.Matrix4));
        }
        for (const inst of droneMeshes) inst.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
      for (const i of instanced) i.dispose();
      moon.dispose();
      hemi.dispose();
    },
  };
}
