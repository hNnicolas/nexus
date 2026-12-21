import * as THREE from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import noise from "../shaders/noise.glsl";
import waterFrag from "../shaders/water.frag.glsl";
import waterVert from "../shaders/water.vert.glsl";
import type { PbrSet } from "./materials";
import type { Theme } from "./themes";

export const ISLAND_CENTER = new THREE.Vector2(-1, 4.5);
export const ISLAND_RADIUS = 17;
export const WATER_LEVEL = -0.55;
const SHORE_INNER = ISLAND_RADIUS - 5;
const SHORE_OUTER = ISLAND_RADIUS + 1.5;
const BASE_HEIGHT = -0.12;
const DROP = 1.3;

/** Rayon où le sable passe sous l'eau (inverse de la smoothstep de islandHeight). */
function solveShoreRadius(): number {
  const target = (BASE_HEIGHT - WATER_LEVEL) / DROP;
  let lo = SHORE_INNER;
  let hi = SHORE_OUTER;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (THREE.MathUtils.smoothstep(mid, SHORE_INNER, SHORE_OUTER) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export const SHORE_RADIUS = solveShoreRadius();

export interface Environment {
  sun: THREE.DirectionalLight;
  water: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  update(time: number): void;
}

export function islandHeight(x: number, z: number): number {
  const r = Math.hypot(x - ISLAND_CENTER.x, z - ISLAND_CENTER.y);
  const falloff = THREE.MathUtils.smoothstep(r, SHORE_INNER, SHORE_OUTER);
  const dunes = Math.sin(x * 0.7) * Math.cos(z * 0.55) * 0.06 * (1 - falloff);
  return BASE_HEIGHT + dunes - falloff * DROP;
}

export function createEnvironment(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  manager: THREE.LoadingManager,
  base: string,
  theme: Theme,
  ground: PbrSet,
  shadowMapSize: number,
): Environment {
  const pmrem = new THREE.PMREMGenerator(renderer);
  new HDRLoader(manager).load(`${base}/${theme.hdri}`, (hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    scene.environment = pmrem.fromEquirectangular(hdr).texture;
    scene.background = hdr;
    scene.backgroundIntensity = theme.backgroundIntensity;
    scene.backgroundBlurriness = theme.backgroundBlurriness;
    scene.environmentIntensity = theme.environmentIntensity;
    pmrem.dispose();
  });
  scene.fog = new THREE.Fog(theme.fog.color, theme.fog.near, theme.fog.far);

  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
  sun.position.set(...theme.sun.position);
  sun.target.position.set(ISLAND_CENTER.x, 0, ISLAND_CENTER.y);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowMapSize, shadowMapSize);
  const s = sun.shadow.camera;
  s.left = -16;
  s.right = 16;
  s.top = 16;
  s.bottom = -16;
  s.near = 4;
  s.far = 60;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target, new THREE.HemisphereLight(theme.hemisphere.sky, theme.hemisphere.ground, theme.hemisphere.intensity));

  // Anneau subdivisé radialement : un CircleGeometry n'a pas de sommets intérieurs à déplacer.
  const groundGeo = new THREE.RingGeometry(0.01, ISLAND_RADIUS + 3, 128, 48);
  groundGeo.rotateX(-Math.PI / 2);
  const pos = groundGeo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + ISLAND_CENTER.x;
    const z = pos.getZ(i) + ISLAND_CENTER.y;
    pos.setXYZ(i, x, islandHeight(x, z), z);
  }
  const uv = groundGeo.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / 3, pos.getZ(i) / 3);
  groundGeo.computeVertexNormals();
  const island = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ ...ground, color: theme.ground.color, roughness: 1 }),
  );
  island.receiveShadow = true;
  island.name = "island";
  scene.add(island);

  const waterGeo = new THREE.PlaneGeometry(320, 320, 160, 160);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new THREE.Mesh(
    waterGeo,
    new THREE.ShaderMaterial({
      vertexShader: `${noise}\n${waterVert}`,
      fragmentShader: `${noise}\n${waterFrag}`,
      fog: true,
      uniforms: THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
          uTime: { value: 0 },
          uDeep: { value: new THREE.Color(theme.water.deep) },
          uShallow: { value: new THREE.Color(theme.water.shallow) },
          uSky: { value: new THREE.Color(theme.water.sky) },
          uSunDir: { value: sun.position.clone().normalize() },
          uIslandCenter: { value: ISLAND_CENTER.clone() },
          uShoreRadius: { value: SHORE_RADIUS },
        },
      ]),
    }),
  );
  water.position.set(ISLAND_CENTER.x, WATER_LEVEL, ISLAND_CENTER.y);
  water.name = "ocean";
  scene.add(water);

  return {
    sun,
    water,
    update(time) {
      water.material.uniforms.uTime!.value = time;
    },
  };
}
