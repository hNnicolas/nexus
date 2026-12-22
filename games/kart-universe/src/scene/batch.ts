import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { partsOf } from "./parts";

/** Copie en float : les attributs quantifiés (meshopt) seraient écrêtés par une transformation. */
function floatAttribute(attr: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, itemSize: number): THREE.BufferAttribute {
  const out = new Float32Array(attr.count * itemSize);
  for (let i = 0; i < attr.count; i++) for (let k = 0; k < itemSize; k++) out[i * itemSize + k] = attr.getComponent(i, k);
  return new THREE.BufferAttribute(out, itemSize);
}

/**
 * Décor statique : toutes les copies de tous les modèles qui partagent un matériau deviennent un seul maillage.
 * Quelques draw calls au lieu d'un par pièce de modèle, au prix de la mémoire des copies.
 */
export function batchPlacements(
  scene: THREE.Scene,
  props: THREE.Object3D,
  placements: Map<string, THREE.Matrix4[]>,
  opts: {
    castShadow(name: string): boolean;
    /** Matériau de remplacement pour un modèle (teinte, découpe alpha), ou celui d'origine. */
    material?(name: string, material: THREE.Material): THREE.Material;
  },
): { meshes: THREE.Mesh[]; dispose(): void } {
  const groups = new Map<string, { material: THREE.Material; shadow: boolean; geometries: THREE.BufferGeometry[] }>();
  const tmp = new THREE.Matrix4();
  for (const [name, matrices] of placements) {
    const info = partsOf(props, name);
    if (!info) continue;
    const shadow = opts.castShadow(name);
    for (const part of info.parts) {
      const material = opts.material?.(name, part.material) ?? part.material;
      const key = `${material.uuid}:${shadow}`;
      const group = groups.get(key) ?? { material, shadow, geometries: [] };
      groups.set(key, group);
      // Géométrie normalisée une fois par pièce : position, normale et UV en float, sans index partagé.
      const src = part.geometry;
      const base = new THREE.BufferGeometry();
      base.setAttribute("position", floatAttribute(src.getAttribute("position"), 3));
      if (src.getAttribute("normal")) base.setAttribute("normal", floatAttribute(src.getAttribute("normal"), 3));
      const uv = src.getAttribute("uv");
      base.setAttribute("uv", uv ? floatAttribute(uv, 2) : new THREE.BufferAttribute(new Float32Array(src.getAttribute("position").count * 2), 2));
      if (src.index) base.setIndex(Array.from(src.index.array));
      if (!base.getAttribute("normal")) base.computeVertexNormals();
      for (const placement of matrices) group.geometries.push(base.clone().applyMatrix4(tmp.multiplyMatrices(placement, part.local)));
      base.dispose();
    }
  }
  const meshes: THREE.Mesh[] = [];
  for (const group of groups.values()) {
    const merged = mergeGeometries(group.geometries);
    for (const g of group.geometries) g.dispose();
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, group.material);
    mesh.castShadow = group.shadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(mesh);
  }
  return {
    meshes,
    dispose() {
      for (const m of meshes) {
        m.removeFromParent();
        m.geometry.dispose();
      }
    },
  };
}
