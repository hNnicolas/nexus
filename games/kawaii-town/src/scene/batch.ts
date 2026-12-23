import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const CHUNK = 16;
const INSTANCE_CHUNK = 32;
const MIN_INSTANCES = 3;

/** Copie d'une géométrie aux attributs en Float32 : les attributs quantifiés (meshopt) ne supportent pas une transformation monde. */
function toFloat(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(geo.attributes)) {
    const a = attr as THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
    const n = a.count * a.itemSize;
    let data: Float32Array;
    if (a instanceof THREE.InterleavedBufferAttribute) {
      data = new Float32Array(n);
      for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = a.getComponent(i, k);
    } else if (a.array instanceof Float32Array) data = a.array.slice(0, n);
    else {
      data = Float32Array.from(a.array.subarray(0, n) as ArrayLike<number>);
      if (a.normalized) {
        const max = a.array instanceof Int8Array ? 127 : a.array instanceof Uint8Array ? 255 : a.array instanceof Int16Array ? 32767 : 65535;
        for (let i = 0; i < n; i++) data[i] = Math.max(-1, data[i]! / max);
      }
    }
    out.setAttribute(name, new THREE.BufferAttribute(data, a.itemSize));
  }
  if (geo.index) out.setIndex(new THREE.BufferAttribute(geo.index.array.slice(), 1));
  return out;
}

const signature = (geo: THREE.BufferGeometry) =>
  Object.keys(geo.attributes)
    .sort()
    .map((n) => `${n}${geo.attributes[n]!.itemSize}`)
    .join(",") + (geo.index ? "|i" : "");

/**
 * Regroupe le décor statique pour réduire les appels de dessin (et autant dans la carte d'ombre) :
 * une même géométrie avec un même matériau, répétée, devient un InstancedMesh ; le reste est fusionné par matériau et par carré de 48 m,
 * pour que le frustum culling garde son effet (les instances aussi, par carré de 48 m). Les objets marqués `dynamic`, les plans « blocker » et les maillages multi-matériaux restent tels quels.
 */
export function batchStatic(root: THREE.Object3D, keep: <T extends { dispose(): void }>(d: T) => T) {
  root.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (o.userData.dynamic || !o.visible) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && !(o instanceof THREE.SkinnedMesh) && !Array.isArray(o.material) && !o.userData.blocker) meshes.push(o);
    for (const c of o.children) walk(c);
  };
  walk(root);
  const before = meshes.length;

  const byPair = new Map<string, THREE.Mesh[]>();
  const cell = (m: THREE.Mesh, size: number) => {
    const c = new THREE.Box3().setFromObject(m).getCenter(new THREE.Vector3());
    return `${Math.floor(c.x / size)}:${Math.floor(c.z / size)}`;
  };
  for (const m of meshes) {
    const key = `${m.geometry.uuid}:${(m.material as THREE.Material).uuid}:${m.castShadow}:${cell(m, INSTANCE_CHUNK)}`;
    byPair.set(key, [...(byPair.get(key) ?? []), m]);
  }
  const rest: THREE.Mesh[] = [];
  const out = new THREE.Group();
  let after = 0;
  for (const list of byPair.values()) {
    if (list.length < MIN_INSTANCES) {
      rest.push(...list);
      continue;
    }
    const first = list[0]!;
    const inst = new THREE.InstancedMesh(first.geometry, first.material, list.length);
    list.forEach((m, i) => inst.setMatrixAt(i, m.matrixWorld));
    inst.castShadow = first.castShadow;
    inst.receiveShadow = first.receiveShadow;
    inst.computeBoundingSphere();
    keep(inst);
    out.add(inst);
    after++;
    for (const m of list) m.removeFromParent();
  }

  const groups = new Map<string, THREE.Mesh[]>();
  for (const m of rest) {
    const key = `${(m.material as THREE.Material).uuid}:${signature(m.geometry)}:${m.castShadow}:${cell(m, CHUNK)}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const used = new Set<THREE.BufferGeometry>();
  for (const list of groups.values()) {
    if (list.length === 1) {
      after++;
      continue;
    }
    const geos = list.map((m) => toFloat(m.geometry).applyMatrix4(m.matrixWorld));
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    if (!merged) {
      after += list.length;
      continue;
    }
    const first = list[0]!;
    const mesh = new THREE.Mesh(keep(merged), first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    out.add(mesh);
    after++;
    for (const m of list) {
      used.add(m.geometry);
      m.removeFromParent();
    }
  }
  // Les géométries d'origine fusionnées ne servent plus (elles ont été envoyées au GPU pour la grille praticable).
  root.add(out);
  const alive = new Set<THREE.BufferGeometry>();
  root.traverse((o) => o instanceof THREE.Mesh && alive.add(o.geometry));
  for (const g of used) if (!alive.has(g)) g.dispose();
  return { before, after };
}
