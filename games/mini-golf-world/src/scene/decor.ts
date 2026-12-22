import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { holeBounds, type CourseDef } from "../course";
import { ISLAND_CENTER, SHORE_RADIUS, islandHeight } from "./environment";
import type { DecorSpec, Theme } from "./themes";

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

/** Extrait les maillages d'un glTF avec leur transformation monde, recentrés sur l'axe vertical, pour les instancier. */
function collectMeshes(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const parts: Part[] = [];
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
  // Un nœud extrait d'un pack garde son décalage dans la scène d'origine : on le ramène à l'origine.
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  for (const p of parts) p.geometry.translate(-cx, 0, -cz);
  box.translate(new THREE.Vector3(-cx, 0, -cz));
  return { parts: mergeByMaterial(parts), box };
}

type Part = { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] };

/** Un InstancedMesh par matériau plutôt que par maillage : une voiture et ses roues ne coûtent qu'un draw call. */
function mergeByMaterial(parts: Part[]): Part[] {
  const groups = new Map<THREE.Material | THREE.Material[], THREE.BufferGeometry[]>();
  for (const p of parts) groups.set(p.material, [...(groups.get(p.material) ?? []), p.geometry]);
  return [...groups].flatMap(([material, geometries]) => {
    if (geometries.length === 1 || Array.isArray(material)) return geometries.map((geometry) => ({ geometry, material }));
    const merged = mergeGeometries(geometries);
    if (!merged) return geometries.map((geometry) => ({ geometry, material }));
    for (const g of geometries) g.dispose();
    return [{ geometry: merged, material }];
  });
}

/** Rochers repeints ; feuillages : découpe alpha plutôt que transparence (pas de tri par instance) ; cristaux : lueur émissive. */
function decorMaterial(spec: DecorSpec, material: THREE.Material | THREE.Material[]) {
  if (Array.isArray(material) || !(material instanceof THREE.MeshStandardMaterial)) return material;
  if (spec.recolor) {
    const plain = material.clone();
    plain.map = null;
    plain.color.set(spec.recolor);
    plain.roughness = 0.95;
    return plain;
  }
  if (spec.emissive) {
    const glow = material.clone();
    glow.emissive.set(spec.emissive);
    glow.emissiveIntensity = 0.7;
    return glow;
  }
  if (spec.file.startsWith("vegetation/") && material.transparent && material.map) {
    const cut = material.clone();
    cut.transparent = false;
    cut.alphaTest = 0.5;
    cut.depthWrite = true;
    return cut;
  }
  return material;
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
  // Plusieurs entrées peuvent puiser dans le même pack : un seul téléchargement et un seul décodage.
  const files = new Map<string, Promise<GLTF>>();
  const load = (file: string) => {
    let pending = files.get(file);
    if (!pending) files.set(file, (pending = loader.loadAsync(`${base}/${file}`)));
    return pending;
  };

  // Placement dans l'ordre des entrées, une fois tout reçu : le décor ne dépend pas de l'ordre réseau.
  const loads = theme.decor.map((spec) =>
    load(spec.file).catch((error: unknown) => {
      console.warn(`Décor ${spec.file} indisponible`, error);
      return null;
    }),
  );
  // Emprises des objets solides déjà posés, pour qu'une voiture ne traverse pas une benne.
  const solids: { x: number; z: number; r: number }[] = [];
  void Promise.all(loads).then((gltfs) =>
    theme.decor.forEach((spec, specIndex) => {
      const gltf = gltfs[specIndex];
      if (!gltf) return;
      const source = spec.node ? gltf.scene.getObjectByName(spec.node) : gltf.scene;
      if (!source) return;
      const { parts, box } = collectMeshes(source);
      const free = spec.margin === undefined ? isFree : freeArea(course, spec.margin);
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
        if (!free(x, z)) continue;
        const [lo, hi] = spec.size ?? spec.scale ?? [1, 1];
        const pick = lo + rand() * (hi - lo);
        const s = spec.size ? pick / maxDim : pick;
        const footprint = (Math.max(size.x, size.z) * s) / 2;
        const solid = !spec.file.startsWith("vegetation/");
        if (solid && solids.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + footprint)) continue;
        if (solid) solids.push({ x, z, r: footprint });
        dummy.position.set(x, islandHeight(x, z) - box.min.y * s - (spec.sink ?? 0) * size.y * s, z);
        const spin = rand();
        dummy.rotation.set(0, spec.tangent ? -angle + (spin < 0.5 ? 0 : Math.PI) : spin * Math.PI * 2, 0);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }
      for (const part of parts) {
        // Ampoules des lampadaires : non éclairées, elles portent la lumière et passent dans le bloom.
        const lamp = spec.lampMaterial && !Array.isArray(part.material) && part.material.name === spec.lampMaterial;
        const material = lamp ? new THREE.MeshBasicMaterial({ color: "#ffe2b8", toneMapped: false }) : decorMaterial(spec, part.material);
        if (material !== part.material) onDispose(material as THREE.Material);
        const inst = new THREE.InstancedMesh(part.geometry, material, matrices.length);
        matrices.forEach((m, i) => inst.setMatrixAt(i, m));
        // Les plantes basses ne portent pas d'ombre lisible : autant d'économisé sur la passe d'ombre.
        inst.castShadow = !lamp && (spec.shadow === false ? false : spec.shadow ? !lowPower : (!spec.file.startsWith("vegetation/") && !spec.file.includes("branches")));
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        inst.name = lamp ? "lamp-head" : spec.file;
        scene.add(inst);
        onDispose(part.geometry);
      }
    }),
  );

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
