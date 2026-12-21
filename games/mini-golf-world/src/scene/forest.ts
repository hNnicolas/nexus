import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { CourseDef } from "../course";
import { freeArea, mulberry32 } from "./decor";
import { ISLAND_CENTER, SHORE_RADIUS, islandHeight } from "./environment";

export interface ProceduralDecor {
  update(time: number): void;
  dispose(): void;
}

const FIREFLY_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
attribute float aPhase;
varying float vGlow;
void main() {
  vec3 p = position;
  p.x += sin(uTime * 0.6 + aPhase * 6.0) * 0.35;
  p.y += sin(uTime * 0.9 + aPhase * 11.0) * 0.25;
  p.z += cos(uTime * 0.5 + aPhase * 8.0) * 0.35;
  vGlow = 0.725 + 0.275 * sin(uTime * 2.2 + aPhase * 30.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = 90.0 * uPixelRatio / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FIREFLY_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vGlow;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d);
  gl_FragColor = vec4(uColor * (0.6 + a), a * a * vGlow);
}`;

/** Sapin stylisé : trois étages de cônes fusionnés, un seul draw call pour toute la forêt. */
function pineGeometry() {
  const tiers = [
    { r: 1, h: 1.5, y: 1.3 },
    { r: 0.78, h: 1.25, y: 2.2 },
    { r: 0.52, h: 1, y: 3 },
  ].map(({ r, h, y }) => new THREE.ConeGeometry(r, h, 7, 1).translate(0, y, 0));
  const foliage = mergeGeometries(tiers)!;
  tiers.forEach((g) => g.dispose());
  const trunk = new THREE.CylinderGeometry(0.12, 0.17, 1, 6).translate(0, 0.5, 0);
  return { foliage, trunk };
}

function mushroomGeometry() {
  const stem = new THREE.CylinderGeometry(0.05, 0.07, 0.22, 6).translate(0, 0.11, 0);
  const cap = new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.7, 1).translate(0, 0.2, 0);
  return { stem, cap };
}

export function createForestDecor(scene: THREE.Scene, course: CourseDef, opts: { pixelRatio: number; reducedMotion: boolean }): ProceduralDecor {
  const nearFree = freeArea(course, 0.8);
  const farFree = freeArea(course, 2.4);
  const rand = mulberry32(4242);
  const disposables: { dispose(): void }[] = [];
  const group = new THREE.Group();
  group.name = "forest";
  scene.add(group);

  const sample = (inner: number, outerFromShore: number, count: number, minGap: number, isFree: (x: number, z: number) => boolean) => {
    const points: [number, number][] = [];
    for (let guard = 0; points.length < count && guard < count * 60; guard++) {
      const angle = rand() * Math.PI * 2;
      const outer = SHORE_RADIUS + outerFromShore;
      const r = inner + Math.sqrt(rand()) * (outer - inner);
      const x = ISLAND_CENTER.x + Math.cos(angle) * r;
      const z = ISLAND_CENTER.y + Math.sin(angle) * r;
      if (isFree(x, z) && points.every(([px, pz]) => Math.hypot(px - x, pz - z) > minGap)) points.push([x, z]);
    }
    return points;
  };

  const dummy = new THREE.Object3D();
  const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material, transforms: THREE.Matrix4[], shadows: boolean) => {
    const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
    transforms.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    group.add(mesh);
    disposables.push(geometry, material);
    return mesh;
  };

  // Marge large : un feuillage ne doit ni déborder sur une piste ni masquer la caméra de visée.
  const pines = sample(7.5, -0.8, 28, 1.6, farFree).map(([x, z]) => {
    dummy.position.set(x, islandHeight(x, z) - 0.05, z);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.setScalar(0.8 + rand() * 0.6);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });
  const pine = pineGeometry();
  instanced(pine.foliage, new THREE.MeshStandardMaterial({ color: "#1f4d3f", roughness: 0.9, flatShading: true }), pines, true);
  instanced(pine.trunk, new THREE.MeshStandardMaterial({ color: "#4a3426", roughness: 1 }), pines, true);

  const shrooms = sample(2, -1.5, 34, 0.35, nearFree).map(([x, z]) => {
    dummy.position.set(x, islandHeight(x, z) - 0.02, z);
    dummy.rotation.set((rand() - 0.5) * 0.3, rand() * Math.PI * 2, (rand() - 0.5) * 0.3);
    dummy.scale.setScalar(0.7 + rand() * 1.3);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  });
  const shroom = mushroomGeometry();
  instanced(shroom.stem, new THREE.MeshStandardMaterial({ color: "#d9d2c3", roughness: 0.8 }), shrooms, false);
  const caps = instanced(
    shroom.cap,
    // Non éclairé : la couleur d'instance donne directement la lueur, sans calcul de lumière.
    new THREE.MeshBasicMaterial({ color: "#ffffff" }),
    shrooms,
    false,
  );
  const palette = [new THREE.Color("#69d9e8"), new THREE.Color("#9a75ff"), new THREE.Color("#7cf0c4")];
  shrooms.forEach((_, i) => caps.setColorAt(i, palette[i % palette.length]!));

  const flies = 90;
  const positions = new Float32Array(flies * 3);
  const phases = new Float32Array(flies);
  for (let i = 0; i < flies; i++) {
    const angle = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * (SHORE_RADIUS - 1);
    const x = ISLAND_CENTER.x + Math.cos(angle) * r;
    const z = ISLAND_CENTER.y + Math.sin(angle) * r;
    positions.set([x, islandHeight(x, z) + 0.6 + rand() * 2.4, z], i * 3);
    phases[i] = rand();
  }
  const flyGeo = new THREE.BufferGeometry();
  flyGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  flyGeo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  const flyMat = new THREE.ShaderMaterial({
    vertexShader: FIREFLY_VERTEX,
    fragmentShader: FIREFLY_FRAGMENT,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: opts.pixelRatio },
      uColor: { value: new THREE.Color("#ffe9a3") },
    },
  });
  const fireflies = new THREE.Points(flyGeo, flyMat);
  fireflies.frustumCulled = false;
  group.add(fireflies);
  disposables.push(flyGeo, flyMat);

  return {
    update(time) {
      if (!opts.reducedMotion) flyMat.uniforms.uTime!.value = time;
    },
    dispose() {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
