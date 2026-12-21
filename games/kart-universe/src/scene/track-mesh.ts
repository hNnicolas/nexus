import * as THREE from "three";
import { KART_RADIUS } from "../race";
import type { TrackGeometry } from "../track";
import { asphaltTexture, checkerTexture, chevronTexture } from "./textures";

const CURB_CURVATURE = 0.014;
const WALL_HEIGHT = 0.9;

export interface TrackVisual {
  group: THREE.Group;
  update(time: number): void;
  dispose(): void;
}

/** Bande le long de la ligne médiane entre deux décalages latéraux, à hauteur y. */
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
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Barrière verticale à un décalage donné, panneaux alternés. */
function wall(track: TrackGeometry, offset: number, colors: [THREE.Color, THREE.Color]): THREE.BufferGeometry {
  const n = track.count;
  const pos: number[] = [];
  const col: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = k;
    const j = (k + 1) % n;
    const c = colors[Math.floor(track.s[i]! / 4) % 2]!;
    const ax = track.x[i]! + -track.tz[i]! * offset;
    const az = track.z[i]! + track.tx[i]! * offset;
    const bx = track.x[j]! + -track.tz[j]! * offset;
    const bz = track.z[j]! + track.tx[j]! * offset;
    pos.push(ax, 0, az, bx, 0, bz, ax, WALL_HEIGHT, az, bx, 0, bz, bx, WALL_HEIGHT, bz, ax, WALL_HEIGHT, az);
    for (let v = 0; v < 6; v++) col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export function buildTrackVisual(track: TrackGeometry): TrackVisual {
  const { theme } = track.def;
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, receive = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = receive;
    group.add(m);
    disposables.push(geo, mat);
    return m;
  };

  const asphalt = asphaltTexture(theme.asphalt);
  disposables.push(asphalt);
  add(strip(track, -track.halfWidth, track.halfWidth, 0.01), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92 }));

  // Vibreurs côté intérieur et extérieur des virages marqués, bandes de 2 m.
  const [c1, c2] = theme.curbs.map((c) => new THREE.Color(c)) as [THREE.Color, THREE.Color];
  const transparent = new THREE.Color(theme.ground);
  const curbColor = (i: number) => (track.curvature[i]! > CURB_CURVATURE ? (Math.floor(track.s[i]! / 2) % 2 ? c1 : c2) : transparent);
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  add(strip(track, track.halfWidth, track.halfWidth + 1, 0.02, curbColor), curbMat);
  add(strip(track, -track.halfWidth - 1, -track.halfWidth, 0.02, curbColor), curbMat.clone());

  const accent = new THREE.Color(theme.accent);
  const white = new THREE.Color("#e9edf2");
  const wallOffset = track.halfWidth + track.shoulder + KART_RADIUS;
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const m = add(wall(track, side * wallOffset, [accent, white]), side < 0 ? wallMat : wallMat.clone(), false);
    m.castShadow = true;
  }

  const checker = checkerTexture();
  checker.repeat.set(1, 1);
  disposables.push(checker);
  const line = add(new THREE.PlaneGeometry(track.def.width, 1.6), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.8 }));
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -Math.atan2(track.tx[0]!, track.tz[0]!) + Math.PI / 2;
  line.position.set(track.x[0]!, 0.025, track.z[0]!);

  const chevrons = chevronTexture(theme.accent);
  chevrons.repeat.set(1, 2);
  disposables.push(chevrons);
  const padMat = new THREE.MeshBasicMaterial({ map: chevrons, toneMapped: false });
  disposables.push(padMat);
  for (const pad of track.def.boostPads) {
    const i = Math.floor(pad.s);
    const geo = new THREE.PlaneGeometry(4, 5).rotateX(-Math.PI / 2);
    disposables.push(geo);
    const m = new THREE.Mesh(geo, padMat);
    const tx = track.tx[i]!;
    const tz = track.tz[i]!;
    m.rotation.y = Math.atan2(tx, tz) + Math.PI;
    m.position.set(track.x[i]! + -tz * pad.offset + tx * 2.5, 0.03, track.z[i]! + tx * pad.offset + tz * 2.5);
    group.add(m);
  }

  return {
    group,
    update(time) {
      chevrons.offset.y = -time * 1.5;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
