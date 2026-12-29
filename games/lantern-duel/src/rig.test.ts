import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { applyGaze, createGaze, mixamoName, retargetToMixamo } from "./rig";

function node<T extends THREE.Object3D>(o: T, name: string, parent: THREE.Object3D | null, pos: [number, number, number]) {
  o.name = name;
  o.position.set(...pos);
  parent?.add(o);
  return o;
}

/** Mannequin UAL : bassin, colonne, jambes. */
function source() {
  const root = new THREE.Group();
  const pelvis = node(new THREE.Object3D(), "pelvis", root, [0, 1, 0]);
  node(new THREE.Object3D(), "spine_01", pelvis, [0, 0.3, 0]);
  for (const [s, x] of [["l", 0.1], ["r", -0.1]] as const) {
    const thigh = node(new THREE.Object3D(), `thigh_${s}`, pelvis, [x, 0, 0]);
    const calf = node(new THREE.Object3D(), `calf_${s}`, thigh, [0, -0.5, 0]);
    node(new THREE.Object3D(), `foot_${s}`, calf, [0, -0.45, 0]);
  }
  return root;
}

/** Squelette façon export Sketchfab : armature couchée, mise à l'échelle, os aux repères tournés. */
function target() {
  const root = new THREE.Group();
  const armature = node(new THREE.Object3D(), "Armature", root, [0, 0, 0]);
  armature.rotation.x = -Math.PI / 2;
  armature.scale.setScalar(0.01);
  const hips = node(new THREE.Bone(), "mixamorigHips_01", armature, [0, 0, 180]);
  hips.rotation.x = Math.PI / 2;
  node(new THREE.Bone(), "mixamorigSpine_02", hips, [0, 30, 0]);
  for (const [s, x, n] of [["Left", 12, 10], ["Right", -12, 20]] as const) {
    const up = node(new THREE.Bone(), `mixamorig${s}UpLeg_${n}`, hips, [x, 0, 0]);
    up.rotation.z = Math.PI;
    const leg = node(new THREE.Bone(), `mixamorig${s}Leg_${n + 1}`, up, [0, 85, 0]);
    leg.rotation.y = 0.7;
    node(new THREE.Bone(), `mixamorig${s}Foot_${n + 2}`, leg, [0, 80, 0]);
  }
  return root;
}

const dir = (from: THREE.Object3D, to: THREE.Object3D) => to.getWorldPosition(new THREE.Vector3()).sub(from.getWorldPosition(new THREE.Vector3())).normalize();

describe("retargetToMixamo", () => {
  it("reproduit l'orientation des os source sur un squelette aux repères différents", () => {
    const src = source();
    const tgt = target();
    const kick = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    const clip = new THREE.AnimationClip("Kick", 1, [
      new THREE.QuaternionKeyframeTrack("calf_l.quaternion", [0, 1], [0, 0, 0, 1, ...kick.toArray()]),
      new THREE.VectorKeyframeTrack("pelvis.position", [0, 1], [0, 1, 0, 0.3, 0.8, 0.2]),
    ]);
    const [out] = retargetToMixamo([clip], src, tgt);
    expect(out!.tracks.map((t) => t.name)).toContain("mixamorigLeftLeg_11.quaternion");

    tgt.updateMatrixWorld(true);
    const y = (name: string) => tgt.getObjectByName(name)!.getWorldPosition(new THREE.Vector3()).y;
    const hipsY = y("mixamorigHips_01");
    const scale = (hipsY - y("mixamorigLeftFoot_12")) / 0.95;
    const mixer = new THREE.AnimationMixer(tgt);
    // Une seule lecture, figée sur la dernière image : en boucle, t = durée revient à 0.
    const action = mixer.clipAction(out!).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(1);
    tgt.updateMatrixWorld(true);

    const leg = dir(tgt.getObjectByName("mixamorigLeftLeg_11")!, tgt.getObjectByName("mixamorigLeftFoot_12")!);
    expect(leg.z).toBeCloseTo(1, 3);
    const thigh = dir(tgt.getObjectByName("mixamorigLeftUpLeg_10")!, tgt.getObjectByName("mixamorigLeftLeg_11")!);
    expect(thigh.y).toBeCloseTo(-1, 3);
    // Seul le mouvement vertical du bassin passe, à l'échelle de la cible.
    const hips = tgt.getObjectByName("mixamorigHips_01")!.getWorldPosition(new THREE.Vector3());
    expect(hips.y - hipsY).toBeCloseTo(-0.2 * scale, 3);
    expect(hips.x).toBeCloseTo(0, 5);
  });
});

describe("mixamoName", () => {
  it("reconnaît les os Mixamo, Biped, VRoid et Rigify, préfixes et suffixes d'export compris", () => {
    expect(mixamoName("mixamorigLeftForeArm_10")).toBe("LeftForeArm");
    expect(mixamoName("mixamorig:Hips_01")).toBe("Hips");
    expect(mixamoName("mixamorig1Hips_147")).toBe("Hips");
    expect(mixamoName("knee_L_\ufffd\ufffd\ufffd")).toBe("LeftLeg");
    expect(mixamoName("hoot_R_\ufffd\ufffd")).toBe("RightFoot");
    expect(mixamoName("neck_\ufffd\ufffd")).toBe("neck");
    expect(mixamoName("ORG-upper_armL_0112")).toBe("LeftArm");
    expect(mixamoName("ORG-hips_0376")).toBe("Hips");
    expect(mixamoName("DEF-hips_0376")).toBe("DEF-hips");
    expect(mixamoName("DEF-spine006_2")).toBe("Head");
    expect(mixamoName("DEF-upper_armL_129")).toBe("LeftArm");
    expect(mixamoName("DEF-thighL001_15")).toBe("DEF-thighL001");
    expect(mixamoName("QuickRigCharacter_LeftForeArm_015")).toBe("LeftForeArm");
    expect(mixamoName("Bip001 L Calf_05")).toBe("LeftLeg");
    expect(mixamoName("Bip001_L_Forearm_08")).toBe("LeftForeArm");
    expect(mixamoName("Bip001 Pelvis_02")).toBe("Hips");
    expect(mixamoName("Bip001_R_Toe0_65")).toBe("RightToeBase");
    expect(mixamoName("J_Bip_L_LowerArm_73")).toBe("LeftForeArm");
    expect(mixamoName("J_Bip_C_UpperChest_99")).toBe("Spine2");
    expect(mixamoName("l_shoulder_030")).toBe("LeftArm");
    expect(mixamoName("spine_3_07")).toBe("Spine2");
    expect(mixamoName("LeftForeArmL_012")).toBe("LeftForeArm");
    expect(mixamoName("RightHandThumb1R_40")).toBe("RightHandThumb1");
    expect(mixamoName("spine_02")).toBe("Hips");
    expect(mixamoName("spine006_07")).toBe("Head");
    expect(mixamoName("upper_armR_034")).toBe("RightArm");
    expect(mixamoName("f_index01L_014")).toBe("LeftHandIndex1");
    expect(mixamoName("thumb02R_040")).toBe("RightHandThumb2");
  });
});

describe("retargetToMixamo, modèle tourné vers l'arrière", () => {
  it("ne retourne pas les os quand la cible regarde vers -Z au repos", () => {
    const src = source();
    const tgt = target();
    tgt.rotation.y = Math.PI;
    const [out] = retargetToMixamo([new THREE.AnimationClip("Rest", 1, [new THREE.QuaternionKeyframeTrack("calf_l.quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])])], src, tgt);
    const mixer = new THREE.AnimationMixer(tgt);
    mixer.clipAction(out!).play();
    mixer.setTime(0.5);
    tgt.updateMatrixWorld(true);
    const leg = dir(tgt.getObjectByName("mixamorigLeftLeg_11")!, tgt.getObjectByName("mixamorigLeftFoot_12")!);
    expect(leg.y).toBeCloseTo(-1, 3);
    // Le personnage se tourne comme le mannequin : sa hanche gauche passe du côté +x.
    const hip = dir(tgt.getObjectByName("mixamorigHips_01")!, tgt.getObjectByName("mixamorigLeftUpLeg_10")!);
    expect(hip.x).toBeCloseTo(1, 3);
  });
});

describe("gaze", () => {
  it("relève une tête penchée vers la cible, dans la limite de l'angle permis", () => {
    const root = new THREE.Group();
    const hips = node(new THREE.Bone(), "mixamorigHips_01", root, [0, 1, 0]);
    node(new THREE.Bone(), "mixamorigLeftUpLeg_02", hips, [0.1, 0, 0]);
    node(new THREE.Bone(), "mixamorigRightUpLeg_03", hips, [-0.1, 0, 0]);
    const neck = node(new THREE.Bone(), "mixamorigNeck_04", hips, [0, 0.5, 0]);
    const head = node(new THREE.Bone(), "mixamorigHead_05", neck, [0, 0.1, 0]);
    const gaze = createGaze(root);
    expect(gaze.map((g) => g.share)).toEqual([0.4, 1]);
    // La tête s'incline de 40° vers l'avant (+z) ; la cible est droit devant, à hauteur des yeux.
    head.rotation.x = THREE.MathUtils.degToRad(40);
    const target = head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0, 3));
    applyGaze(gaze, target, 1);
    const fwd = gaze[1]!.fwd.clone().applyQuaternion(head.getWorldQuaternion(new THREE.Quaternion()));
    expect(fwd.angleTo(target.clone().sub(head.getWorldPosition(new THREE.Vector3())))).toBeLessThan(0.05);
  });
});
