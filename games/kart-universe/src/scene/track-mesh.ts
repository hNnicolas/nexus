import * as THREE from "three";
import { KART_RADIUS } from "../race";
import type { TrackGeometry } from "../track";
import type { PbrSet } from "./assets";
import { asphaltTexture, checkerTexture, chevronTexture } from "./textures";

const CURB_CURVATURE = 0.014;
const WALL_HEIGHT = 0.9;
const NEON_WIDTH = 0.22;

export interface TrackVisual {
  group: THREE.Group;
  update(time: number): void;
  dispose(): void;
}

/** Bande le long de la ligne médiane entre deux décalages latéraux, à hauteur y ; v = abscisse curviligne / vScale. */
function strip(
  track: TrackGeometry,
  from: number,
  to: number,
  y: number,
  color?: (i: number) => THREE.Color,
  vScale = 8,
  opts: { skip?: (i: number) => boolean; lift?: (i: number) => number; clampToCurve?: boolean } = {},
): THREE.BufferGeometry {
  const n = track.count;
  const pos = new Float32Array((n + 1) * 2 * 3);
  const uv = new Float32Array((n + 1) * 2 * 2);
  const col = color ? new Float32Array((n + 1) * 2 * 3) : null;
  for (let k = 0; k <= n; k++) {
    const i = k % n;
    const rx = -track.tz[i]!;
    const rz = track.tx[i]!;
    const s = k === n ? track.length : track.s[i]!;
    for (let side = 0; side < 2; side++) {
      // Une bande plus large que le rayon du virage se replierait sur elle-même : on la borne au rayon.
      const radius = opts.clampToCurve ? 0.9 / Math.max(track.curvature[i]!, 1e-4) : Infinity;
      const o = Math.max(-radius, Math.min(radius, side === 0 ? from : to));
      const j = (k * 2 + side) * 3;
      pos[j] = track.x[i]! + rx * o;
      pos[j + 1] = y + track.y[i]! + (opts.lift?.(i) ?? 0);
      pos[j + 2] = track.z[i]! + rz * o;
      uv[(k * 2 + side) * 2] = side;
      uv[(k * 2 + side) * 2 + 1] = s / vScale;
      if (col) color!(i).toArray(col, j);
    }
  }
  const index: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2;
    if (opts.skip?.(k)) continue;
    // Sens trigonométrique vu du dessus : normale vers le haut, la face visible est celle qu'on voit depuis la caméra.
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Paroi verticale à un décalage donné, entre deux hauteurs ; v = abscisse curviligne en mètres. */
function wall(track: TrackGeometry, offset: number, y0: number, y1: number, skip?: (i: number) => boolean): THREE.BufferGeometry {
  const n = track.count;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let k = 0; k < n; k++) {
    if (skip?.(k)) continue;
    const j = (k + 1) % n;
    const ha = track.y[k]!;
    const hb = track.y[j]!;
    const ax = track.x[k]! - track.tz[k]! * offset;
    const az = track.z[k]! + track.tx[k]! * offset;
    const bx = track.x[j]! - track.tz[j]! * offset;
    const bz = track.z[j]! + track.tx[j]! * offset;
    const sa = track.s[k]!;
    const sb = j === 0 ? track.length : track.s[j]!;
    pos.push(ax, y0 + ha, az, bx, y0 + hb, bz, ax, y1 + ha, az, bx, y0 + hb, bz, bx, y1 + hb, bz, ax, y1 + ha, az);
    uv.push(0, sa, 0, sb, 1, sa, 0, sb, 1, sb, 1, sa);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Néon : couleur au-delà de 1 pour le bloom, impulsions qui défilent dans le sens de la course. */
function neonMaterial(color: string, uv: "u" | "v", period: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
      void main(){
        float s = ${uv === "v" ? "vUv.y" : "vUv.x"};
        float p = fract(s / ${period.toFixed(1)} - uTime * 0.6);
        float pulse = smoothstep(0.82, 1.0, p);
        gl_FragColor = vec4(uColor * (1.1 + 2.2 * pulse), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Emplacements des piles du viaduc : tous les 9 m sous le tablier, jamais sur une route du dessous. */
export function bridgePillars(track: TrackGeometry): { x: number; z: number; heading: number; height: number }[] {
  const out: { x: number; z: number; heading: number; height: number }[] = [];
  for (let i = 0; i < track.count; i += 9) {
    const height = track.y[i]! - 0.9;
    if (height < 1) continue;
    let below = false;
    for (let j = 0; j < track.count && !below; j += 3)
      below = track.y[j]! < 0.3 && Math.hypot(track.x[j]! - track.x[i]!, track.z[j]! - track.z[i]!) < track.halfWidth + track.shoulder + 2;
    if (!below) out.push({ x: track.x[i]!, z: track.z[i]!, heading: Math.atan2(track.tx[i]!, track.tz[i]!), height });
  }
  return out;
}

export function buildTrackVisual(track: TrackGeometry, assets: { asphalt: PbrSet | null; modelPillars?: boolean }): TrackVisual {
  const { theme } = track.def;
  const day = theme.style === "day";
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, receive = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = receive;
    group.add(m);
    disposables.push(geo, mat);
    return m;
  };

  // Croisements : échantillons indexés par case de 8 m, pour savoir si un point tombe sur un autre tronçon au même niveau.
  const CELL = 8;
  const cells = new Map<string, number[]>();
  const cellKey = (gx: number, gz: number) => `${gx},${gz}`;
  for (let i = 0; i < track.count; i++) {
    const k = cellKey(Math.floor(track.x[i]! / CELL), Math.floor(track.z[i]! / CELL));
    const list = cells.get(k);
    if (list) list.push(i);
    else cells.set(k, [i]);
  }
  /** Vrai si (x, z) est à moins de `radius` d'un autre tronçon de même niveau ; `earlier` : tronçon parcouru avant. */
  const onOther = (x: number, z: number, i: number, radius: number, earlier = false) => {
    const reach = Math.ceil(radius / CELL);
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    for (let a = gx - reach; a <= gx + reach; a++)
      for (let b = gz - reach; b <= gz + reach; b++)
        for (const j of cells.get(cellKey(a, b)) ?? []) {
          const ds = Math.abs(track.s[j]! - track.s[i]!);
          if (Math.min(ds, track.length - ds) < 40 || Math.abs(track.y[j]! - track.y[i]!) > 2 || (earlier && j > i)) continue;
          if (Math.hypot(track.x[j]! - x, track.z[j]! - z) < radius) return true;
        }
    return false;
  };
  const crossedAt = (off: number, radius: number) => (i: number) => onOther(track.x[i]! - track.tz[i]! * off, track.z[i]! + track.tx[i]! * off, i, radius);

  // Asphalte : texture Poly Haven si disponible (un carreau de 6,5 m), sinon texture canvas.
  const width = track.halfWidth * 2;
  let asphaltMat: THREE.MeshStandardMaterial;
  if (assets.asphalt) {
    const { map, normalMap, roughnessMap } = assets.asphalt;
    for (const t of [map, normalMap, roughnessMap]) t?.repeat.set(width / 6.5, 1);
    asphaltMat = new THREE.MeshStandardMaterial({ map, color: day ? "#b4b7bf" : "#9aa0b4", roughness: 1, ...(normalMap && { normalMap }), ...(roughnessMap && { roughnessMap }) });
  } else {
    const t = asphaltTexture(theme.asphalt);
    disposables.push(t);
    asphaltMat = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 });
  }
  // Au croisement, le tronçon parcouru en second passe imperceptiblement au-dessus : pas de scintillement.
  add(strip(track, -track.halfWidth, track.halfWidth, 0.01, undefined, 6.5, { lift: (i) => (onOther(track.x[i]!, track.z[i]!, i, track.halfWidth + 1, true) ? 0.006 : 0) }), asphaltMat);

  // Vibreurs dans les virages marqués, bandes de 2 m.
  const [c1, c2] = theme.curbs.map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color];
  const ground = new THREE.Color(theme.ground).multiplyScalar(day ? 0.8 : 0.35);
  const curbColor = (i: number) => (track.curvature[i]! > CURB_CURVATURE ? (Math.floor(track.s[i]! / 2) % 2 ? c1 : c2) : ground);
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });
  // Vibreurs, liserés et murs s'interrompent là où un autre tronçon traverse.
  const onRoad = track.halfWidth + 0.3;
  add(strip(track, track.halfWidth + NEON_WIDTH, track.halfWidth + 1.2, 0.02, curbColor, 8, { skip: crossedAt(track.halfWidth + 0.7, onRoad) }), curbMat);
  add(strip(track, -track.halfWidth - 1.2, -track.halfWidth - NEON_WIDTH, 0.02, curbColor, 8, { skip: crossedAt(-track.halfWidth - 0.7, onRoad) }), curbMat.clone());

  // Bords de l'asphalte : liserés néon de nuit, ligne blanche peinte de jour.
  const edge = day ? new THREE.MeshStandardMaterial({ color: "#f2f2f2", roughness: 0.7 }) : neonMaterial(theme.accent, "v", 3);
  add(strip(track, track.halfWidth, track.halfWidth + NEON_WIDTH, 0.025, undefined, 1, { skip: crossedAt(track.halfWidth + 0.1, onRoad) }), edge, false);
  add(strip(track, -track.halfWidth - NEON_WIDTH, -track.halfWidth, 0.025, undefined, 1, { skip: crossedAt(-track.halfWidth - 0.1, onRoad) }), edge, false);

  // Barrières : panneau métallique sombre, bandeau lumineux en haut.
  const wallOffset = track.halfWidth + track.shoulder + KART_RADIUS;
  const panelMat = day
    ? new THREE.MeshStandardMaterial({ color: "#eef2f7", roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ color: "#1b2030", roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide });
  const topMat = day ? new THREE.MeshStandardMaterial({ color: theme.glow, roughness: 0.4, side: THREE.DoubleSide }) : neonMaterial(theme.glow, "v", 24);
  const corridor = track.halfWidth + track.shoulder + 0.5;
  for (const side of [-1, 1]) {
    const open = crossedAt(side * wallOffset, corridor);
    const panel = add(wall(track, side * wallOffset, 0, WALL_HEIGHT - 0.12, open), panelMat, false);
    panel.castShadow = true;
    add(wall(track, side * wallOffset, WALL_HEIGHT - 0.12, WALL_HEIGHT, open), topMat, false);
  }

  // Viaduc : tablier en béton sous la chaussée, flancs, et piles sauf au-dessus des routes enjambées.
  const elevated = (i: number) => track.y[i]! > 0.3;
  if (track.y.some((h) => h > 0.3)) {
    const deckMat = new THREE.MeshStandardMaterial({ color: day ? "#c9ccd3" : "#2a3045", roughness: 0.85, side: THREE.DoubleSide });
    const deckWidth = wallOffset + 0.4;
    add(strip(track, -deckWidth, deckWidth, -0.03, undefined, 8, { skip: (i) => !elevated(i), clampToCurve: true }), deckMat);
    // Dessous du tablier : éclairé par le sol (vert) il paraît sale ; une lueur propre lui rend sa teinte béton.
    const undersideMat = deckMat.clone();
    undersideMat.emissive.set(day ? "#6b7078" : "#1a2030");
    disposables.push(undersideMat);
    add(strip(track, -deckWidth, deckWidth, -0.9, undefined, 8, { skip: (i) => !elevated(i), clampToCurve: true }), undersideMat, false);
    for (const side of [-1, 1]) add(wall(track, side * deckWidth, -0.9, -0.03, (i) => !elevated(i)), deckMat, false);
    // Piles en géométrie simple seulement si le monde ne pose pas celles du kit Roads.
    const pillars = assets.modelPillars
      ? []
      : bridgePillars(track).map((p) => new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.height / 2, p.z), new THREE.Quaternion(), new THREE.Vector3(1.4, p.height, 1.4)));
    if (pillars.length) {
      const pillarGeo = new THREE.BoxGeometry(1, 1, 1);
      const inst = new THREE.InstancedMesh(pillarGeo, deckMat, pillars.length);
      pillars.forEach((m, k) => inst.setMatrixAt(k, m));
      inst.castShadow = true;
      inst.receiveShadow = true;
      group.add(inst);
      disposables.push(pillarGeo, { dispose: () => inst.dispose() });
    }
    disposables.push(deckMat);
  }

  const tx0 = track.tx[0]!;
  const tz0 = track.tz[0]!;
  const heading = Math.atan2(tx0, tz0);
  const checker = checkerTexture();
  disposables.push(checker);
  const line = add(new THREE.PlaneGeometry(width, 1.6), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.8 }));
  line.rotation.set(-Math.PI / 2, 0, -heading + Math.PI / 2);
  line.position.set(track.x[0]!, 0.03, track.z[0]!);

  // Portique de départ : deux pylônes et une poutre, liserés néon.
  const span = wallOffset + 0.8;
  const towerHeight = 8;
  const pylonMat = new THREE.MeshStandardMaterial(day ? { color: "#f4f6fa", roughness: 0.5 } : { color: "#151a28", metalness: 0.8, roughness: 0.3 });
  const pylonGeo = new THREE.BoxGeometry(0.7, towerHeight, 0.7).translate(0, towerHeight / 2, 0);
  const stripeGeo = new THREE.BoxGeometry(0.12, towerHeight - 0.6, 0.74).translate(0, towerHeight / 2, 0);
  const stripeMat = day ? new THREE.MeshStandardMaterial({ color: theme.glow, roughness: 0.4 }) : neonMaterial(theme.glow, "u", 1);
  disposables.push(pylonMat, pylonGeo, stripeGeo, stripeMat);
  for (const side of [-1, 1]) {
    const pylon = new THREE.Mesh(pylonGeo, pylonMat);
    pylon.castShadow = true;
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    for (const m of [pylon, stripe]) {
      m.position.set(track.x[0]! - tz0 * side * span, 0, track.z[0]! + tx0 * side * span);
      m.rotation.y = heading;
      group.add(m);
    }
    stripe.position.y = 0;
    stripe.translateX(side * 0.36);
  }
  const beamGeo = new THREE.BoxGeometry(span * 2, 0.8, 0.8);
  const beam = add(beamGeo, new THREE.MeshStandardMaterial(day ? { color: "#f4f6fa", roughness: 0.5 } : { color: "#151a28", metalness: 0.8, roughness: 0.3 }), false);
  beam.rotation.y = heading;
  beam.position.set(track.x[0]!, towerHeight - 0.4, track.z[0]!);
  const beamNeon = add(
    new THREE.BoxGeometry(span * 2, day ? 0.3 : 0.14, 0.84),
    day ? new THREE.MeshStandardMaterial({ color: "#e02a2f", roughness: 0.4 }) : neonMaterial(theme.accent, "u", 0.25),
    false,
  );
  beamNeon.rotation.copy(beam.rotation);
  beamNeon.position.copy(beam.position).setY(towerHeight - 0.85);

  const chevrons = chevronTexture(day ? "#3fd0ff" : theme.accent);
  chevrons.repeat.set(1, 2);
  disposables.push(chevrons);
  const padMat = new THREE.MeshBasicMaterial({ map: chevrons, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
  disposables.push(padMat);
  const padGeo = new THREE.PlaneGeometry(4, 5).rotateX(-Math.PI / 2);
  disposables.push(padGeo);
  for (const pad of track.def.boostPads) {
    const i = Math.floor(pad.s);
    const m = new THREE.Mesh(padGeo, padMat);
    const tx = track.tx[i]!;
    const tz = track.tz[i]!;
    m.rotation.y = Math.atan2(tx, tz) + Math.PI;
    m.position.set(track.x[i]! - tz * pad.offset + tx * 2.5, track.y[i]! + 0.03, track.z[i]! + tx * pad.offset + tz * 2.5);
    group.add(m);
  }

  const neons = [edge, topMat, beamNeon.material].filter((m): m is THREE.ShaderMaterial => m instanceof THREE.ShaderMaterial);
  return {
    group,
    update(time) {
      chevrons.offset.y = -time * 1.5;
      for (const n of neons) n.uniforms.uTime!.value = time;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
