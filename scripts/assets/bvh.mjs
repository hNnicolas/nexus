// Mocap BVH transposée sur le squelette UAL (os orientés selon +Y local) : chaque os prend la direction du segment correspondant,
// le bassin et le buste s'alignent sur deux axes. Indépendant des poses de repos, qui diffèrent d'un squelette à l'autre.

const q = {
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ],
  inv: (a) => [-a[0], -a[1], -a[2], a[3]],
  axis: (ax, deg) => {
    const h = (deg * Math.PI) / 360;
    const s = Math.sin(h);
    return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(h)];
  },
  rot: (a, v) => {
    const [x, y, z, w] = a;
    const ix = w * v[0] + y * v[2] - z * v[1];
    const iy = w * v[1] + z * v[0] - x * v[2];
    const iz = w * v[2] + x * v[1] - y * v[0];
    const iw = -x * v[0] - y * v[1] - z * v[2];
    return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x];
  },
  norm: (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  },
  slerp: (a, b, t) => {
    let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    const s = d < 0 ? -1 : 1;
    d *= s;
    if (d > 0.9995) return q.norm(a.map((x, i) => x + (b[i] * s - x) * t));
    const th = Math.acos(d);
    const sa = Math.sin((1 - t) * th) / Math.sin(th);
    const sb = (Math.sin(t * th) / Math.sin(th)) * s;
    return a.map((x, i) => x * sa + b[i] * sb);
  },
};
const v = {
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm: (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  },
};

/** Plus petite rotation qui amène la direction `a` sur `b` (unitaires). */
function fromTo(a, b) {
  const d = v.dot(a, b);
  if (d < -0.9999) {
    const ax = v.norm(Math.abs(a[0]) < 0.9 ? v.cross(a, [1, 0, 0]) : v.cross(a, [0, 1, 0]));
    return [...ax, 0];
  }
  const c = v.cross(a, b);
  return q.norm([c[0], c[1], c[2], 1 + d]);
}

/** Repère orthonormé (droite, haut, avant) en colonnes, depuis un axe haut et un axe droit approximatif. */
function basis(up, right) {
  const u = v.norm(up);
  const r = v.norm(v.sub(right, v.scale(u, v.dot(right, u))));
  return [r, u, v.cross(r, u)];
}

function matToQuat([c0, c1, c2]) {
  const [m00, m10, m20] = c0;
  const [m01, m11, m21] = c1;
  const [m02, m12, m22] = c2;
  const tr = m00 + m11 + m22;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
}

/** Rotation qui amène le repère `from` (colonnes) sur le repère `to`. */
function alignBases(from, to) {
  const m = [0, 1, 2].map((c) => [0, 1, 2].map((r) => from.reduce((s, _, k) => s + to[k][r] * from[k][c], 0)));
  return q.norm(matToQuat(m));
}

export function parseBvh(text) {
  const tk = text.split(/\s+/).filter(Boolean);
  let i = 0;
  const joints = [];
  const stack = [];
  let width = 0;
  while (tk[i] !== "MOTION") {
    const t = tk[i++];
    if (t === "ROOT" || t === "JOINT") {
      joints.push({ name: tk[i++], parent: stack.at(-1) ?? -1, offset: [0, 0, 0], channels: [], start: 0, end: null });
      stack.push(joints.length - 1);
    } else if (t === "End") {
      i += 3;
      joints[stack.at(-1)].end = [+tk[i++], +tk[i++], +tk[i++]];
      i++;
    } else if (t === "OFFSET") joints[stack.at(-1)].offset = [+tk[i++], +tk[i++], +tk[i++]];
    else if (t === "CHANNELS") {
      const n = +tk[i++];
      const j = joints[stack.at(-1)];
      j.start = width;
      j.channels = tk.slice(i, i + n);
      i += n;
      width += n;
    } else if (t === "}") stack.pop();
  }
  const count = +tk[i + 2];
  const dt = +tk[i + 5];
  i += 6;
  const frames = [];
  for (let f = 0; f < count; f++, i += width) frames.push(tk.slice(i, i + width).map(Number));
  return { joints, frames, dt };
}

const AXES = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };

/** Positions monde de chaque articulation (et de son extrémité `nom:end`) à une image. */
function forward(bvh, frame) {
  const pos = {};
  const rot = [];
  bvh.joints.forEach((j, k) => {
    let local = [0, 0, 0, 1];
    let p = null;
    j.channels.forEach((c, n) => {
      const value = frame[j.start + n];
      if (c.endsWith("rotation")) local = q.mul(local, q.axis(AXES[c[0]], value));
      else (p ??= [0, 0, 0])["XYZ".indexOf(c[0])] = value;
    });
    const parentRot = j.parent < 0 ? [0, 0, 0, 1] : rot[j.parent];
    rot[k] = q.mul(parentRot, local);
    pos[j.name] = j.parent < 0 ? (p ?? j.offset) : v.add(pos[bvh.joints[j.parent].name], q.rot(parentRot, j.offset));
    if (j.end) pos[`${j.name}:end`] = v.add(pos[j.name], q.rot(rot[k], j.end));
  });
  return pos;
}

const SIDE = (map, from, to) => ({ ...map, ...Object.fromEntries(Object.entries(map).map(([k, [a, b]]) => [k.replace(/_l$/, "_r"), [a.replace(from, to), b.replace(from, to)]])) });
/** Os UAL → segment de la mocap dont il prend la direction. */
const SEGMENTS = {
  spine_01: ["ToSpine", "Spine"],
  spine_02: ["Spine", "Spine1"],
  neck_01: ["Neck", "Head"],
  Head: ["Head", "Head:end"],
  ...SIDE(
    {
      clavicle_l: ["LeftShoulder", "LeftArm"],
      upperarm_l: ["LeftArm", "LeftForeArm"],
      lowerarm_l: ["LeftForeArm", "LeftHand"],
      hand_l: ["LeftHand", "LeftHand:end"],
      thigh_l: ["LeftUpLeg", "LeftLeg"],
      calf_l: ["LeftLeg", "LeftFoot"],
      foot_l: ["LeftFoot", "LeftToeBase"],
      ball_l: ["LeftToeBase", "LeftToeBase:end"],
    },
    /^Left/,
    "Right",
  ),
};
/** Os orientés sur deux axes : haut (UAL de l'os A vers l'os B) et droite (de gauche à droite). */
const FRAMES = {
  pelvis: { up: ["Hips", "Spine1"], right: ["LeftUpLeg", "RightUpLeg"], tUp: ["pelvis", "spine_03"], tRight: ["thigh_l", "thigh_r"] },
  spine_03: { up: ["Spine1", "Neck"], right: ["LeftArm", "RightArm"], tUp: ["spine_03", "neck_01"], tRight: ["upperarm_l", "upperarm_r"] },
};
/** Os animés par la mocap ; les autres gardent leur pose d'origine (le mixeur y revient pendant le fondu). */
export const DRIVEN = new Set([...Object.keys(SEGMENTS), ...Object.keys(FRAMES)]);
const KICK = /kick|roundhouse|crescent|capoeira/i;

/**
 * Transpose un clip BVH sur un squelette décrit par ses nœuds (nom, parent, translation et rotation de repos).
 * `spec` : `from`/`to` (secondes) ou impact détecté (`effector`, `length`, impact à `impact` de la durée), `loop`, `yaw` (degrés).
 * Renvoie les temps, les rotations locales par os et la translation du bassin.
 */
export function retarget(bvh, nodes, spec) {
  const byName = new Map(nodes.map((n) => [n.name, n]));
  const order = [];
  const visit = (n) => {
    order.push(n);
    for (const c of nodes) if (c.parent === n.name) visit(c);
  };
  for (const n of nodes) if (!n.parent) visit(n);
  const restWorld = {};
  for (const n of order) {
    const p = n.parent ? restWorld[n.parent] : { r: [0, 0, 0, 1], p: [0, 0, 0] };
    restWorld[n.name] = { r: q.mul(p.r, n.rotation), p: v.add(p.p, q.rot(p.r, n.translation)) };
  }

  const all = bvh.frames.map((f) => forward(bvh, f));
  const len = (a, b, pos) => Math.hypot(...v.sub(pos[b], pos[a]));
  const srcLeg = len("LeftUpLeg", "LeftLeg", all[0]) + len("LeftLeg", "LeftFoot", all[0]);
  const tgtLeg = Math.hypot(...v.sub(restWorld.calf_l.p, restWorld.thigh_l.p)) + Math.hypot(...v.sub(restWorld.foot_l.p, restWorld.calf_l.p));
  const scale = tgtLeg / srcLeg;

  // Fenêtre : bornes données, ou centrée sur l'extension maximale d'un pied ou d'une main (l'impact).
  // Pied : hauteur (la jambe d'appui est aussi tendue) ; poing : distance au haut du buste. Le côté vient du nom de la prise s'il le donne.
  const reach = (name, pos) => (name.endsWith("Foot") ? pos[name][1] : Math.hypot(...v.sub(pos[name], pos.Spine1)));
  let effector = spec.effector;
  if (spec.from === undefined && !effector) {
    const limb = KICK.test(spec.file) ? "Foot" : "Hand";
    const side = spec.file.match(/(Left|Right)(T\d)?\.bvh$/)?.[1];
    const gain = (e) => Math.max(...all.map((p) => reach(e, p))) - reach(e, all[0]);
    effector = side ? `${side}${limb}` : gain(`Left${limb}`) > gain(`Right${limb}`) ? `Left${limb}` : `Right${limb}`;
  }
  let a;
  let b;
  if (spec.from !== undefined) {
    a = Math.round(spec.from / bvh.dt);
    b = Math.min(all.length - 1, Math.round((spec.to ?? (all.length - 1) * bvh.dt) / bvh.dt));
  } else {
    const hit = all.reduce((best, p, k) => (reach(effector, p) > reach(effector, all[best]) ? k : best), 0);
    const n = Math.round((spec.length ?? 1) / bvh.dt);
    a = Math.max(0, hit - Math.round(n * (spec.impact ?? 0.4)));
    b = Math.min(all.length - 1, a + n);
    a = Math.max(0, b - n);
  }
  const step = spec.step ?? 1;
  const frames = all.slice(a, b + 1).filter((_, k, arr) => k % step === 0 || k === arr.length - 1);

  // Cap : le coup part vers +Z (avant du squelette UAL) ; sinon l'avant des hanches à la première image.
  const peak = frames.reduce((best, p) => (effector && reach(effector, p) > reach(effector, best) ? p : best), frames[0]);
  const fwd = effector ? v.sub(peak[effector], peak.Hips) : v.cross([0, 1, 0], v.sub(frames[0].RightUpLeg, frames[0].LeftUpLeg));
  const yaw = Math.atan2(fwd[0], fwd[2]) - ((spec.yaw ?? 0) * Math.PI) / 180;
  const face = q.axis([0, 1, 0], (-yaw * 180) / Math.PI);
  const world = (pos) => Object.fromEntries(Object.entries(pos).map(([k, p]) => [k, q.rot(face, v.scale(p, scale))]));
  const posed = frames.map(world);

  const local = {};
  for (const n of order) local[n.name] = [];
  const pelvis = [];
  const hips0 = posed[0].Hips;
  const drift = v.sub(posed.at(-1).Hips, hips0);
  posed.forEach((pos, k) => {
    const cur = {};
    for (const n of order) {
      const parent = n.parent ? cur[n.parent] : [0, 0, 0, 1];
      const w0 = q.mul(parent, n.rotation);
      let w = w0;
      const fr = FRAMES[n.name];
      const seg = SEGMENTS[n.name];
      if (fr) {
        const inv = q.inv(restWorld[n.name].r);
        const tUp = q.rot(inv, v.sub(restWorld[fr.tUp[1]].p, restWorld[fr.tUp[0]].p));
        const tRight = q.rot(inv, v.sub(restWorld[fr.tRight[1]].p, restWorld[fr.tRight[0]].p));
        w = alignBases(basis(tUp, tRight), basis(v.sub(pos[fr.up[1]], pos[fr.up[0]]), v.sub(pos[fr.right[1]], pos[fr.right[0]])));
      } else if (seg && pos[seg[0]] && pos[seg[1]]) w = q.mul(fromTo(q.rot(w0, [0, 1, 0]), v.norm(v.sub(pos[seg[1]], pos[seg[0]]))), w0);
      cur[n.name] = w;
      local[n.name].push(q.norm(q.mul(q.inv(parent), w)));
    }
    // Bassin : hauteur réelle, déplacement horizontal sans la dérive d'un bout à l'autre du clip (le sim déplace le combattant).
    const t = posed.length > 1 ? k / (posed.length - 1) : 0;
    const d = v.sub(v.sub(pos.Hips, hips0), v.scale([drift[0], 0, drift[2]], t));
    const target = [restWorld.pelvis.p[0] + d[0], pos.Hips[1], restWorld.pelvis.p[2] + d[2]];
    const parent = restWorld[byName.get("pelvis").parent];
    pelvis.push(q.rot(q.inv(parent.r), v.sub(target, parent.p)));
  });

  // Boucle : la fin se fond dans la première pose.
  if (spec.loop) {
    const n = Math.min(posed.length - 1, Math.round(0.3 / (bvh.dt * step)));
    for (let k = 0; k < n; k++) {
      const i = posed.length - n + k;
      const t = (k + 1) / n;
      for (const name of Object.keys(local)) local[name][i] = q.slerp(local[name][i], local[name][0], t);
      pelvis[i] = pelvis[i].map((x, c) => x + (pelvis[0][c] - x) * t);
    }
  }
  const last = b - a;
  const times = posed.map((_, k) => Math.min(k * step, last) * bvh.dt);
  return { times, local, pelvis, effector };
}

/** Enchaîne plusieurs prises transposées ; les premières images de chacune partent de la dernière pose de la précédente. */
export function concat(parts, blend = 3) {
  const out = { times: [], local: {}, pelvis: [], effector: parts[0].effector };
  for (const name of Object.keys(parts[0].local)) out.local[name] = [];
  let offset = 0;
  parts.forEach((p, i) => {
    const dt = p.times[1] - p.times[0];
    p.times.forEach((t, k) => {
      out.times.push(offset + t);
      const w = i > 0 && k < blend ? (k + 1) / (blend + 1) : 1;
      for (const name of Object.keys(p.local)) {
        const prev = out.local[name].at(-1);
        out.local[name].push(w < 1 ? q.slerp(prev, p.local[name][k], w) : p.local[name][k]);
      }
      const prev = out.pelvis.at(-1);
      out.pelvis.push(w < 1 ? prev.map((x, c) => x + (p.pelvis[k][c] - x) * w) : p.pelvis[k]);
    });
    offset += p.times.at(-1) + dt;
  });
  return out;
}
