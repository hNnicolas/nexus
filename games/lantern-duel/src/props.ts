import * as THREE from "three";
import { mixamoName } from "./rig";

/** Accessoires tenus en main (Sketchfab, CC BY 4.0). */
export type PropModel = "duel_kunai" | "duel_shuriken" | "duel_chochin";

/** `reverse` : prise inversée, la pointe vers le coude. */
export interface Prop {
  model: PropModel;
  hand: "Left" | "Right";
  reverse?: boolean;
}

/**
 * Dans l'espace du fichier : axe de la prise vers la pointe, point tenu, plus grande dimension voulue en mètres.
 * `hang` : pend à la verticale quelle que soit la main (prise à l'origine, axe vers le bas). `glow` : s'éclaire de sa propre couleur.
 */
const SPEC: Record<PropModel, { axis: [number, number, number]; grip: [number, number, number]; size: number; hang?: boolean; glow?: boolean }> = {
  duel_kunai: { axis: [-1, 0, 0], grip: [0.15, 0, 0], size: 0.36 },
  duel_shuriken: { axis: [1, 0, 0], grip: [-6, 0, 0], size: 0.22 },
  duel_chochin: { axis: [0, -1, 0], grip: [0, 0, 0], size: 0.34, hang: true, glow: true },
};

/** Accessoires qui pendent : à redresser après chaque pose. */
export type Hanging = THREE.Object3D[];

const parentQ = new THREE.Quaternion();
/** Remet chaque accessoire pendant à la verticale, après la mise à jour de l'animation. */
export function settleProps(hanging: Hanging): void {
  for (const o of hanging) {
    o.parent!.updateWorldMatrix(true, false);
    o.parent!.getWorldQuaternion(parentQ);
    o.quaternion.copy(parentQ.invert());
  }
}

/**
 * Rattache chaque accessoire à l'os de sa main, dans la pose de repos (avant toute animation, échelle finale appliquée).
 * Il suit l'axe avant-bras → main : les squelettes sans doigts sont pris en charge.
 */
export function attachProps(root: THREE.Object3D, props: Prop[], scenes: ReadonlyMap<PropModel, THREE.Object3D>, shadows: boolean): Hanging {
  const hanging: Hanging = [];
  root.updateMatrixWorld(true);
  const bones = new Map<string, THREE.Bone>();
  root.traverse((o) => o instanceof THREE.Bone && !bones.has(mixamoName(o.name)) && bones.set(mixamoName(o.name), o));
  for (const p of props) {
    const src = scenes.get(p.model);
    const hand = bones.get(`${p.hand}Hand`);
    const arm = bones.get(`${p.hand}ForeArm`) ?? (hand?.parent instanceof THREE.Bone ? hand.parent : null);
    if (!src || !hand || !arm) continue;
    const spec = SPEC[p.model];
    const prop = src.clone(true);
    prop.updateMatrixWorld(true);
    const dims = new THREE.Box3().setFromObject(prop).getSize(new THREE.Vector3());
    const s = spec.size / Math.max(dims.x, dims.y, dims.z);
    const h = hand.getWorldPosition(new THREE.Vector3());
    const dir = h.clone().sub(arm.getWorldPosition(new THREE.Vector3()));
    // Paume : un peu au-delà du poignet.
    const palm = h.addScaledVector(dir, 0.3);
    dir.normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...spec.axis), p.reverse ? dir.negate() : dir);
    const pos = palm.sub(new THREE.Vector3(...spec.grip).multiplyScalar(s).applyQuaternion(q));
    const world = new THREE.Matrix4().compose(pos, q, new THREE.Vector3(s, s, s));
    new THREE.Matrix4().copy(hand.matrixWorld).invert().multiply(world).decompose(prop.position, prop.quaternion, prop.scale);
    prop.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = shadows;
      o.frustumCulled = false;
      if (spec.glow && o.material instanceof THREE.MeshStandardMaterial) {
        o.material = o.material.clone();
        o.material.emissive.set(0xffffff);
        o.material.emissiveMap = o.material.map;
        o.material.emissiveIntensity = 0.9;
      }
    });
    hand.add(prop);
    if (spec.hang) {
      // Le modèle pend depuis son origine : seule l'orientation change, l'échelle passe dans un groupe intermédiaire.
      const pivot = new THREE.Group();
      pivot.position.copy(prop.position);
      prop.position.set(0, 0, 0);
      prop.quaternion.identity();
      prop.scale.setScalar(s / hand.getWorldScale(new THREE.Vector3()).x);
      hand.add(pivot);
      pivot.add(prop);
      hanging.push(pivot);
    }
  }
  return hanging;
}

/** Objet lancé : centré, pointe vers l'avant (+x vers l'adversaire si `facing` = 1), agrandi pour rester lisible en vol. */
export function makeThrown(src: THREE.Object3D, model: PropModel, facing: number): THREE.Object3D {
  const spec = SPEC[model];
  const o = src.clone(true);
  o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o);
  const dims = box.getSize(new THREE.Vector3());
  const s = (spec.size * 1.4) / Math.max(dims.x, dims.y, dims.z);
  o.position.copy(box.getCenter(new THREE.Vector3()).multiplyScalar(-s));
  o.scale.setScalar(s);
  const spin = new THREE.Group().add(o);
  spin.quaternion.setFromUnitVectors(new THREE.Vector3(...spec.axis), new THREE.Vector3(Math.sign(facing) || 1, 0, 0));
  return new THREE.Group().add(spin);
}
