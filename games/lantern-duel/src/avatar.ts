import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import type { Look } from "./fighters";

type Slot = "skin" | "top" | "pants" | "belt" | "wraps" | "feet";

const ARMS_GI = /^(upperarm|lowerarm)_/;
const ARMS_TEE = /^upperarm_/;
const HANDS = /^(hand|thumb|index|middle|ring|pinky)_/;

/** Pièce de tenue portée par un sommet, d'après l'os qui l'influence le plus et sa hauteur au repos. */
function slotFor(look: Look, bone: string, p: THREE.Vector3, waist: number, collar: number, band: number): Slot {
  const y = p.y;
  const torso = bone === "pelvis" || bone.startsWith("spine_");
  // Encolure en V du gi, sur le devant.
  if (look.top === "gi" && (torso || bone.startsWith("clavicle_")) && p.z > 0 && Math.abs(p.x) < (y - collar) * 0.6) return "skin";
  if (torso && look.belt && Math.abs(y - waist) < band) return "belt";
  if (torso) return y > waist ? (look.top === "none" ? "skin" : "top") : "pants";
  if (bone.startsWith("clavicle_")) return look.top === "none" ? "skin" : "top";
  if (look.top === "gi" && ARMS_GI.test(bone)) return "top";
  if (look.top === "tee" && ARMS_TEE.test(bone)) return "top";
  if (bone.startsWith("thigh_")) return "pants";
  if (bone.startsWith("calf_")) return look.pants === "long" ? "pants" : "skin";
  if (/^(foot|ball)_/.test(bone)) return look.feet ? "feet" : "skin";
  if (HANDS.test(bone)) return look.wraps ? "wraps" : "skin";
  return "skin";
}

/** Ample pour un gi ou un hakama, près du corps sinon (fraction de la taille). */
const PUFF: Record<Slot, number> = { skin: 0, top: 0.009, pants: 0.011, belt: 0.014, wraps: 0.002, feet: 0.003 };

function dress(mesh: THREE.SkinnedMesh, look: Look) {
  const geo = mesh.geometry.clone();
  geo.computeBoundingBox();
  const box = geo.boundingBox!;
  const height = box.max.y - box.min.y;
  const bones = mesh.skeleton.bones;
  // Hauteurs au repos des os, dans l'espace du maillage.
  const restY = (name: string) => {
    const i = bones.findIndex((b) => b.name === name);
    const m = new THREE.Matrix4().copy(mesh.skeleton.boneInverses[i] ?? new THREE.Matrix4()).invert();
    return new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(mesh.bindMatrixInverse).y;
  };
  const waist = restY("spine_01") + height * 0.01;
  const collar = restY("neck_01") - height * 0.13;
  const colors: Record<Slot, THREE.Color | null> = {
    skin: null,
    top: new THREE.Color(look.topColor),
    pants: new THREE.Color(look.pantsColor),
    belt: look.belt ? new THREE.Color(look.belt) : null,
    wraps: look.wraps ? new THREE.Color(look.wraps) : null,
    feet: look.feet ? new THREE.Color(look.feet) : null,
  };
  const pos = geo.getAttribute("position");
  const idx = geo.getAttribute("skinIndex");
  const wgt = geo.getAttribute("skinWeight");
  const outfit = new Float32Array(pos.count * 4);
  const puff = new Float32Array(pos.count);
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    let best = 0;
    for (let k = 1; k < 4; k++) if (wgt.getComponent(i, k) > wgt.getComponent(i, best)) best = k;
    const slot = slotFor(look, bones[idx.getComponent(i, best)]?.name ?? "", p, waist, collar, height * 0.016);
    const c = colors[slot];
    if (!c) continue;
    outfit.set([c.r, c.g, c.b, 1], i * 4);
    puff[i] = PUFF[slot] * height;
  }
  geo.setAttribute("outfit", new THREE.BufferAttribute(outfit, 4));
  geo.setAttribute("puff", new THREE.BufferAttribute(puff, 1));
  mesh.geometry = geo;

  const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
  mat.color.set(look.skin);
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 outfit;\nattribute float puff;\nvarying vec4 vOutfit;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed += normal * puff;\nvOutfit = outfit;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec4 vOutfit;")
      .replace(
        "#include <map_fragment>",
        "#include <map_fragment>\nfloat fold = 0.86 + 0.28 * dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));\ndiffuseColor.rgb = mix(diffuseColor.rgb, vOutfit.rgb * fold, vOutfit.a);",
      )
      .replace("mapN.xy *= normalScale;", "mapN.xy *= normalScale * (1.0 - 0.9 * vOutfit.a);")
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, vOutfit.a);");
  };
  mat.customProgramCacheKey = () => "duel-outfit";
  mesh.material = mat;
}

/** Un combattant prêt à animer : corps CC0, tenue générée, coiffures rattachées au même squelette. */
export function buildAvatar(body: THREE.Object3D, hairLib: THREE.Object3D, look: Look, castShadow: boolean): THREE.Object3D {
  const root = cloneSkinned(body);
  const bones = new Map<string, THREE.Bone>();
  let skin: THREE.SkinnedMesh | null = null;
  root.traverse((o) => {
    if (o instanceof THREE.Bone) bones.set(o.name, o);
    if (!(o instanceof THREE.SkinnedMesh)) return;
    o.castShadow = castShadow;
    o.frustumCulled = false;
    if (o.name.startsWith("Eyebrows")) {
      const m = (o.material as THREE.MeshStandardMaterial).clone();
      m.color.set(look.hairColor);
      o.material = m;
    } else if (!o.name.startsWith("Eyes")) skin = o;
  });
  if (skin) dress(skin, look);
  const anchor = (skin as THREE.SkinnedMesh | null)?.parent ?? root;
  for (const name of look.hair) {
    let src: THREE.SkinnedMesh | null = null;
    hairLib.getObjectByName(name)?.traverse((o) => {
      if (!src && o instanceof THREE.SkinnedMesh) src = o;
    });
    if (!src) continue;
    const from = src as THREE.SkinnedMesh;
    const mesh = from.clone();
    // Le chargeur suffixe les noms d'os répétés d'une coiffure à l'autre (« spine_01_2 »).
    const mapped = from.skeleton.bones.map((b) => bones.get(b.name) ?? bones.get(b.name.replace(/_\d+$/, "")) ?? b);
    mesh.bind(new THREE.Skeleton(mapped, from.skeleton.boneInverses), from.bindMatrix);
    const mat = (from.material as THREE.MeshStandardMaterial).clone();
    mat.color.set(look.hairColor);
    mesh.material = mat;
    mesh.castShadow = castShadow;
    mesh.frustumCulled = false;
    anchor.add(mesh);
  }
  return root;
}
