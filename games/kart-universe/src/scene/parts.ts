import * as THREE from "three";

export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  local: THREE.Matrix4;
}

/** Pièces d'un modèle nommé, avec leur matrice relative à sa racine (pour l'instanciation). */
export function partsOf(root: THREE.Object3D, name: string): { parts: Part[]; box: THREE.Box3 } | null {
  const node = root.getObjectByName(name);
  if (!node) return null;
  node.updateWorldMatrix(true, true);
  const inv = node.matrixWorld.clone().invert();
  const parts: Part[] = [];
  const box = new THREE.Box3();
  node.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const local = inv.clone().multiply(o.matrixWorld);
    parts.push({ geometry: o.geometry, material: o.material as THREE.Material, local });
    o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox!.clone().applyMatrix4(local));
  });
  return { parts, box };
}
