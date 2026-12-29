import * as THREE from "three";

const SIDES = [
  ["l", "Left"],
  ["r", "Right"],
] as const;
const FINGERS = ["thumb", "index", "middle", "ring", "pinky"] as const;

/** Os du mannequin Quaternius (UAL) → os Mixamo, sans le préfixe ni le suffixe ajoutés par l'export. */
export const UAL_TO_MIXAMO: Record<string, string> = {
  pelvis: "Hips",
  spine_01: "Spine",
  spine_02: "Spine1",
  spine_03: "Spine2",
  neck_01: "Neck",
  Head: "Head",
  ...Object.fromEntries(
    SIDES.flatMap(([s, S]) => [
      [`clavicle_${s}`, `${S}Shoulder`],
      [`upperarm_${s}`, `${S}Arm`],
      [`lowerarm_${s}`, `${S}ForeArm`],
      [`hand_${s}`, `${S}Hand`],
      [`thigh_${s}`, `${S}UpLeg`],
      [`calf_${s}`, `${S}Leg`],
      [`foot_${s}`, `${S}Foot`],
      [`ball_${s}`, `${S}ToeBase`],
      ...FINGERS.flatMap((f) => [1, 2, 3].map((i) => [`${f}_0${i}_${s}`, `${S}Hand${f[0]!.toUpperCase()}${f.slice(1)}${i}`])),
    ]),
  ),
};

/** Os d'un squelette 3ds Max (Biped) → nom Mixamo. */
const BIPED: Record<string, string> = {
  Pelvis: "Hips",
  Spine: "Spine",
  Spine1: "Spine1",
  Spine2: "Spine2",
  Neck: "Neck",
  Head: "Head",
  ...Object.fromEntries(
    SIDES.flatMap(([s, S]) => {
      const b = s.toUpperCase();
      return [
        [`${b} Clavicle`, `${S}Shoulder`],
        [`${b} UpperArm`, `${S}Arm`],
        [`${b} Forearm`, `${S}ForeArm`],
        [`${b} Hand`, `${S}Hand`],
        [`${b} Thigh`, `${S}UpLeg`],
        [`${b} Calf`, `${S}Leg`],
        [`${b} Foot`, `${S}Foot`],
        [`${b} Toe0`, `${S}ToeBase`],
      ];
    }),
  ),
};

/** Os d'un modèle VRoid (sans « J_Bip_ ») → nom Mixamo. */
const VROID: Record<string, string> = {
  C_Hips: "Hips",
  C_Spine: "Spine",
  C_Chest: "Spine1",
  C_UpperChest: "Spine2",
  C_Neck: "Neck",
  C_Head: "Head",
  ...Object.fromEntries(
    SIDES.flatMap(([s, S]) => {
      const b = s.toUpperCase();
      return [
        [`${b}_Shoulder`, `${S}Shoulder`],
        [`${b}_UpperArm`, `${S}Arm`],
        [`${b}_LowerArm`, `${S}ForeArm`],
        [`${b}_Hand`, `${S}Hand`],
        [`${b}_UpperLeg`, `${S}UpLeg`],
        [`${b}_LowerLeg`, `${S}Leg`],
        [`${b}_Foot`, `${S}Foot`],
        [`${b}_ToeBase`, `${S}ToeBase`],
      ];
    }),
  ),
};

/** Squelette en minuscules à préfixe de côté (« l_shoulder » y est le bras). */
const SIDED: Record<string, string> = {
  hips: "Hips",
  spine_1: "Spine",
  spine_2: "Spine1",
  spine_3: "Spine2",
  neck: "Neck",
  head: "Head",
  ...Object.fromEntries(
    SIDES.flatMap(([s, S]) => [
      [`${s}_clavicle`, `${S}Shoulder`],
      [`${s}_shoulder`, `${S}Arm`],
      [`${s}_elbow`, `${S}ForeArm`],
      [`${s}_hand`, `${S}Hand`],
      [`${s}_thigh`, `${S}UpLeg`],
      [`${s}_knee`, `${S}Leg`],
      [`${s}_foot`, `${S}Foot`],
      [`${s}_toe`, `${S}ToeBase`],
    ]),
  ),
};

/** Métarig Rigify de Blender (« upper_arm.L », points retirés par le chargeur) → nom Mixamo. */
const RIGIFY: Record<string, string> = {
  spine: "Hips",
  spine001: "Spine",
  spine002: "Spine1",
  spine003: "Spine2",
  spine004: "Neck",
  spine006: "Head",
  ...Object.fromEntries(
    SIDES.flatMap(([s, S]) => {
      const b = s.toUpperCase();
      return [
        [`shoulder${b}`, `${S}Shoulder`],
        [`upper_arm${b}`, `${S}Arm`],
        [`forearm${b}`, `${S}ForeArm`],
        [`hand${b}`, `${S}Hand`],
        [`thigh${b}`, `${S}UpLeg`],
        [`shin${b}`, `${S}Leg`],
        [`foot${b}`, `${S}Foot`],
        [`toe${b}`, `${S}ToeBase`],
        ...FINGERS.flatMap((f) => [1, 2, 3].map((i) => [`${f === "thumb" ? "" : "f_"}${f}0${i}${b}`, `${S}Hand${f[0]!.toUpperCase()}${f.slice(1)}${i}`])),
      ];
    }),
  ),
};

/** Ancien Rigify généré : os d'origine « ORG-hips », « ORG-upper_arm.L »… (points retirés par le chargeur). */
const RIGIFY_ORG: Record<string, string> = {
  hips: "Hips",
  spine: "Spine",
  chest: "Spine2",
  neck: "Neck",
  head: "Head",
  ...Object.fromEntries(
    SIDES.flatMap(([s, S]) => {
      const b = s.toUpperCase();
      return [
        [`shoulder${b}`, `${S}Shoulder`],
        [`upper_arm${b}`, `${S}Arm`],
        [`forearm${b}`, `${S}ForeArm`],
        [`hand${b}`, `${S}Hand`],
        [`thigh${b}`, `${S}UpLeg`],
        [`shin${b}`, `${S}Leg`],
        [`foot${b}`, `${S}Foot`],
        [`toe${b}`, `${S}ToeBase`],
      ];
    }),
  ),
};

/** Squelette maison « hip_ », « leg_low_L_ »… suivis de caractères illisibles à l'export ; « knee » porte le tibia. */
const GARBLED: Record<string, string> = {
  hip: "Hips",
  body_bridge: "Spine",
  chest: "Spine2",
  neck_bridge: "Neck",
  head: "Head",
  ...Object.fromEntries(
    SIDES.flatMap(([s, S]) => {
      const b = s.toUpperCase();
      return [
        [`shoulder_${b}`, `${S}Shoulder`],
        [`arm_${b}`, `${S}Arm`],
        [`arm_low_${b}`, `${S}ForeArm`],
        [`hand_${b}`, `${S}Hand`],
        [`leg_${b}`, `${S}UpLeg`],
        [`knee_${b}`, `${S}Leg`],
        [`hoot_${b}`, `${S}Foot`],
        [`toe_${b}`, `${S}ToeBase`],
      ];
    }),
  ),
};

/** Nom Mixamo d'un os (Mixamo, Biped, VRoid…), sans le préfixe ni le suffixe d'export ; le chargeur remplace les espaces par « _ ». */
export function mixamoName(name: string): string {
  const n = name.replace(/^(?:mixamorig\d*:?|QuickRigCharacter_)/, "").replace(/_\d+$/, "");
  const biped = /^Bip0*1[ _](.+)$/.exec(n);
  if (biped) return BIPED[biped[1]!.replace(/_/g, " ")] ?? n;
  const org = /^ORG-(.+)$/.exec(n);
  if (org) return RIGIFY_ORG[org[1]!] ?? n;
  const garbled = /^(.+?)_[^\x00-\x7f]+$/.exec(n);
  if (garbled) return GARBLED[garbled[1]!] ?? garbled[1]!;
  const vroid = /^J_Bip_(.+)$/.exec(n);
  if (vroid) return VROID[vroid[1]!] ?? n;
  // Mixamo renommé dans Blender : « LeftArm.L ».
  const suffixed = /^((?:Left|Right)[A-Za-z]+\d?)[LR]$/.exec(n);
  if (suffixed) return suffixed[1]!;
  // Rigify exporté sans ses os ORG- : seuls les os déformants « DEF-spine.003 »… restent.
  return SIDED[n] ?? RIGIFY[n] ?? RIGIFY[n.replace(/^DEF-/, "")] ?? n;
}

const FPS = 30;
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

interface Pair {
  src: THREE.Object3D;
  tgt: THREE.Bone;
  /** inverse(repos source, monde) · alignement · repos cible, monde. */
  offset: THREE.Quaternion;
}

const dirTo = (from: THREE.Object3D, to: THREE.Object3D) => to.getWorldPosition(new THREE.Vector3()).sub(from.getWorldPosition(new THREE.Vector3())).normalize();

/**
 * Direction au repos d'un os de chaque squelette, vers un même homologue descendant des deux côtés.
 * Les hiérarchies diffèrent (clavicules sous le cou dans un Biped, sous le buste ailleurs) : viser « le premier enfant » de chacun
 * ferait comparer le cou → tête de l'un au cou → clavicule de l'autre.
 */
function pairDirs(a: THREE.Object3D, b: THREE.Object3D, partner: Map<THREE.Object3D, THREE.Object3D>): [THREE.Vector3, THREE.Vector3] | null {
  let found: [THREE.Vector3, THREE.Vector3] | null = null;
  a.traverse((o) => {
    if (found || o === a) return;
    const t = partner.get(o);
    let up = t?.parent;
    while (up && up !== b) up = up.parent;
    if (t && up === b) found = [dirTo(a, o), dirTo(b, t)];
  });
  return found;
}

/** Repère du bassin : vers le haut et de la hanche droite à la gauche. */
function hipsFrame(hips: THREE.Object3D, up: THREE.Object3D, left: THREE.Object3D, right: THREE.Object3D) {
  const o = hips.getWorldPosition(new THREE.Vector3());
  const y = up.getWorldPosition(new THREE.Vector3()).sub(o).normalize();
  const side = left.getWorldPosition(new THREE.Vector3()).sub(right.getWorldPosition(_v));
  const z = new THREE.Vector3().crossVectors(side, y).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

/**
 * Transpose des clips UAL sur un squelette humanoïde (Mixamo, Biped, VRoid…), en espace monde : chaque os cible reçoit la rotation
 * de son homologue depuis le repos, après alignement des deux poses de repos (T ou A). Le bassin ne
 * garde que son mouvement vertical, mis à l'échelle : la simulation déplace le combattant.
 */
export function retargetToMixamo(clips: THREE.AnimationClip[], source: THREE.Object3D, target: THREE.Object3D): THREE.AnimationClip[] {
  const src = new Map<string, THREE.Object3D>();
  source.traverse((o) => src.set(o.name, o));
  const tgt = new Map<string, THREE.Bone>();
  target.traverse((o) => o instanceof THREE.Bone && !tgt.has(mixamoName(o.name)) && tgt.set(mixamoName(o.name), o));
  source.updateMatrixWorld(true);
  target.updateMatrixWorld(true);

  const raw = Object.entries(UAL_TO_MIXAMO).flatMap(([s, t]) => {
    const a = src.get(s);
    const b = tgt.get(t);
    return a && b ? [{ a, b }] : [];
  });
  const partner = new Map<THREE.Object3D, THREE.Object3D>(raw.map((p) => [p.a, p.b]));
  // Orientation d'ensemble d'abord (repère du bassin) : un modèle tourné vers l'arrière donnerait sinon,
  // os par os, des demi-tours d'axe arbitraire.
  const frame = (h?: THREE.Object3D, up?: THREE.Object3D, l?: THREE.Object3D, r?: THREE.Object3D) => (h && up && l && r ? hipsFrame(h, up, l, r) : null);
  const fs = frame(src.get("pelvis"), src.get("spine_01"), src.get("thigh_l"), src.get("thigh_r"));
  // Premier os de la colonne au-dessus du bassin : certains squelettes placent « Spine » au même point.
  const hipsAt = tgt.get("Hips")?.getWorldPosition(new THREE.Vector3());
  const spineUp = ["Spine", "Spine1", "Spine2", "Neck"].map((n) => tgt.get(n)).find((b) => b && hipsAt && b.getWorldPosition(_v).distanceTo(hipsAt) > 0.01 * target.scale.y);
  const ft = frame(tgt.get("Hips"), spineUp, tgt.get("LeftUpLeg"), tgt.get("RightUpLeg"));
  const facing = fs && ft ? fs.clone().multiply(ft.clone().invert()) : new THREE.Quaternion();
  const pairs: Pair[] = raw.map(({ a, b }) => {
    const srcRest = a.getWorldQuaternion(new THREE.Quaternion());
    const tgtRest = b.getWorldQuaternion(new THREE.Quaternion());
    const align = facing.clone();
    if (a.name !== "pelvis") {
      const dirs = pairDirs(a, b, partner);
      if (dirs) align.premultiply(new THREE.Quaternion().setFromUnitVectors(dirs[1].applyQuaternion(facing), dirs[0]));
    }
    return { src: a, tgt: b, offset: srcRest.invert().multiply(align).multiply(tgtRest) };
  });

  // Ordre parent avant enfant, pour recomposer les rotations locales.
  const order: THREE.Bone[] = [];
  target.traverse((o) => o instanceof THREE.Bone && order.push(o));
  const byTarget = new Map(pairs.map((p) => [p.tgt, p]));
  const restLocal = new Map(order.map((b) => [b, b.quaternion.clone()]));
  const statics = new Map<THREE.Object3D | null, THREE.Quaternion>();
  /** Nœuds au-dessus du squelette : immobiles, leur rotation monde ne change pas. */
  const staticWorld = (o: THREE.Object3D | null) => {
    let q = statics.get(o);
    if (!q) statics.set(o, (q = o ? o.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()));
    return q;
  };

  const srcHips = src.get("pelvis");
  const tgtHips = tgt.get("Hips");
  const floor = (o: THREE.Object3D | undefined, foot: THREE.Object3D | undefined) =>
    o && foot ? o.getWorldPosition(new THREE.Vector3()).y - foot.getWorldPosition(new THREE.Vector3()).y : 1;
  const scale = floor(tgtHips, tgt.get("LeftFoot")) / (floor(srcHips, src.get("foot_l")) || 1);
  const srcHipsRest = srcHips?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
  const tgtHipsRest = tgtHips?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
  const tgtHipsParentInv = tgtHips?.parent ? tgtHips.parent.matrixWorld.clone().invert() : new THREE.Matrix4();

  const srcRestLocal = new Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion]>();
  source.traverse((o) => srcRestLocal.set(o, [o.position.clone(), o.quaternion.clone()]));
  const restoreSource = () => {
    for (const [o, [p, q]] of srcRestLocal) {
      o.position.copy(p);
      o.quaternion.copy(q);
    }
  };

  const worlds = new Map<THREE.Object3D, THREE.Quaternion>();
  const out = clips.map((clip) => {
    const bound = clip.tracks.flatMap((track) => {
      const [name, path] = track.name.split(".");
      const node = src.get(name ?? "");
      if (!node || (path !== "quaternion" && !(path === "position" && node === srcHips))) return [];
      const size = track.getValueSize();
      const Interp = path === "quaternion" ? THREE.QuaternionLinearInterpolant : THREE.LinearInterpolant;
      return [{ node, path, interp: new Interp(track.times, track.values, size, new Float32Array(size)) }];
    });
    const frames = Math.max(2, Math.round(clip.duration * FPS) + 1);
    const times = new Float32Array(frames);
    const quats = new Map(pairs.map((p) => [p.tgt, new Float32Array(frames * 4)]));
    const hipsPos = new Float32Array(frames * 3);

    for (let f = 0; f < frames; f++) {
      const t = Math.min(clip.duration, f / FPS);
      times[f] = t;
      restoreSource();
      for (const { node, path, interp } of bound) {
        const v = interp.evaluate(t);
        if (path === "quaternion") node.quaternion.fromArray(v).normalize();
        else node.position.fromArray(v);
      }
      source.updateMatrixWorld(true);

      worlds.clear();
      for (const bone of order) {
        const parentWorld = worlds.get(bone.parent!) ?? staticWorld(bone.parent);
        const pair = byTarget.get(bone);
        const world = pair
          ? pair.src.getWorldQuaternion(new THREE.Quaternion()).multiply(pair.offset)
          : parentWorld.clone().multiply(restLocal.get(bone)!);
        worlds.set(bone, world);
        if (pair) _q.copy(parentWorld).invert().multiply(world).toArray(quats.get(bone)!, f * 4);
      }

      if (srcHips && tgtHips) {
        const dy = (srcHips.getWorldPosition(_v).y - srcHipsRest.y) * scale;
        _v.set(tgtHipsRest.x, tgtHipsRest.y + dy, tgtHipsRest.z).applyMatrix4(tgtHipsParentInv).toArray(hipsPos, f * 3);
      }
    }
    restoreSource();

    const tracks: THREE.KeyframeTrack[] = [...quats].map(([bone, values]) => new THREE.QuaternionKeyframeTrack(`${bone.name}.quaternion`, times, values));
    if (tgtHips) tracks.push(new THREE.VectorKeyframeTrack(`${tgtHips.name}.position`, times, hipsPos));
    return new THREE.AnimationClip(clip.name, clip.duration, tracks);
  });
  return out;
}

/** Cou puis tête, avec la direction du regard au repos dans le repère de chaque os. */
export type Gaze = { bone: THREE.Object3D; fwd: THREE.Vector3; share: number }[];

/** À appeler au repos : l'avant du corps se déduit des hanches, (gauche − droite) × haut. */
export function createGaze(root: THREE.Object3D): Gaze {
  const bones = new Map<string, THREE.Object3D>();
  root.traverse((o) => o instanceof THREE.Bone && !bones.has(mixamoName(o.name)) && bones.set(mixamoName(o.name), o));
  root.updateMatrixWorld(true);
  const [l, r] = [bones.get("LeftUpLeg"), bones.get("RightUpLeg")];
  if (!l || !r) return [];
  const fwd = dirTo(r, l).cross(new THREE.Vector3(0, 1, 0)).normalize();
  return (["Neck", "Head"] as const).flatMap((name, i) => {
    const bone = bones.get(name);
    return bone ? [{ bone, share: i ? 1 : 0.4, fwd: fwd.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()).invert()) }] : [];
  });
}

const _gq = new THREE.Quaternion();
const _gc = new THREE.Quaternion();
const _gi = new THREE.Quaternion();
const _gp = new THREE.Vector3();

/** Après l'animation : tourne le cou puis la tête vers `target` (monde), d'au plus `max` radians, au poids `weight`. */
export function applyGaze(gaze: Gaze, target: THREE.Vector3, weight: number, max = THREE.MathUtils.degToRad(50)) {
  if (weight < 0.02 || !gaze.length) return;
  gaze[0]!.bone.parent?.updateMatrixWorld(true);
  for (const g of gaze) {
    g.bone.updateMatrixWorld(true);
    g.bone.getWorldQuaternion(_gq);
    const cur = g.fwd.clone().applyQuaternion(_gq);
    const dir = target.clone().sub(g.bone.getWorldPosition(_gp)).normalize();
    _gc.setFromUnitVectors(cur, dir);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(_gc.w)));
    const k = g.share * weight * (angle > max ? max / angle : 1);
    _gc.slerp(_gi.identity(), 1 - k);
    g.bone.parent!.getWorldQuaternion(_gi).invert();
    g.bone.quaternion.copy(_gi.multiply(_gc.multiply(_gq)));
    g.bone.updateMatrixWorld(true);
  }
}
