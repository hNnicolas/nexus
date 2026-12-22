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
function strip(track: TrackGeometry, from: number, to: number, y: number, color?: (i: number) => THREE.Color, vScale = 8): THREE.BufferGeometry {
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
      const o = side === 0 ? from : to;
      const j = (k * 2 + side) * 3;
      pos[j] = track.x[i]! + rx * o;
      pos[j + 1] = y;
      pos[j + 2] = track.z[i]! + rz * o;
      uv[(k * 2 + side) * 2] = side;
      uv[(k * 2 + side) * 2 + 1] = s / vScale;
      if (col) color!(i).toArray(col, j);
    }
  }
  const index: number[] = [];
  for (let k = 0; k < n; k++) {
    const a = k * 2;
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
function wall(track: TrackGeometry, offset: number, y0: number, y1: number): THREE.BufferGeometry {
  const n = track.count;
  const pos: number[] = [];
  const uv: number[] = [];
  for (let k = 0; k < n; k++) {
    const j = (k + 1) % n;
    const ax = track.x[k]! - track.tz[k]! * offset;
    const az = track.z[k]! + track.tx[k]! * offset;
    const bx = track.x[j]! - track.tz[j]! * offset;
    const bz = track.z[j]! + track.tx[j]! * offset;
    const sa = track.s[k]!;
    const sb = j === 0 ? track.length : track.s[j]!;
    pos.push(ax, y0, az, bx, y0, bz, ax, y1, az, bx, y0, bz, bx, y1, bz, ax, y1, az);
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

export function buildTrackVisual(track: TrackGeometry, assets: { asphalt: PbrSet | null }): TrackVisual {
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
  add(strip(track, -track.halfWidth, track.halfWidth, 0.01, undefined, 6.5), asphaltMat);

  // Vibreurs dans les virages marqués, bandes de 2 m.
  const [c1, c2] = theme.curbs.map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color];
  const ground = new THREE.Color(theme.ground).multiplyScalar(day ? 0.8 : 0.35);
  const curbColor = (i: number) => (track.curvature[i]! > CURB_CURVATURE ? (Math.floor(track.s[i]! / 2) % 2 ? c1 : c2) : ground);
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.2 });
  add(strip(track, track.halfWidth + NEON_WIDTH, track.halfWidth + 1.2, 0.02, curbColor), curbMat);
  add(strip(track, -track.halfWidth - 1.2, -track.halfWidth - NEON_WIDTH, 0.02, curbColor), curbMat.clone());

  // Bords de l'asphalte : liserés néon de nuit, ligne blanche peinte de jour.
  const edge = day ? new THREE.MeshStandardMaterial({ color: "#f2f2f2", roughness: 0.7 }) : neonMaterial(theme.accent, "v", 3);
  add(strip(track, track.halfWidth, track.halfWidth + NEON_WIDTH, 0.025, undefined, 1), edge, false);
  add(strip(track, -track.halfWidth - NEON_WIDTH, -track.halfWidth, 0.025, undefined, 1), edge, false);

  // Barrières : panneau métallique sombre, bandeau lumineux en haut.
  const wallOffset = track.halfWidth + track.shoulder + KART_RADIUS;
  const panelMat = day
    ? new THREE.MeshStandardMaterial({ color: "#eef2f7", roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide })
    : new THREE.MeshStandardMaterial({ color: "#1b2030", roughness: 0.35, metalness: 0.7, side: THREE.DoubleSide });
  const topMat = day ? new THREE.MeshStandardMaterial({ color: theme.glow, roughness: 0.4, side: THREE.DoubleSide }) : neonMaterial(theme.glow, "v", 24);
  for (const side of [-1, 1]) {
    const panel = add(wall(track, side * wallOffset, 0, WALL_HEIGHT - 0.12), panelMat, false);
    panel.castShadow = true;
    add(wall(track, side * wallOffset, WALL_HEIGHT - 0.12, WALL_HEIGHT), topMat, false);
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
    m.position.set(track.x[i]! - tz * pad.offset + tx * 2.5, 0.03, track.z[i]! + tx * pad.offset + tz * 2.5);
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
