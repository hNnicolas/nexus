import * as THREE from "three";
import { KART_RADIUS } from "../race";
import { pointAt, project, type TrackGeometry } from "../track";
import { batchPlacements } from "./batch";
import { bridgePillars } from "./track-mesh";
import { dressTrackside } from "./trackside";
import { partsOf, type World } from "./world";

const SKY_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform float uTime;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.55));
  float sun = max(dot(d, uSunDir), 0.0);
  col += vec3(1.0, 0.92, 0.75) * (pow(sun, 600.0) * 4.0 + pow(sun, 12.0) * 0.25);
  // Nuages : deux octaves de bruit projetées sur la voûte.
  vec2 uv = d.xz / (d.y + 0.25) * 1.6 + vec2(uTime * 0.01, 0.0);
  float c = noise(uv) * 0.65 + noise(uv * 2.7) * 0.35;
  float cloud = smoothstep(0.55, 0.8, c) * smoothstep(0.02, 0.25, d.y);
  col = mix(col, vec3(1.0), cloud * 0.75);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform float uShore;
varying vec3 vWorld;
void main() {
  float r = length(vWorld.xz);
  float shore = 1.0 - smoothstep(uShore, uShore + 60.0, r);
  float waves = sin(vWorld.x * 0.15 + uTime * 0.8) * sin(vWorld.z * 0.13 - uTime * 0.6);
  vec3 col = mix(uDeep, uShallow, shore * 0.85 + waves * 0.04);
  float foam = smoothstep(0.7, 1.0, shore) * (0.5 + 0.5 * sin(r * 1.2 - uTime * 2.0));
  col = mix(col, vec3(0.95), foam * 0.35);
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** Herbe stylisée générée en canvas : aucun téléchargement, une tuile de 8 m qui se répète. */
function grassTexture(base: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    const l = 0.82 + rnd() * 0.36;
    const col = new THREE.Color(base).multiplyScalar(l);
    g.fillStyle = `#${col.getHexString()}`;
    g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 2 + rnd() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Panneau de virage : chevrons blancs sur fond bleu, pointés vers l'intérieur. */
function signTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.fillStyle = "#1f6fe0";
  g.fillRect(0, 0, 256, 96);
  g.fillStyle = "#ffffff";
  for (let i = 0; i < 4; i++) {
    const x = 26 + i * 58;
    g.beginPath();
    g.moveTo(x, 14);
    g.lineTo(x + 30, 48);
    g.lineTo(x, 82);
    g.lineTo(x + 14, 82);
    g.lineTo(x + 44, 48);
    g.lineTo(x + 14, 14);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Île en plein soleil : mer, plage, falaises, tribunes et stands du Racing Kit, pneus et panneaux de virage. */
export function buildCoastWorld(
  scene: THREE.Scene,
  track: TrackGeometry,
  opts: { shadows: boolean; props: THREE.Object3D | null; lite: boolean },
): World {
  const { theme } = track.def;
  const disposables: { dispose(): void }[] = [];
  const instanced: THREE.InstancedMesh[] = [];
  const valley = theme.setting === "valley";
  // Vallée : soleil bas et chaud, de fin de journée.
  const sunDir = valley ? new THREE.Vector3(-0.7, 0.28, -0.66).normalize() : new THREE.Vector3(0.45, 0.62, -0.64).normalize();

  const skyGeo = new THREE.SphereGeometry(600, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { uTop: { value: new THREE.Color(theme.sky.top) }, uHorizon: { value: new THREE.Color(theme.sky.horizon) }, uSunDir: { value: sunDir }, uTime: { value: 0 } },
    vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: SKY_FRAG,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  scene.add(sky);
  disposables.push(skyGeo, skyMat);
  scene.fog = new THREE.Fog(new THREE.Color(theme.sky.horizon), 160, 560);

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < track.count; i++) {
    minX = Math.min(minX, track.x[i]!);
    maxX = Math.max(maxX, track.x[i]!);
    minZ = Math.min(minZ, track.z[i]!);
    maxZ = Math.max(maxZ, track.z[i]!);
  }
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;
  const span = Math.max(maxX - minX, maxZ - minZ);
  const island = span * (valley ? 1.25 : 0.82);

  // Île d'herbe, liseré de sable, mer.
  const grass = grassTexture(theme.ground);
  grass.repeat.set((island * 2) / 8, (island * 2) / 8);
  const groundGeo = new THREE.CircleGeometry(island, 72).rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({ map: grass, roughness: 1 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.set(cx, -0.02, cz);
  ground.receiveShadow = true;
  const sandGeo = new THREE.RingGeometry(island - 1, island + 14, 72).rotateX(-Math.PI / 2);
  const sandMat = new THREE.MeshStandardMaterial({ color: "#e9d3a0", roughness: 1 });
  const sand = new THREE.Mesh(sandGeo, sandMat);
  sand.position.set(cx, -0.25, cz);
  sand.receiveShadow = true;
  const waterGeo = new THREE.CircleGeometry(1400, 48).rotateX(-Math.PI / 2);
  const waterMat = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      { uTime: { value: 0 }, uDeep: { value: new THREE.Color("#0d5fa3") }, uShallow: { value: new THREE.Color("#3fd6d0") }, uShore: { value: island + 10 } },
    ]),
    vertexShader:
      "varying vec3 vWorld;\n#include <fog_pars_vertex>\nvoid main(){ vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz - vec3(" +
      `${cx.toFixed(2)}, 0.0, ${cz.toFixed(2)}` +
      "); vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition; \n#include <fog_vertex>\n}",
    fragmentShader: "#include <fog_pars_fragment>\n" + WATER_FRAG,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(cx, -0.6, cz);
  scene.add(ground, water);
  if (!valley) scene.add(sand);
  disposables.push(grass, groundGeo, groundMat, sandGeo, sandMat, waterGeo, waterMat);

  let seed = 4321;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wallOffset = track.halfWidth + track.shoulder + KART_RADIUS;
  const clear = (x: number, z: number, r: number) => Math.abs(project(track, x, z).offset) > wallOffset + 3 + r;
  const onIsland = (x: number, z: number, r: number) => Math.hypot(x - cx, z - cz) < island - r;

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const sc = new THREE.Vector3();

  // Modèles du Racing Kit (Kenney), posés à leur hauteur réelle et recentrés sur leur emprise.
  const placements = new Map<string, THREE.Matrix4[]>();
  const placeFit = (name: string, x: number, z: number, rotY: number, height: number) => {
    const info = opts.props && partsOf(opts.props, name);
    if (!info) return;
    const scale = height / (info.box.max.y - info.box.min.y || 1);
    const ox = ((info.box.min.x + info.box.max.x) / 2) * scale;
    const oz = ((info.box.min.z + info.box.max.z) / 2) * scale;
    const cos = Math.cos(rotY);
    const sin = Math.sin(rotY);
    const list = placements.get(name) ?? [];
    list.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(x - (ox * cos + oz * sin), -info.box.min.y * scale, z - (oz * cos - ox * sin)),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY),
        new THREE.Vector3(scale, scale, scale),
      ),
    );
    placements.set(name, list);
  };
  /** Point à `off` mètres à droite (négatif : à gauche) de la ligne médiane, à l'abscisse s. */
  const beside = (s: number, off: number) => {
    const p = pointAt(track, s);
    return { x: p.x - p.tz * off, z: p.z + p.tx * off, heading: Math.atan2(p.tx, p.tz) };
  };
  const placeMatrix = (name: string, matrix: THREE.Matrix4) => {
    const list = placements.get(name) ?? [];
    list.push(matrix);
    placements.set(name, list);
  };
  /** Pose un modèle centré sur (x, z) avec une échelle par axe (largeur, hauteur, profondeur en m), posé à `y`. */
  const placeSized = (name: string, x: number, y: number, z: number, rotY: number, size: THREE.Vector3) => {
    const info = opts.props && partsOf(opts.props, name);
    if (!info) return;
    const dims = info.box.getSize(new THREE.Vector3());
    const c = info.box.getCenter(new THREE.Vector3());
    placeMatrix(
      name,
      new THREE.Matrix4()
        .makeTranslation(x, y, z)
        .multiply(new THREE.Matrix4().makeRotationY(rotY))
        .multiply(new THREE.Matrix4().makeScale(size.x / (dims.x || 1), size.y / (dims.y || 1), size.z / (dims.z || 1)))
        .multiply(new THREE.Matrix4().makeTranslation(-c.x, -info.box.min.y, -c.z)),
    );
  };

  // Rochers du Nature Kit (Kenney) : falaises en bord d'île et îlots au large, ou montagnes autour de la vallée.
  const rockNames = ["rock_largeA", "rock_largeB", "rock_largeC", "rock_largeD", "rock_largeE", "rock_largeF", "rock_tallA", "rock_tallE"];
  const rockCount = opts.lite ? 50 : 90;
  for (let i = 0; i < rockCount; i++) {
    const far = i > rockCount * 0.7;
    const a = rand() * Math.PI * 2;
    const r = valley ? island * (0.95 + rand() * 0.6) : far ? island * (1.6 + rand() * 1.6) : island + 4 + rand() * 16;
    const size = valley ? 30 + rand() * 45 : far ? 18 + rand() * 30 : 5 + rand() * 9;
    const tall = !far && !valley && rand() < 0.5;
    const name = tall ? rockNames[6 + Math.floor(rand() * 2)]! : rockNames[Math.floor(rand() * 6)]!;
    placeSized(name, cx + Math.cos(a) * r, far ? -1 : -0.4, cz + Math.sin(a) * r, rand() * Math.PI * 2, new THREE.Vector3(size * (1 + rand() * 0.5), size * (tall ? 1.4 : valley ? 0.8 : 0.45 + rand() * 0.5), size));
  }

  // Bateaux et bouées autour de l'île (Watercraft Kit) ; dans la vallée, la mer est trop loin pour en voir.
  if (!valley) {
    const boats = ["boat-sail-a", "boat-sail-b", "boat-speed-a", "boat-speed-e", "boat-fishing-small", "boat-row-small"];
    for (let i = 0; i < (opts.lite ? 6 : 12); i++) {
      const a = rand() * Math.PI * 2;
      const r = island + 30 + rand() * 120;
      const name = boats[i % boats.length]!;
      placeFit(name, cx + Math.cos(a) * r, cz + Math.sin(a) * r, rand() * Math.PI * 2, name.startsWith("boat-sail") ? 9 : 3);
    }
    for (let i = 0; i < (opts.lite ? 6 : 14); i++) {
      const a = (i / 14) * Math.PI * 2 + rand() * 0.2;
      const r = island + 22;
      placeFit(i % 3 ? "buoy" : "buoy-flag", cx + Math.cos(a) * r, cz + Math.sin(a) * r, rand() * 6, i % 3 ? 1.6 : 2.6);
    }
  }

  // Ligne droite des stands : garages à droite ; les tribunes garnies de public viennent de l'habillage commun.
  for (let k = -3; k <= 3; k++) {
    const right = beside(k * 8.5 + 4, wallOffset + 6.5);
    placeFit(k === 0 ? "pitsOffice" : k % 2 ? "pitsGarageClosed" : "pitsGarage", right.x, right.z, right.heading + Math.PI / 2, 5.5);
  }
  for (const [s, side, name] of [
    [-40, -1, "bannerTowerRed"],
    [42, -1, "bannerTowerGreen"],
    [-36, 1, "flagCheckers"],
    [46, 1, "flagRed"],
    [70, 1, "billboard"],
    [-70, -1, "billboardLow"],
  ] as const) {
    const p = beside(s, side * (wallOffset + 3));
    placeFit(name, p.x, p.z, p.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2), name.startsWith("billboard") ? 6 : 9);
  }

  // Signe du virage (droite ou gauche) d'après la rotation de la tangente.
  const turn = (i: number) => {
    const j = (i + 6) % track.count;
    return Math.sign(track.tx[i]! * track.tz[j]! - track.tz[i]! * track.tx[j]!) || 1;
  };

  // Virages : barrières rouges et blanches du Racing Kit derrière le mur extérieur, panneau fléché à l'entrée.
  const signs: { x: number; z: number; rot: number }[] = [];
  let inCurve = false;
  let barrier = 0;
  for (let i = 0; i < track.count; i += 3) {
    const curved = track.curvature[i]! > 0.018;
    if (!curved) {
      inCurve = false;
      continue;
    }
    const side = turn(i);
    const outer = -side;
    const p = beside(track.s[i]!, outer * (wallOffset + 1.2));
    placeSized(barrier++ % 2 ? "barrierRed" : "barrierWhite", p.x, 0, p.z, Math.atan2(-track.tz[i]!, track.tx[i]!), new THREE.Vector3(3.1, 1, 0.9));
    if (!inCurve) {
      inCurve = true;
      const at = beside(track.s[i]! - 8, outer * (wallOffset + 2.2));
      signs.push({ x: at.x, z: at.z, rot: at.heading + Math.PI + (side > 0 ? 0 : Math.PI) });
    }
  }

  const signTex = signTexture();
  const boardGeo = new THREE.PlaneGeometry(4.2, 1.6);
  const boardMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.6, side: THREE.DoubleSide });
  const postGeo = new THREE.CylinderGeometry(0.08, 0.08, 3, 6).translate(0, 1.5, 0);
  const postMat = new THREE.MeshStandardMaterial({ color: "#c7ccd6", metalness: 0.5, roughness: 0.4 });
  const boards = new THREE.InstancedMesh(boardGeo, boardMat, Math.max(1, signs.length));
  const posts = new THREE.InstancedMesh(postGeo, postMat, Math.max(1, signs.length * 2));
  signs.forEach((s, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.rot);
    boards.setMatrixAt(i, m.compose(v.set(s.x, 2.4, s.z), q, sc.setScalar(1)));
    for (const k of [-1, 1]) {
      const dx = Math.cos(s.rot) * 1.8 * k;
      const dz = -Math.sin(s.rot) * 1.8 * k;
      posts.setMatrixAt(i * 2 + (k > 0 ? 1 : 0), m.compose(v.set(s.x + dx, 0, s.z + dz), q, sc.setScalar(1)));
    }
  });
  for (const mesh of [boards, posts]) {
    mesh.castShadow = opts.shadows;
    scene.add(mesh);
    instanced.push(mesh);
  }
  disposables.push(signTex, boardGeo, boardMat, postGeo, postMat);

  // Piles du viaduc (City Kit Roads), jamais posées sur une route du dessous.
  for (const pillar of bridgePillars(track)) placeSized("bridge-pillar-wide", pillar.x, 0, pillar.z, pillar.heading, new THREE.Vector3(2.2, pillar.height, 2.2));

  // Arbres et lampadaires sur l'herbe, hors des murs.
  const treeCount = opts.lite ? 40 : 75;
  for (let i = 0, n = 0; n < treeCount && i < 4000; i++) {
    const x = cx + (rand() - 0.5) * island * 2;
    const z = cz + (rand() - 0.5) * island * 2;
    if (!onIsland(x, z, 6) || !clear(x, z, 4)) continue;
    placeFit(rand() < 0.6 ? "treeLarge" : "treeSmall", x, z, rand() * Math.PI * 2, 7 + rand() * 6);
    n++;
  }
  for (let i = 0; i < 16; i++) {
    const s = (i / 16) * track.length + 20;
    const side = i % 2 ? 1 : -1;
    const p = beside(s, side * (wallOffset + 2));
    if (clear(p.x, p.z, -1.5)) placeFit("lightPostModern", p.x, p.z, p.heading + (side > 0 ? Math.PI : 0), 6);
  }
  for (let i = 0; i < 3; i++) {
    const p = beside(track.length * (0.3 + i * 0.22), -(wallOffset + 9));
    if (clear(p.x, p.z, 3)) placeFit(i % 2 ? "tentLong" : "tent", p.x, p.z, p.heading - Math.PI / 2, 4);
  }

  const trackside = dressTrackside({
    scene,
    track,
    lite: opts.lite,
    shadows: opts.shadows,
    wallOffset,
    rand,
    props: opts.props,
    free: (x, z, r) => onIsland(x, z, Math.max(r, 2)) && clear(x, z, r),
    beside,
    placeFit,
    placeMatrix,
    instanced,
    disposables,
  });

  // Décor statique regroupé par matériau : quelques draw calls pour tout le bord de piste.
  const overrides = new Map<string, THREE.Material>();
  const batch = opts.props
    ? batchPlacements(scene, opts.props, placements, {
        castShadow: (name) => opts.shadows && !name.startsWith("rock_") && !name.startsWith("buoy"),
        material: (name, material) => {
          if (!(material instanceof THREE.MeshStandardMaterial)) return material;
          const rock = name.startsWith("rock_");
          if (!rock && !(material.transparent && material.map)) return material;
          const key = `${rock ? "rock" : "cut"}:${material.uuid}`;
          let out = overrides.get(key);
          if (!out) {
            const m = material.clone();
            if (rock) {
              // Rochers du Nature Kit : palette orangée remplacée par une couleur de pierre adaptée au décor.
              m.color.set(valley ? "#8b8f7a" : "#c4bba8");
              m.map = null;
            } else {
              // Transparence par mélange (grillage) : découpe alpha, sans tri.
              m.transparent = false;
              m.alphaTest = 0.5;
              m.side = THREE.DoubleSide;
            }
            overrides.set(key, m);
            disposables.push(m);
            out = m;
          }
          return out;
        },
      })
    : null;
  if (batch) disposables.push(batch);

  const hemi = valley ? new THREE.HemisphereLight("#ffd2b0", "#4f6f2f", 1.1) : new THREE.HemisphereLight("#cfe9ff", "#5f8f3a", 1.25);
  const sun = new THREE.DirectionalLight(valley ? "#ffc58a" : "#fff1d6", valley ? 2.8 : 3.2);
  sun.castShadow = opts.shadows;
  sun.shadow.mapSize.set(2048, 2048);
  const cam = sun.shadow.camera;
  cam.left = cam.bottom = -45;
  cam.right = cam.top = 45;
  cam.near = 1;
  cam.far = 200;
  sun.shadow.bias = -0.0005;
  // Rampes du viaduc éclairées en rasant : décalage le long de la normale contre l'acné d'ombre.
  sun.shadow.normalBias = 0.04;
  scene.add(hemi, sun, sun.target);
  const sunOffset = sunDir.clone().multiplyScalar(110);

  return {
    update(time, focus) {
      sun.position.copy(focus).add(sunOffset);
      sun.target.position.copy(focus);
      sky.position.copy(focus);
      skyMat.uniforms.uTime!.value = time;
      waterMat.uniforms.uTime!.value = time;
      trackside.update(time);
    },
    dispose() {
      for (const d of disposables) d.dispose();
      for (const i of instanced) i.dispose();
      sun.dispose();
      hemi.dispose();
      scene.fog = null;
    },
  };
}
