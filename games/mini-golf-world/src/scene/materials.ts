import * as THREE from "three";
import noise from "../shaders/noise.glsl";
import greenFragColor from "../shaders/green.frag.color.glsl";
import greenFragPars from "../shaders/green.frag.pars.glsl";
import greenVertMain from "../shaders/green.vert.main.glsl";
import greenVertPars from "../shaders/green.vert.pars.glsl";

export interface PbrSet {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

export function loadPbr(loader: THREE.TextureLoader, base: string, id: string, anisotropy: number): PbrSet {
  const load = (suffix: string, srgb: boolean) => {
    const t = loader.load(`${base}/${id}_${suffix}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: load("diff", true), normalMap: load("nor", false), roughnessMap: load("rough", false) };
}

/** Gazon PBR : la couleur vient du shader (bandes de tonte), le relief de la normal map Poly Haven. */
export function createGreenMaterial(grassNormal: THREE.Texture, colors: { light: string; dark: string }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    normalMap: grassNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.92,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGreenLight = { value: new THREE.Color(colors.light) };
    shader.uniforms.uGreenDark = { value: new THREE.Color(colors.dark) };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${greenVertPars}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${greenVertMain}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${greenFragPars}\n${noise}`)
      .replace("#include <color_fragment>", `#include <color_fragment>\n${greenFragColor}`);
  };
  // Les couleurs sont des uniforms : un seul programme suffit pour tous les thèmes.
  mat.customProgramCacheKey = () => "nexus-green";
  return mat;
}

/** BoxGeometry dont les UV suivent les dimensions réelles (texture à l'échelle du monde). */
export function boxWithWorldUVs(w: number, h: number, d: number, tile: number): THREE.BoxGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.getAttribute("uv") as THREE.BufferAttribute;
  // Ordre des faces : +x, -x, +y, -y, +z, -z ; 4 sommets chacune.
  const faceSize: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let face = 0; face < 6; face++) {
    const [su, sv] = faceSize[face]!;
    for (let i = 0; i < 4; i++) {
      const idx = face * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * su) / tile, (uv.getY(idx) * sv) / tile);
    }
  }
  uv.needsUpdate = true;
  return geo;
}
