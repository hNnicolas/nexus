import * as THREE from "three";
import { project, type TrackGeometry } from "../track";

export interface World {
  update(time: number, focus: THREE.Vector3): void;
  dispose(): void;
}

/** Ciel en dégradé, sol, collines lointaines et arbres instanciés hors de la piste. */
export function buildWorld(scene: THREE.Scene, track: TrackGeometry, opts: { shadows: boolean }): World {
  const { theme } = track.def;
  const disposables: { dispose(): void }[] = [];

  const skyGeo = new THREE.SphereGeometry(400, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTop: { value: new THREE.Color(theme.sky.top) }, uHorizon: { value: new THREE.Color(theme.sky.horizon) } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader:
      "uniform vec3 uTop; uniform vec3 uHorizon; varying vec3 vDir; void main(){ float h = clamp(vDir.y * 1.6, 0.0, 1.0); gl_FragColor = vec4(mix(uHorizon, uTop, pow(h, 0.7)), 1.0); }",
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -1;
  scene.add(sky);
  disposables.push(skyGeo, skyMat);
  scene.fog = new THREE.Fog(new THREE.Color(theme.sky.horizon).lerp(new THREE.Color(theme.ground), 0.3), 120, 360);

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

  const groundGeo = new THREE.CircleGeometry(span * 1.6, 48).rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({ color: theme.ground, roughness: 1 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set(cx, -0.02, cz);
  ground.receiveShadow = true;
  scene.add(ground);
  disposables.push(groundGeo, groundMat);

  let seed = 1234;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const hillGeo = new THREE.ConeGeometry(1, 1, 7);
  const hillMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.ground).multiplyScalar(0.7), roughness: 1, flatShading: true });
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
  disposables.push(hillGeo, hillMat);

  // Arbres : cônes empilés, placés à au moins 5 m au-delà des barrières.
  const clearance = track.halfWidth + track.shoulder + 5;
  const spots: THREE.Vector3[] = [];
  for (let tries = 0; spots.length < 260 && tries < 4000; tries++) {
    const x = cx + (rand() - 0.5) * span * 1.5;
    const z = cz + (rand() - 0.5) * span * 1.5;
    if (Math.abs(project(track, x, z).offset) > clearance) spots.push(new THREE.Vector3(x, 0, z));
  }
  const foliageGeo = new THREE.ConeGeometry(1.6, 4.2, 7).translate(0, 3.4, 0);
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.3, 1.4, 6).translate(0, 0.7, 0);
  const foliageMat = new THREE.MeshStandardMaterial({ color: "#2f5d3a", roughness: 0.9, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: "#5a3d2b", roughness: 1 });
  const foliage = new THREE.InstancedMesh(foliageGeo, foliageMat, spots.length);
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
  spots.forEach((p, i) => {
    const s = 0.8 + rand() * 0.8;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * Math.PI);
    m.compose(p, q, new THREE.Vector3(s, s * (0.9 + rand() * 0.4), s));
    foliage.setMatrixAt(i, m);
    trunks.setMatrixAt(i, m);
  });
  foliage.castShadow = opts.shadows;
  scene.add(foliage, trunks);
  disposables.push(foliageGeo, trunkGeo, foliageMat, trunkMat);

  const hemi = new THREE.HemisphereLight(theme.sky.top, theme.ground, 1.2);
  const sun = new THREE.DirectionalLight(theme.sky.horizon, 2.2);
  sun.castShadow = opts.shadows;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = cam.bottom = -40;
  cam.right = cam.top = 40;
  cam.near = 1;
  cam.far = 160;
  sun.shadow.bias = -0.0005;
  scene.add(hemi, sun, sun.target);
  const sunOffset = new THREE.Vector3(-40, 70, -30);

  return {
    update(_time, focus) {
      // L'ombre suit le joueur : une carte de 80 m suffit autour de lui.
      sun.position.copy(focus).add(sunOffset);
      sun.target.position.copy(focus);
      sky.position.copy(focus);
    },
    dispose() {
      for (const d of disposables) d.dispose();
      hills.dispose();
      foliage.dispose();
      trunks.dispose();
    },
  };
}
