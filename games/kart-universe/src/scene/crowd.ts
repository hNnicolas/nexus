import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";

export type Pose = "sit" | "idle";

export interface Crowd {
  /** Ajoute un spectateur ; `matrix` place ses pieds (debout) ou son bassin (assis, voir SEAT_DROP). */
  add(pose: Pose, matrix: THREE.Matrix4): void;
  finish(): void;
}

/** Hauteur entre l'assise et le bas des pieds d'un Mini Character assis (m). */
export const SEAT_DROP = 0.42;
const PACK = "kenney_mini_characters";

/** Géométrie figée d'un personnage dans la pose voulue : la peau est appliquée une fois, puis tout est instancié. */
function bake(character: THREE.Object3D, clips: THREE.AnimationClip[], pose: Pose): THREE.BufferGeometry | null {
  const clip = clips.find(
    (c) => c.name === pose && c.tracks.every((t) => character.getObjectByName(THREE.PropertyBinding.parseTrackName(t.name).nodeName)),
  );
  if (!clip) return null;
  const figure = cloneSkinned(character);
  figure.position.set(0, 0, 0);
  figure.rotation.set(0, 0, 0);
  const mixer = new THREE.AnimationMixer(figure);
  mixer.clipAction(clip).play();
  mixer.update(clip.duration * 0.25);
  figure.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  const v = new THREE.Vector3();
  figure.traverse((o) => {
    if (!(o instanceof THREE.SkinnedMesh)) return;
    const src = o.geometry as THREE.BufferGeometry;
    const pos = src.getAttribute("position");
    const uv = src.getAttribute("uv");
    const positions = new Float32Array(pos.count * 3);
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      positions.set([v.x, v.y, v.z], i * 3);
      if (uv) uvs.set([uv.getX(i), uv.getY(i)], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    if (src.index) g.setIndex(Array.from(src.index.array));
    g.computeVertexNormals();
    parts.push(g);
  });
  mixer.stopAllAction();
  const merged = parts.length > 1 ? mergeGeometries(parts) : (parts[0] ?? null);
  if (merged !== parts[0]) for (const g of parts) g.dispose();
  if (!merged) return null;
  // Pieds à l'origine, centré sur l'axe vertical.
  merged.computeBoundingBox();
  const b = merged.boundingBox!;
  merged.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  return merged;
}

/** Spectateurs Mini Characters (Kenney) ; null si le pack n'est pas chargé. */
export function createCrowd(
  scene: THREE.Scene,
  props: THREE.Object3D | null,
  opts: { variants: number; shadows: boolean; time: { value: number } },
  instanced: THREE.InstancedMesh[],
  disposables: { dispose(): void }[],
): Crowd | null {
  const pack = props?.getObjectByName(PACK);
  if (!pack) return null;
  const clips = pack.animations;
  const characters = pack.children.filter((c) => c.name.startsWith("character-")).slice(0, opts.variants);
  let material: THREE.MeshStandardMaterial | null = null;
  characters[0]?.traverse((o) => {
    if (!material && o instanceof THREE.Mesh) material = (o.material as THREE.MeshStandardMaterial).clone();
  });
  if (!material) return null;
  const mat: THREE.MeshStandardMaterial = material;
  // La foule sautille : décalage par instance dans le vertex shader, sans coût CPU.
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = opts.time;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uTime;").replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      float phase = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
      transformed.y += max(0.0, sin(uTime * 7.0 + phase)) * 0.12 * step(0.55, fract(phase * 0.37));`,
    );
  };
  disposables.push(mat);
  const poses: Pose[] = ["sit", "idle"];
  const baked = new Map<string, THREE.BufferGeometry>();
  for (const pose of poses)
    characters.forEach((c, i) => {
      const g = bake(c, clips, pose);
      if (g) {
        baked.set(`${pose}:${i}`, g);
        disposables.push(g);
      }
    });
  const lists = new Map<string, THREE.Matrix4[]>();
  let next = 0;
  return {
    add(pose, matrix) {
      for (let tries = 0; tries < characters.length; tries++) {
        const key = `${pose}:${next++ % characters.length}`;
        if (!baked.has(key)) continue;
        const list = lists.get(key) ?? [];
        list.push(matrix.clone());
        lists.set(key, list);
        return;
      }
    },
    finish() {
      for (const [key, matrices] of lists) {
        const inst = new THREE.InstancedMesh(baked.get(key)!, mat, matrices.length);
        matrices.forEach((m, i) => inst.setMatrixAt(i, m));
        inst.castShadow = opts.shadows;
        inst.receiveShadow = true;
        inst.computeBoundingSphere();
        scene.add(inst);
        instanced.push(inst);
      }
    },
  };
}
