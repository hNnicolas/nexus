import * as THREE from "three";
import type { TrackGeometry } from "../track";

/** Ce que le monde partage avec l'habillage du bord de piste. */
export interface TracksideContext {
  scene: THREE.Scene;
  track: TrackGeometry;
  lite: boolean;
  shadows: boolean;
  /** Circuit de nuit : panneaux lumineux, gradins en métal sombre, pas de montgolfières. */
  neon?: boolean;
  wallOffset: number;
  rand(): number;
  /** Faux si le point (rayon r compris) empiète sur la piste ou sort du terrain. */
  free(x: number, z: number, r: number): boolean;
  /** Point à `off` m à droite (négatif : à gauche) de la ligne médiane, à l'abscisse s. */
  beside(s: number, off: number): { x: number; z: number; heading: number };
  placeFit(name: string, x: number, z: number, rotY: number, height: number): void;
  instanced: THREE.InstancedMesh[];
  disposables: { dispose(): void }[];
}

const SHIRTS = ["#e63946", "#f1fa8c", "#2a9df4", "#ffffff", "#ff9f1c", "#7bd389", "#9a75ff", "#ff5a8a", "#1d3557", "#f4a261"];

/** Spectateur low-poly : buste, tête ; une seule géométrie pour toute la foule. */
function spectatorGeometry(): THREE.BufferGeometry {
  const body = new THREE.CylinderGeometry(0.2, 0.26, 0.75, 6).translate(0, 0.375, 0);
  const head = new THREE.IcosahedronGeometry(0.15, 0).translate(0, 0.92, 0);
  // Couleur de tête (peau) dans un attribut à part : le buste prend la couleur d'instance.
  const skin = (g: THREE.BufferGeometry, v: number) => g.setAttribute("skin", new THREE.Float32BufferAttribute(new Array(g.getAttribute("position").count).fill(v), 1));
  const b = body.index ? body.toNonIndexed() : body.clone();
  const h = head.index ? head.toNonIndexed() : head.clone();
  skin(b, 0);
  skin(h, 1);
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "skin"]) {
    const a = b.getAttribute(name);
    const c = h.getAttribute(name);
    const arr = new Float32Array(a.array.length + c.array.length);
    arr.set(a.array as Float32Array);
    arr.set(c.array as Float32Array, a.array.length);
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  for (const g of [body, head, b, h]) g.dispose();
  return out;
}

/** Foule qui sautille : décalage vertical par instance, calculé dans le shader (aucun coût CPU). */
function crowdMaterial(time: { value: number }): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;\nattribute float skin;\nvarying float vSkin;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSkin = skin;
        float phase = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3;
        transformed.y += max(0.0, sin(uTime * 7.0 + phase)) * 0.18 * step(0.6, fract(phase * 0.37));`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vSkin;")
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.74, 0.55), vSkin);");
  };
  return mat;
}

/** Panneau publicitaire fictif, dessiné en canvas. */
function adTexture(i: number): THREE.CanvasTexture {
  const brands = [
    ["NEXUS", "#2fc4d6", "#0b1020"],
    ["TURBO COLA", "#e63946", "#ffffff"],
    ["ORBIT FM", "#ffd166", "#1d1d1d"],
    ["KIWI TYRES", "#7bd389", "#0f2d16"],
    ["NOVA MOTORS", "#ff5a8a", "#ffffff"],
    ["ZEPHYR AIR", "#9a75ff", "#ffffff"],
  ] as const;
  const [name, bg, fg] = brands[i % brands.length]!;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 512, 128);
  g.fillStyle = fg;
  g.font = "bold 64px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(name, 256, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Abscisses des lignes droites (courbure faible sur au moins `min` m). */
function straights(track: TrackGeometry, min: number): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  let start = -1;
  for (let i = 0; i <= track.count; i++) {
    const flat = i < track.count && track.curvature[i]! < 0.006;
    if (flat && start < 0) start = i;
    if (!flat && start >= 0) {
      if (track.s[i - 1]! - track.s[start]! >= min) out.push({ from: track.s[start]!, to: track.s[i - 1]! });
      start = -1;
    }
  }
  return out;
}

export interface Trackside {
  update(time: number): void;
}

export function dressTrackside(ctx: TracksideContext): Trackside {
  const { scene, track, lite, wallOffset, rand, free, beside, placeFit } = ctx;
  const time = { value: 0 };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const one = new THREE.Vector3(1, 1, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);

  // Gradins en béton face à la piste, côté opposé aux stands, et foule dessus.
  const steps: THREE.Matrix4[] = [];
  const people: THREE.Matrix4[] = [];
  const shirts: THREE.Color[] = [];
  const bleacher = (s: number, side: number, length: number) => {
    const rows = 5;
    // Toute l'emprise doit être libre : sur un circuit qui se croise, une autre route peut traverser la ligne droite.
    for (let r = 0; r < rows; r += 2)
      for (let k = -length / 2; k <= length / 2; k += 3) {
        const p = beside(s + k, side * (wallOffset + 2.2 + r * 0.9));
        if (!free(p.x, p.z, -2.5)) return;
      }
    for (let r = 0; r < rows; r++) {
      const p = beside(s, side * (wallOffset + 2.2 + r * 0.9));
      if (!free(p.x, p.z, -2.5)) return;
      q.setFromAxisAngle(yAxis, p.heading);
      const top = 0.5 * (r + 1);
      steps.push(new THREE.Matrix4().compose(v.set(p.x, top, p.z), q, new THREE.Vector3(0.9, top, length)));
      for (let k = -length / 2 + 0.4; k < length / 2; k += 0.62) {
        if (rand() < 0.14) continue;
        const along = beside(s + k, side * (wallOffset + 2.2 + r * 0.9 + (rand() - 0.5) * 0.2));
        q.setFromAxisAngle(yAxis, along.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (rand() - 0.5) * 0.5);
        people.push(new THREE.Matrix4().compose(v.set(along.x, 0.5 * (r + 1), along.z), q, one.clone().multiplyScalar(0.9 + rand() * 0.25)));
        shirts.push(new THREE.Color(SHIRTS[Math.floor(rand() * SHIRTS.length)]!));
      }
    }
  };

  const runs = straights(track, 45);
  runs.forEach((run, i) => {
    const length = Math.min(30, run.to - run.from - 10);
    if (length < 14) return;
    const mid = (run.from + run.to) / 2;
    // Les stands occupent la droite de la ligne de départ : gradins à gauche, ailleurs en alternance.
    const side = run.from < 5 || run.to > track.length - 5 ? -1 : i % 2 ? 1 : -1;
    bleacher(mid, side, length);
  });

  // Public debout le long du grillage, aux sorties de virage.
  for (let i = 0; i < track.count; i += 3) {
    if (track.curvature[i]! < 0.025 || rand() > (lite ? 0.25 : 0.5)) continue;
    const side = rand() < 0.5 ? 1 : -1;
    const p = beside(track.s[i]!, side * (wallOffset + 3.8 + rand() * 1.5));
    if (!free(p.x, p.z, -3)) continue;
    q.setFromAxisAngle(yAxis, p.heading + (side > 0 ? -Math.PI / 2 : Math.PI / 2) + (rand() - 0.5) * 0.8);
    people.push(new THREE.Matrix4().compose(v.set(p.x, 0, p.z), q, one.clone().multiplyScalar(0.9 + rand() * 0.25)));
    shirts.push(new THREE.Color(SHIRTS[Math.floor(rand() * SHIRTS.length)]!));
  }

  const stepGeo = new THREE.BoxGeometry(1, 1, 1).translate(0, -0.5, 0);
  const stepMat = ctx.neon
    ? new THREE.MeshStandardMaterial({ color: "#2a3045", roughness: 0.4, metalness: 0.6 })
    : new THREE.MeshStandardMaterial({ color: "#c9ccd3", roughness: 0.9 });
  const stepMesh = new THREE.InstancedMesh(stepGeo, stepMat, Math.max(1, steps.length));
  steps.forEach((s, i) => stepMesh.setMatrixAt(i, s));
  stepMesh.count = steps.length;
  stepMesh.receiveShadow = true;
  stepMesh.castShadow = ctx.shadows;

  const personGeo = spectatorGeometry();
  const personMat = crowdMaterial(time);
  const crowd = new THREE.InstancedMesh(personGeo, personMat, Math.max(1, people.length));
  people.forEach((p, i) => {
    crowd.setMatrixAt(i, p);
    crowd.setColorAt(i, shirts[i]!);
  });
  crowd.count = people.length;
  crowd.castShadow = ctx.shadows && !lite;
  scene.add(stepMesh, crowd);
  ctx.instanced.push(stepMesh, crowd);
  ctx.disposables.push(stepGeo, stepMat, personGeo, personMat);

  // Panneaux publicitaires sur poteaux, tous les 45 m des lignes droites, côtés alternés.
  const ads: { x: number; z: number; rot: number; tex: number }[] = [];
  let adIndex = 0;
  for (const run of runs)
    for (let s = run.from + 12; s < run.to - 12; s += 45) {
      const side = adIndex % 2 ? 1 : -1;
      const p = beside(s, side * (wallOffset + 1.2));
      if (free(p.x, p.z, -2.2)) ads.push({ x: p.x, z: p.z, rot: p.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2), tex: adIndex });
      adIndex++;
    }
  const adGeo = new THREE.PlaneGeometry(6, 1.4);
  const textures = Array.from({ length: 6 }, (_, i) => adTexture(i));
  const adMats = textures.map((map) =>
    ctx.neon ? new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: "#ffffff", emissiveIntensity: 1.3, roughness: 0.6 }) : new THREE.MeshStandardMaterial({ map, roughness: 0.6 }),
  );
  const backMat = new THREE.MeshStandardMaterial({ color: "#2b2f3a", roughness: 0.7 });
  const frameGeo = new THREE.BoxGeometry(6.2, 1.6, 0.12);
  ctx.disposables.push(adGeo, frameGeo, backMat, ...textures, ...adMats);
  const frames = new THREE.InstancedMesh(frameGeo, backMat, Math.max(1, ads.length));
  frames.count = ads.length;
  const byTexture = adMats.map((mat) => {
    const inst = new THREE.InstancedMesh(adGeo, mat, Math.max(1, ads.length));
    inst.count = 0;
    return inst;
  });
  ads.forEach((ad, i) => {
    q.setFromAxisAngle(yAxis, ad.rot);
    frames.setMatrixAt(i, m.compose(v.set(ad.x, 1.25, ad.z), q, one));
    const inst = byTexture[ad.tex % byTexture.length]!;
    const fwd = new THREE.Vector3(0, 0, 0.07).applyQuaternion(q);
    inst.setMatrixAt(inst.count++, m.compose(v.set(ad.x + fwd.x, 1.25, ad.z + fwd.z), q, one));
  });
  frames.castShadow = ctx.shadows;
  for (const inst of [frames, ...byTexture]) {
    inst.instanceMatrix.needsUpdate = true;
    scene.add(inst);
    ctx.instanced.push(inst);
  }

  // Modèles du bord de piste : grillages, rails, plots, drapeaux.
  for (const [k, run] of runs.entries())
    for (let s = run.from + 6; s < run.to - 6; s += lite ? 16 : 8) {
      const side = k % 2 ? 1 : -1;
      const flag = beside(s, -side * (wallOffset + 1.6));
      if (free(flag.x, flag.z, -2.6)) placeFit(["flagRed", "flagGreen", "flagCheckers"][Math.floor(rand() * 3)]!, flag.x, flag.z, flag.heading, 4.5);
    }
  for (let i = 0; i < track.count; i += lite ? 10 : 5) {
    if (track.curvature[i]! < 0.03) continue;
    const j = (i + 6) % track.count;
    const turn = Math.sign(track.tx[i]! * track.tz[j]! - track.tz[i]! * track.tx[j]!) || 1;
    const p = beside(track.s[i]!, -turn * (wallOffset + 3));
    if (free(p.x, p.z, -2.8)) placeFit("track_fence", p.x, p.z, Math.atan2(-track.tz[i]!, track.tx[i]!), 3.6);
  }
  for (let s = -40; s <= 60; s += 5) {
    const p = beside(s, wallOffset + 0.9);
    placeFit("track_safety_rail", p.x, p.z, p.heading - Math.PI / 2, 1.2);
  }
  const conesAt = [track.length - 30, track.length - 20, 70, 80, track.length * 0.5, track.length * 0.25];
  for (const s of conesAt)
    for (const off of [-0.8, 0.8]) {
      const p = beside(s, off * (track.halfWidth + 1.4));
      placeFit("track_cones", p.x, p.z, p.heading + rand(), 0.7);
    }

  // Montgolfières au loin : enveloppe et nacelle, dérive lente.
  const balloonGeo = new THREE.SphereGeometry(1, 16, 12).scale(1, 1.15, 1);
  const basketGeo = new THREE.BoxGeometry(0.5, 0.4, 0.5).translate(0, -1.7, 0);
  const balloonMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const basketMat = new THREE.MeshStandardMaterial({ color: "#7a4f2a", roughness: 0.9 });
  const count = ctx.neon ? 0 : lite ? 3 : 6;
  const envelopes = new THREE.InstancedMesh(balloonGeo, balloonMat, count);
  const baskets = new THREE.InstancedMesh(basketGeo, basketMat, count);
  const colors = ["#e63946", "#ffd166", "#2a9df4", "#7bd389", "#ff9f1c", "#9a75ff"];
  const orbits = Array.from({ length: count }, (_, i) => ({ r: 260 + rand() * 160, a: rand() * Math.PI * 2, h: 45 + rand() * 50, size: 7 + rand() * 4, speed: 0.004 + rand() * 0.004, i }));
  orbits.forEach((o) => envelopes.setColorAt(o.i, new THREE.Color(colors[o.i % colors.length]!)));
  scene.add(envelopes, baskets);
  ctx.instanced.push(envelopes, baskets);
  ctx.disposables.push(balloonGeo, basketGeo, balloonMat, basketMat);
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < track.count; i++) {
    cx += track.x[i]! / track.count;
    cz += track.z[i]! / track.count;
  }
  const placeBalloons = (t: number) => {
    for (const o of orbits) {
      const a = o.a + t * o.speed;
      m.compose(v.set(cx + Math.cos(a) * o.r, o.h + Math.sin(t * 0.2 + o.i) * 2, cz + Math.sin(a) * o.r), q.identity(), new THREE.Vector3(o.size, o.size, o.size));
      envelopes.setMatrixAt(o.i, m);
      baskets.setMatrixAt(o.i, m);
    }
    envelopes.instanceMatrix.needsUpdate = baskets.instanceMatrix.needsUpdate = true;
  };
  placeBalloons(0);

  return {
    update(t) {
      time.value = t;
      placeBalloons(t);
    },
  };
}
