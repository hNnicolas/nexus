import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { holeBounds, type CourseDef } from "../course";
import { ISLAND_CENTER, SHORE_RADIUS, islandHeight } from "./environment";
import type { Theme } from "./themes";

export function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Les attributs quantifiés (KHR_mesh_quantization) doivent repasser en float avant d'être transformés. */
function dequantize(geometry: THREE.BufferGeometry) {
  for (const name of ["position", "normal", "tangent"]) {
    const attr = geometry.getAttribute(name);
    if (!attr || (attr.array instanceof Float32Array && !attr.normalized)) continue;
    const out = new Float32Array(attr.count * attr.itemSize);
    for (let i = 0; i < attr.count; i++)
      for (let k = 0; k < attr.itemSize; k++) out[i * attr.itemSize + k] = attr.getComponent(i, k);
    geometry.setAttribute(name, new THREE.BufferAttribute(out, attr.itemSize));
  }
  return geometry;
}

/** Extrait les maillages d'un glTF avec leur transformation monde, pour les instancier. */
function collectMeshes(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const parts: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[] = [];
  root.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const mesh = o as THREE.Mesh;
      const geometry = dequantize(mesh.geometry.clone()).applyMatrix4(mesh.matrixWorld);
      parts.push({ geometry, material: mesh.material });
    }
  });
  const box = new THREE.Box3();
  for (const p of parts) {
    p.geometry.computeBoundingBox();
    box.union(p.geometry.boundingBox!);
  }
  return { parts, box };
}

/** Vrai hors des pistes (marge comprise) : le décor ne doit jamais gêner la balle ni la caméra. */
export function freeArea(course: CourseDef, margin = 0.9) {
  const blocked = course.holes.map((h) => {
    const b = holeBounds(h);
    return { min: [b.min[0] - margin, b.min[1] - margin], max: [b.max[0] + margin, b.max[1] + margin] };
  });
  return (x: number, z: number) => !blocked.some((b) => x > b.min[0]! && x < b.max[0]! && z > b.min[1]! && z < b.max[1]!);
}

export function createGltfLoader(manager: THREE.LoadingManager): GLTFLoader {
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
}

export function loadDecor(
  loader: GLTFLoader,
  base: string,
  course: CourseDef,
  theme: Theme,
  scene: THREE.Scene,
  onDispose: (d: { dispose(): void }) => void,
  lowPower = false,
) {
  const isFree = freeArea(course);

  theme.decor.forEach((spec, specIndex) => {
    loader.load(`${base}/${spec.file}`, (gltf) => {
      const { parts, box } = collectMeshes(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const rand = mulberry32(1337 + specIndex * 97);
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      let guard = 0;
      // Sur mobile, 60 % des instances : les mêmes emplacements, tirés dans le même ordre.
      const count = lowPower ? Math.ceil(spec.count * 0.6) : spec.count;
      while (matrices.length < count && guard++ < spec.count * 40) {
        const angle = rand() * Math.PI * 2;
        const outer = SHORE_RADIUS + spec.ring[1];
        const r = spec.ring[0] + Math.sqrt(rand()) * (outer - spec.ring[0]);
        const x = ISLAND_CENTER.x + Math.cos(angle) * r;
        const z = ISLAND_CENTER.y + Math.sin(angle) * r;
        if (!isFree(x, z)) continue;
        const [lo, hi] = spec.size ?? spec.scale ?? [1, 1];
        const pick = lo + rand() * (hi - lo);
        const s = spec.size ? pick / maxDim : pick;
        dummy.position.set(x, islandHeight(x, z) - box.min.y * s - (spec.sink ?? 0) * size.y * s, z);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      for (const part of parts) {
        const inst = new THREE.InstancedMesh(part.geometry, part.material, matrices.length);
        matrices.forEach((m, i) => inst.setMatrixAt(i, m));
        // Les plantes basses ne portent pas d'ombre lisible : autant d'économisé sur la passe d'ombre.
        inst.castShadow = !spec.file.startsWith("vegetation/") && !spec.file.includes("branches");
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        inst.name = spec.file;
        scene.add(inst);
        onDispose(part.geometry);
      }
    });
  });

  if (!theme.bench) return;
  loader.load(`${base}/props/painted_wooden_bench.glb`, (gltf) => {
    const bench = gltf.scene;
    const hole = course.holes[0]!;
    const x = hole.origin[0] - 2.6;
    const z = hole.origin[1] + 4.5;
    bench.position.set(x, islandHeight(x, z), z);
    bench.rotation.y = Math.PI / 2;
    bench.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
    });
    bench.name = "bench";
    scene.add(bench);
  });
}
