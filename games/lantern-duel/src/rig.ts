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

/** Nom Mixamo d'un os (Mixamo, Biped, VRoid…), sans le préfixe ni le suffixe d'export ; le chargeur remplace les espaces par « _ ». */
export function mixamoName(name: string): string {
  const n = name.replace(/^mixamorig:?/, "").replace(/_\d+$/, "");
  const biped = /^Bip0*1[ _](.+)$/.exec(n);
  if (biped) return BIPED[biped[1]!.replace(/_/g, " ")] ?? n;
  const vroid = /^J_Bip_(.+)$/.exec(n);
  if (vroid) return VROID[vroid[1]!] ?? n;
  // Mixamo renommé dans Blender : « LeftArm.L ».
  const suffixed = /^((?:Left|Right)[A-Za-z]+\d?)[LR]$/.exec(n);
  if (suffixed) return suffixed[1]!;
  return SIDED[n] ?? RIGIFY[n] ?? n;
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

/** Premier descendant apparié : donne la direction de l'os au repos. */
function childDir(bone: THREE.Object3D, paired: Set<THREE.Object3D>): THREE.Vector3 | null {
  let child: THREE.Object3D | undefined;
  bone.traverse((o) => {
    if (!child && o !== bone && paired.has(o)) child = o;
  });
  if (!child) return null;
  const a = bone.getWorldPosition(new THREE.Vector3());
  return child.getWorldPosition(new THREE.Vector3()).sub(a).normalize();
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
  const srcPaired = new Set(raw.map((p) => p.a));
  const tgtPaired = new Set<THREE.Object3D>(raw.map((p) => p.b));
  // Orientation d'ensemble d'abord (repère du bassin) : un modèle tourné vers l'arrière donnerait sinon,
  // os par os, des demi-tours d'axe arbitraire.
  const frame = (h?: THREE.Object3D, up?: THREE.Object3D, l?: THREE.Object3D, r?: THREE.Object3D) => (h && up && l && r ? hipsFrame(h, up, l, r) : null);
  const fs = frame(src.get("pelvis"), src.get("spine_01"), src.get("thigh_l"), src.get("thigh_r"));
  const ft = frame(tgt.get("Hips"), tgt.get("Spine"), tgt.get("LeftUpLeg"), tgt.get("RightUpLeg"));
  const facing = fs && ft ? fs.clone().multiply(ft.clone().invert()) : new THREE.Quaternion();
  const pairs: Pair[] = raw.map(({ a, b }) => {
    const srcRest = a.getWorldQuaternion(new THREE.Quaternion());
    const tgtRest = b.getWorldQuaternion(new THREE.Quaternion());
    const align = facing.clone();
    if (a.name !== "pelvis") {
      const ds = childDir(a, srcPaired);
      const dt = childDir(b, tgtPaired);
      if (ds && dt) align.premultiply(new THREE.Quaternion().setFromUnitVectors(dt.applyQuaternion(facing), ds));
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
