import * as THREE from "three";
import type { CourseDef } from "../course";
import { freeArea, mulberry32 } from "./decor";
import { ISLAND_CENTER, SHORE_RADIUS, islandHeight } from "./environment";
import type { ProceduralDecor } from "./forest";

const TOWER_VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vScale;
flat varying float vSeed;
void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vLocal = position * vScale;
  vNormal = normal;
  vSeed = float(gl_InstanceID);
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const TOWER_FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform vec3 uBody;
uniform vec3 uWarm;
uniform vec3 uCool;
uniform vec3 uPink;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vScale;
flat varying float vSeed;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
void main() {
  vec3 color = uBody;
  if (abs(vNormal.y) < 0.5) {
    // Grille de fenêtres en mètres sur chaque façade ; une partie s'allume ou s'éteint lentement.
    float u = abs(vNormal.x) > 0.5 ? vLocal.z : vLocal.x;
    vec2 cell = floor(vec2(u / 1.6, vLocal.y / 2.2));
    vec2 f = fract(vec2(u / 1.6, vLocal.y / 2.2));
    float frame = step(0.18, f.x) * step(f.x, 0.82) * step(0.25, f.y) * step(f.y, 0.8);
    float r = hash(cell + vSeed * 17.0);
    float on = step(0.52, fract(r + floor(uTime * 0.05 + r * 7.0) * 0.13));
    float band = step(vLocal.y, vScale.y - 1.0);
    vec3 tone = r < 0.6 ? uWarm : (r < 0.85 ? uCool : uPink);
    color += tone * frame * on * band * (0.25 + 0.35 * r);
  }
  gl_FragColor = vec4(color, 1.0);
  #include <fog_fragment>
}`;

/** Ville de l'autre côté de la baie et lampadaires autour des pistes : trois draw calls au total. */
export function createCityDecor(scene: THREE.Scene, course: CourseDef, opts: { reducedMotion: boolean }): ProceduralDecor {
  const rand = mulberry32(9001);
  const group = new THREE.Group();
  group.name = "city";
  scene.add(group);
  const disposables: { dispose(): void }[] = [];
  const dummy = new THREE.Object3D();

  const towers: THREE.Matrix4[] = [];
  for (let i = 0; i < 160; i++) {
    const angle = rand() * Math.PI * 2;
    const r = 62 + rand() * 50;
    const w = 3 + rand() * 6;
    const d = 3 + rand() * 6;
    const h = 10 + Math.pow(rand(), 1.8) * 34;
    dummy.position.set(ISLAND_CENTER.x + Math.cos(angle) * r, -0.6, ISLAND_CENTER.y + Math.sin(angle) * r);
    dummy.rotation.set(0, rand() * Math.PI, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    towers.push(dummy.matrix.clone());
  }
  const towerGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const towerMat = new THREE.ShaderMaterial({
    vertexShader: TOWER_VERTEX,
    fragmentShader: TOWER_FRAGMENT,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uBody: { value: new THREE.Color("#0b0c18") },
        uWarm: { value: new THREE.Color("#ffc46b") },
        uCool: { value: new THREE.Color("#5fd8ff") },
        uPink: { value: new THREE.Color("#ff5fc8") },
      },
    ]),
  });
  const towerMesh = new THREE.InstancedMesh(towerGeo, towerMat, towers.length);
  towers.forEach((m, i) => towerMesh.setMatrixAt(i, m));
  towerMesh.computeBoundingSphere();
  group.add(towerMesh);
  disposables.push(towerGeo, towerMat);

  const isFree = freeArea(course, 1.4);
  const lamps: THREE.Matrix4[] = [];
  for (let guard = 0; lamps.length < 22 && guard < 2000; guard++) {
    const angle = rand() * Math.PI * 2;
    const r = 3 + Math.sqrt(rand()) * (SHORE_RADIUS - 4);
    const x = ISLAND_CENTER.x + Math.cos(angle) * r;
    const z = ISLAND_CENTER.y + Math.sin(angle) * r;
    if (!isFree(x, z) || lamps.some((m) => Math.hypot(m.elements[12]! - x, m.elements[14]! - z) < 2.5)) continue;
    dummy.position.set(x, islandHeight(x, z), z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lamps.push(dummy.matrix.clone());
  }
  const poleGeo = new THREE.CylinderGeometry(0.05, 0.07, 2.4, 6).translate(0, 1.2, 0);
  const poleMat = new THREE.MeshStandardMaterial({ color: "#2a2d3d", roughness: 0.4, metalness: 0.6 });
  const headGeo = new THREE.SphereGeometry(0.16, 12, 8).translate(0, 2.45, 0);
  const headMat = new THREE.MeshBasicMaterial({ color: "#ffe2b8", toneMapped: false });
  for (const [geo, mat, shadows] of [
    [poleGeo, poleMat, true],
    [headGeo, headMat, false],
  ] as const) {
    const mesh = new THREE.InstancedMesh(geo, mat, lamps.length);
    lamps.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = shadows;
    if (!shadows) mesh.name = "lamp-head";
    mesh.computeBoundingSphere();
    group.add(mesh);
    disposables.push(geo, mat);
  }

  return {
    update(time) {
      if (!opts.reducedMotion) towerMat.uniforms.uTime!.value = time;
    },
    dispose() {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
