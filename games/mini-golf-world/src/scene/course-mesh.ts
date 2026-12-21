import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  floorBox,
  rampBox,
  surfaceHeight,
  toWorld,
  wallBox,
  type BoxTransform,
  type CourseDef,
  type HoleDef,
  type SpinnerPiece,
} from "../course";
import { CUP_RADIUS } from "../rules";
import { boxWithWorldUVs, type PbrSet } from "./materials";

export interface HoleVisual {
  flag: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  flagBack: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  flagRest: Float32Array;
}

export interface CourseVisual {
  group: THREE.Group;
  holes: HoleVisual[];
  spinners: { piece: SpinnerPiece; mesh: THREE.Object3D }[];
  update(time: number): void;
  dispose(): void;
}

function placeBox(mesh: THREE.Mesh, box: BoxTransform) {
  mesh.position.set(...box.center);
  mesh.quaternion.set(...box.rotation);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function flagTexture(n: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 96;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ff5a4e";
  ctx.fillRect(0, 0, 128, 96);
  ctx.fillStyle = "#fff7ec";
  ctx.font = "bold 60px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(n), 64, 52);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface CourseLook {
  borders: { tint: string; trim: string };
  neon?: readonly string[] | undefined;
}

export function buildCourseVisual(course: CourseDef, green: THREE.Material, wood: PbrSet, look: CourseLook): CourseVisual {
  const group = new THREE.Group();
  group.name = "course";
  const woodMat = new THREE.MeshStandardMaterial({ ...wood, color: look.borders.tint });
  const trimMat = new THREE.MeshStandardMaterial({ color: look.borders.trim, roughness: 0.55 });
  // Bandes néon : géométries regroupées par couleur puis fusionnées, un draw call par couleur.
  const neonParts = new Map<string, THREE.BufferGeometry[]>();
  const cupMat = new THREE.MeshBasicMaterial({ color: "#05070a" });
  const poleMat = new THREE.MeshStandardMaterial({ color: "#f5f5f0", roughness: 0.3, metalness: 0.2 });
  const teeMat = new THREE.MeshStandardMaterial({ color: "#1f6b35", roughness: 0.95 });
  const capMat = new THREE.MeshStandardMaterial({ color: "#ff5a4e", roughness: 0.5 });
  const disposables: { dispose(): void }[] = [woodMat, trimMat, cupMat, poleMat, teeMat, capMat];
  const holes: HoleVisual[] = [];
  const spinners: CourseVisual["spinners"] = [];

  const surfaceMaterials = [woodMat, woodMat, green, woodMat, woodMat, woodMat];

  course.holes.forEach((hole, index) => {
    for (const piece of hole.pieces) {
      if (piece.kind === "floor" || piece.kind === "ramp") {
        const box = piece.kind === "floor" ? floorBox(hole, piece) : rampBox(hole, piece);
        const [hx, hy, hz] = box.half;
        const geo = boxWithWorldUVs(hx * 2, hy * 2, hz * 2, 1.2);
        disposables.push(geo);
        group.add(placeBox(new THREE.Mesh(geo, surfaceMaterials), box));
      } else if (piece.kind === "wall") {
        const box = wallBox(hole, piece);
        const [hx, hy, hz] = box.half;
        const geo = boxWithWorldUVs(hx * 2, hy * 2, hz * 2, 0.9);
        disposables.push(geo);
        group.add(placeBox(new THREE.Mesh(geo, woodMat), box));
        const color = look.neon?.[index % look.neon.length];
        if (color) {
          const strip = new THREE.BoxGeometry(hx * 2 + 0.01, 0.025, hz * 2 + 0.02);
          const m = new THREE.Matrix4().compose(
            new THREE.Vector3(box.center[0], box.center[1] + hy + 0.0125, box.center[2]),
            new THREE.Quaternion(...box.rotation),
            new THREE.Vector3(1, 1, 1),
          );
          strip.applyMatrix4(m);
          neonParts.set(color, [...(neonParts.get(color) ?? []), strip]);
        }
      } else if (piece.kind === "post") {
        const [x, z] = toWorld(hole, piece.at);
        const geo = new THREE.CylinderGeometry(piece.radius, piece.radius * 1.08, 0.3, 24);
        disposables.push(geo);
        const post = new THREE.Mesh(geo, trimMat);
        post.position.set(x, piece.base + 0.15, z);
        post.castShadow = true;
        group.add(post);
      } else if (piece.kind === "spinner") {
        const [x, z] = toWorld(hole, piece.at);
        const hubGeo = new THREE.CylinderGeometry(0.09, 0.12, 0.4, 20);
        const barGeo = boxWithWorldUVs(piece.length, 0.12, 0.09, 0.6);
        const capGeo = new THREE.ConeGeometry(0.16, 0.18, 20);
        disposables.push(hubGeo, barGeo, capGeo);
        const hub = new THREE.Mesh(hubGeo, trimMat);
        hub.position.set(x, piece.base + 0.2, z);
        const cap = new THREE.Mesh(capGeo, capMat);
        cap.position.set(x, piece.base + 0.49, z);
        const bar = new THREE.Mesh(barGeo, woodMat);
        bar.position.set(x, piece.base + 0.11, z);
        for (const m of [hub, cap, bar]) m.castShadow = true;
        group.add(hub, cap, bar);
        spinners.push({ piece, mesh: bar });
      }
    }

    holes.push(buildPin(group, hole, index + 1, cupMat, poleMat, teeMat, disposables));
  });

  for (const [color, parts] of neonParts) {
    const merged = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = "neon";
    group.add(mesh);
    disposables.push(merged, mat);
  }

  return {
    group,
    holes,
    spinners,
    update(time) {
      for (const h of holes) waveFlag(h, time);
    },
    dispose() {
      for (const d of disposables) d.dispose();
      for (const h of holes) {
        h.flag.geometry.dispose();
        h.flagBack.geometry.dispose();
        h.flag.material.map?.dispose();
        h.flag.material.dispose();
        h.flagBack.material.dispose();
      }
    },
  };
}

function buildPin(
  group: THREE.Group,
  hole: HoleDef,
  number: number,
  cupMat: THREE.Material,
  poleMat: THREE.Material,
  teeMat: THREE.Material,
  disposables: { dispose(): void }[],
): HoleVisual {
  const [cx, cz] = toWorld(hole, hole.cup);
  const cy = surfaceHeight(hole, hole.cup) ?? 0;
  const cupGeo = new THREE.CircleGeometry(CUP_RADIUS, 32);
  cupGeo.rotateX(-Math.PI / 2);
  const cup = new THREE.Mesh(cupGeo, cupMat);
  cup.position.set(cx, cy + 0.003, cz);
  const rimGeo = new THREE.RingGeometry(CUP_RADIUS, CUP_RADIUS + 0.025, 32);
  rimGeo.rotateX(-Math.PI / 2);
  const rim = new THREE.Mesh(rimGeo, poleMat);
  rim.position.set(cx, cy + 0.004, cz);

  const poleGeo = new THREE.CylinderGeometry(0.012, 0.012, 1.1, 8);
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.set(cx, cy + 0.55, cz);
  pole.castShadow = true;

  const flagGeo = new THREE.PlaneGeometry(0.42, 0.3, 10, 4);
  flagGeo.translate(0.21, 0, 0);
  const map = flagTexture(number);
  const flag = new THREE.Mesh(flagGeo, new THREE.MeshStandardMaterial({ map, roughness: 0.8 }));
  // Le revers partage les sommets animés mais avec des UV miroir : le numéro reste lisible des deux côtés.
  const backGeo = new THREE.BufferGeometry();
  backGeo.setIndex(flagGeo.getIndex());
  backGeo.setAttribute("position", flagGeo.getAttribute("position"));
  backGeo.setAttribute("normal", flagGeo.getAttribute("normal"));
  const uvs = (flagGeo.getAttribute("uv") as THREE.BufferAttribute).clone();
  for (let i = 0; i < uvs.count; i++) uvs.setX(i, 1 - uvs.getX(i));
  backGeo.setAttribute("uv", uvs);
  const flagBack = new THREE.Mesh(backGeo, new THREE.MeshStandardMaterial({ map, roughness: 0.8, side: THREE.BackSide }));
  for (const m of [flag, flagBack]) {
    m.position.set(cx + 0.012, cy + 0.95, cz);
    m.castShadow = true;
  }

  const [tx, tz] = toWorld(hole, hole.tee);
  const ty = surfaceHeight(hole, hole.tee) ?? 0;
  const teeGeo = new THREE.BoxGeometry(0.5, 0.012, 0.36);
  const tee = new THREE.Mesh(teeGeo, teeMat);
  tee.position.set(tx, ty + 0.006, tz);
  tee.receiveShadow = true;

  disposables.push(cupGeo, rimGeo, poleGeo, teeGeo);
  group.add(cup, rim, pole, flag, flagBack, tee);
  const rest = new Float32Array((flagGeo.getAttribute("position") as THREE.BufferAttribute).array);
  return { flag, flagBack, flagRest: rest };
}

function waveFlag(h: HoleVisual, time: number) {
  const pos = h.flag.geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = h.flagRest[i * 3]!;
    pos.setZ(i, Math.sin(time * 4 - x * 12) * 0.04 * (x / 0.42));
  }
  pos.needsUpdate = true;
  h.flag.geometry.computeVertexNormals();
  h.flagBack.geometry.setAttribute("normal", h.flag.geometry.getAttribute("normal"));
}
