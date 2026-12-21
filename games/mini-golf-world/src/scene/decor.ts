import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { holeBounds, type CourseDef } from "../course";
import { ISLAND_CENTER, SHORE_RADIUS, islandHeight } from "./environment";

interface DecorSpec {
  file: string;
  count: number;
  /** Les scans Poly Haven sont à l'échelle réelle : "scale" la module, "size" impose une dimension (m). */
  scale?: [number, number];
  size?: [number, number];
  ring: [number, number];
  sink?: number;
}

const SPECS: DecorSpec[] = [
  { file: "props/rock_07.glb", count: 10, size: [0.8, 1.8], ring: [9, SHORE_RADIUS + 0.4], sink: 0.18 },
  { file: "props/rock_09.glb", count: 8, size: [0.5, 1.2], ring: [6, SHORE_RADIUS - 1], sink: 0.12 },
  { file: "vegetation/fern_02.glb", count: 14, scale: [0.8, 1.25], ring: [3, SHORE_RADIUS - 2] },
  { file: "vegetation/flower_gazania.glb", count: 8, scale: [0.9, 1.2], ring: [2, SHORE_RADIUS - 2.5] },
];

function mulberry32(seed: number) {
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

export function createGltfLoader(manager: THREE.LoadingManager): GLTFLoader {
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
}

export function loadDecor(
  loader: GLTFLoader,
  base: string,
  course: CourseDef,
  scene: THREE.Scene,
  onDispose: (d: { dispose(): void }) => void,
) {
  const blocked = course.holes.map((h) => {
    const b = holeBounds(h);
    return { min: [b.min[0] - 0.9, b.min[1] - 0.9], max: [b.max[0] + 0.9, b.max[1] + 0.9] };
  });
  const isFree = (x: number, z: number) =>
    !blocked.some((b) => x > b.min[0]! && x < b.max[0]! && z > b.min[1]! && z < b.max[1]!);

  SPECS.forEach((spec, specIndex) => {
    loader.load(`${base}/${spec.file}`, (gltf) => {
      const { parts, box } = collectMeshes(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z) || 1;
      const rand = mulberry32(1337 + specIndex * 97);
      const matrices: THREE.Matrix4[] = [];
      const dummy = new THREE.Object3D();
      let guard = 0;
      while (matrices.length < spec.count && guard++ < spec.count * 40) {
        const angle = rand() * Math.PI * 2;
        const r = spec.ring[0] + Math.sqrt(rand()) * (spec.ring[1] - spec.ring[0]);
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
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        inst.name = spec.file;
        scene.add(inst);
        onDispose(part.geometry);
      }
    });
  });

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
