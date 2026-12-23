import * as THREE from "three";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { StallId, StampId } from "../sim";

/** Nord = +z. La caméra regarde vers le nord : l'est (droite de l'écran) est vers −x. */
export const AREA = { minX: -96, maxX: 96, minZ: -92, maxZ: 122, cell: 0.5 };
const ROAD = 8;
const STREET_LENGTH = 50;
const SOUTH_ROAD = -40;
const NORTH_ROAD = 40;
const SIDE_ROAD = 32;
const TRAIN_Z = -96;

export type CityModels = Record<
  | "street"
  | "oldTown"
  | "station"
  | "pagoda"
  | "bellHall"
  | "torii"
  | "shrineBridge"
  | "kawazuya"
  | "inakaya"
  | "shibuya"
  | "neon"
  | "neonLettering"
  | "hachiko"
  | "train"
  | "toro"
  | "andon"
  | "stoneLantern"
  | "paperLantern"
  | "sakura"
  | "maple"
  | "pole"
  | "flower"
  | "truck"
  | "yatai"
  | "kakigori"
  | "vending"
  | "restaurantBits",
  GLTF | null
>;

export interface City {
  spawn: { x: number; z: number };
  stalls: { id: StallId; x: number; z: number; sign: number }[];
  stamps: { id: StampId; x: number; z: number }[];
  vending: { x: number; z: number }[];
  /** Matériaux des lanternes, allumés au crépuscule. */
  glow: THREE.MeshStandardMaterial[];
  ground: THREE.MeshStandardMaterial[];
  /** Matériaux des arbres, que le vent fait onduler. */
  wind: THREE.Material[];
  trees: { x: number; z: number }[];
  districts: { name: string; x: number; z: number }[];
  /** Fait avancer la rame de métro. */
  update(time: number): void;
  /** Coin de pique-nique : emplacements de départ des habitants. */
  hangouts: { x: number; z: number }[];
}

interface PutOptions {
  x: number;
  z: number;
  rot?: number;
  /** Une seule de ces trois mesures : hauteur visée, plus grande longueur au sol visée, ou échelle brute. */
  height?: number;
  length?: number;
  scale?: number;
  /** Diorama : le niveau de la rue (médiane des points les plus bas) est ramené à y = 0, au lieu du bas du modèle. */
  level?: boolean;
  shadow?: boolean;
  tint?: string;
}

export function buildCity(root: THREE.Object3D, models: CityModels, lowPower: boolean, keep: <T extends { dispose(): void }>(d: T) => T): City {
  const glow: THREE.MeshStandardMaterial[] = [];
  const tinted = new Map<string, THREE.Material>();

  const put = (gltf: GLTF | THREE.Object3D | null | undefined, o: PutOptions) => {
    if (!gltf) return null;
    const src = gltf instanceof THREE.Object3D ? gltf : gltf.scene;
    const obj = src.clone(true);
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const s = o.scale ?? (o.height ? o.height / (size.y || 1) : o.length ? o.length / (Math.max(size.x, size.z) || 1) : 1);
    const c = box.getCenter(new THREE.Vector3());
    let floor = box.min.y;
    if (o.level) floor = streetLevel(obj, box);
    obj.scale.multiplyScalar(s);
    obj.position.set(-c.x * s, -floor * s, -c.z * s);
    const pivot = new THREE.Group();
    pivot.add(obj);
    pivot.position.set(o.x, 0, o.z);
    pivot.rotation.y = o.rot ?? 0;
    pivot.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      m.castShadow = !lowPower && o.shadow !== false;
      m.receiveShadow = true;
      if (o.tint) {
        const key = `${o.tint}:${(m.material as THREE.Material).uuid}`;
        let mat = tinted.get(key);
        if (!mat) {
          mat = keep((m.material as THREE.MeshStandardMaterial).clone());
          (mat as THREE.MeshStandardMaterial).color.multiply(new THREE.Color(o.tint));
          tinted.set(key, mat);
        }
        m.material = mat;
      }
    });
    root.add(pivot);
    return pivot;
  };

  /** Arbre : sa position sert aux pétales, ses matériaux au vent. */
  const trees: { x: number; z: number }[] = [];
  const wind = new Set<THREE.Material>();
  const tree = (gltf: GLTF | null, o: PutOptions) => {
    const p = put(gltf, o);
    if (!p) return null;
    trees.push({ x: o.x, z: o.z });
    p.traverse((m) => m instanceof THREE.Mesh && wind.add(m.material as THREE.Material));
    return p;
  };

  /** Lanterne qui s'allume le soir : ses matériaux deviennent émissifs (partagés entre toutes les copies). */
  const lit = new Set<THREE.Material>();
  const lantern = (gltf: GLTF | null, o: PutOptions, color = "#ffb45c") => {
    const p = put(gltf, { ...o, shadow: false });
    p?.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (lit.has(mat) || !("emissive" in mat)) return;
      lit.add(mat);
      mat.emissive = new THREE.Color(color);
      mat.emissiveIntensity = 0;
      glow.push(mat);
    });
    return p;
  };

  /** Guirlandes de chōchin rouges et blancs : une instance par lanterne, fil en ligne (ignoré par la grille de marche). */
  const chochinMat = keep(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6, emissive: new THREE.Color("#ffb070"), emissiveIntensity: 0 }));
  glow.push(chochinMat);
  const wireMat = keep(new THREE.LineBasicMaterial({ color: "#3a2a22" }));
  const garlands = (spans: [number, number][][]) => {
    const pts: THREE.Vector3[][] = [];
    for (const [[ax, az], [bx, bz]] of spans as [[number, number], [number, number]][]) {
      const len = Math.hypot(bx - ax, bz - az);
      const n = Math.max(2, Math.round(len / 1.6));
      const row: THREE.Vector3[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        row.push(new THREE.Vector3(ax + (bx - ax) * t, 4.2 - Math.sin(Math.PI * t) * Math.min(1, len / 20), az + (bz - az) * t));
      }
      pts.push(row);
    }
    const count = pts.reduce((a, r) => a + r.length, 0);
    const mesh = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.26, 10, 8).scale(1, 1.35, 1)), chochinMat, count);
    const m = new THREE.Matrix4();
    const red = new THREE.Color("#e8403a");
    const white = new THREE.Color("#fff4e0");
    let k = 0;
    for (const row of pts) {
      for (const p of row) {
        mesh.setMatrixAt(k, m.makeTranslation(p.x, p.y - 0.4, p.z));
        mesh.setColorAt(k, k % 2 ? white : red);
        k++;
      }
      const wire = new THREE.Line(keep(new THREE.BufferGeometry().setFromPoints(row)), wireMat);
      root.add(wire);
    }
    mesh.userData.noWalkProbe = true;
    root.add(mesh);
  };

  /** Bannière nobori : mât et tissu vertical avec quelques caractères peints. */
  const poleMat = keep(new THREE.MeshStandardMaterial({ color: "#5a4636", roughness: 0.9 }));
  const poleGeo = keep(new THREE.CylinderGeometry(0.05, 0.05, 4.2, 6).translate(0, 2.1, 0));
  const clothGeo = keep(new THREE.PlaneGeometry(0.8, 2.8).translate(0.45, 2.6, 0));
  const clothMats = new Map<string, THREE.Material>();
  const nobori = (x: number, z: number, text: string, color: string) => {
    const key = `${text}:${color}`;
    let mat = clothMats.get(key);
    if (!mat) {
      const c = document.createElement("canvas");
      c.width = 64;
      c.height = 224;
      const g = c.getContext("2d")!;
      g.fillStyle = color;
      g.fillRect(0, 0, 64, 224);
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, 64, 14);
      g.font = "bold 40px 'Hiragino Sans', 'Noto Sans JP', 'Yu Gothic', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      const chars = [...text];
      const step = Math.min(48, 190 / chars.length);
      chars.forEach((ch, i) => g.fillText(ch, 32, 24 + step * (i + 0.5)));
      const map = keep(new THREE.CanvasTexture(c));
      map.colorSpace = THREE.SRGBColorSpace;
      mat = keep(new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.9 }));
      clothMats.set(key, mat);
    }
    const g = new THREE.Group();
    g.add(new THREE.Mesh(poleGeo, poleMat), new THREE.Mesh(clothGeo, mat));
    g.position.set(x, 0, z);
    // Tissu tourné vers la caméra (au sud), légèrement de biais pour rester lisible.
    g.rotation.y = Math.PI + (x > 0 ? -0.5 : 0.5);
    g.children[1]!.castShadow = !lowPower;
    root.add(g);
  };

  // Sol pavé, routes et passages piétons.
  const paving = keep(new THREE.MeshStandardMaterial({ color: "#e9dccb", roughness: 0.95 }));
  const asphalt = keep(new THREE.MeshStandardMaterial({ color: "#5d5f6b", roughness: 0.9 }));
  const stone = keep(new THREE.MeshStandardMaterial({ color: "#cdb8a0", roughness: 1 }));
  const lawn = keep(new THREE.MeshStandardMaterial({ color: "#a7d98b", roughness: 1 }));
  const paint = keep(new THREE.MeshStandardMaterial({ color: "#f7f4ef", roughness: 0.8 }));
  const water = keep(new THREE.MeshStandardMaterial({ color: "#6cc4d8", roughness: 0.15, metalness: 0.1 }));
  const plane = (w: number, d: number, x: number, z: number, y: number, mat: THREE.Material, blocker = false) => {
    const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2)), mat);
    m.position.set(x, y, z);
    m.receiveShadow = true;
    m.userData.blocker = blocker;
    root.add(m);
    return m;
  };
  plane(AREA.maxX - AREA.minX + 120, AREA.maxZ - AREA.minZ + 120, 0, (AREA.minZ + AREA.maxZ) / 2, 0, paving);
  plane(AREA.maxX - AREA.minX, ROAD, 0, SOUTH_ROAD, 0.01, asphalt);
  plane(AREA.maxX - AREA.minX, ROAD, 0, NORTH_ROAD, 0.01, asphalt);
  for (const x of [SIDE_ROAD, -SIDE_ROAD]) plane(ROAD, NORTH_ROAD - SOUTH_ROAD, x, 0, 0.012, asphalt);
  /** Passage piéton : bandes blanches perpendiculaires au sens de la route. */
  const zebra = (x: number, z: number, along: "x" | "z", width = ROAD) => {
    for (let k = -3; k <= 3; k++) {
      const off = k * 1.1;
      if (along === "x") plane(0.6, width - 1, x + off, z, 0.02, paint);
      else plane(width - 1, 0.6, x, z + off, 0.02, paint);
    }
  };
  for (const x of [SIDE_ROAD, -SIDE_ROAD]) for (const z of [SOUTH_ROAD, NORTH_ROAD]) {
    zebra(x, z + (z > 0 ? -ROAD + 1 : ROAD - 1), "z", ROAD);
    zebra(x + (x > 0 ? -ROAD + 1 : ROAD - 1), z, "x", ROAD);
  }
  zebra(0, SOUTH_ROAD, "x");
  zebra(0, NORTH_ROAD, "x");
  // Carrefour des néons : passage en croix au milieu du quartier est.
  plane(22, 22, -62, 0, 0.011, asphalt);
  for (const z of [-8, 8]) zebra(-62, z, "z", 20);
  for (const x of [-54, -70]) zebra(x, 0, "x", 20);

  // Rue commerçante (shōtengai) au centre.
  put(models.street, { x: 0, z: 0, length: STREET_LENGTH, level: true });

  // Place de la gare au sud : Hachikō, food truck, terrasse.
  plane(36, 14, 0, -30, 0.008, stone);
  put(models.hachiko, { x: 9, z: -31, height: 2.6, rot: Math.PI });
  put(models.truck, { x: -12, z: -31, height: 3.4, rot: Math.PI / 2 });
  const bits = models.restaurantBits?.scene;
  const bit = (name: string, x: number, z: number, h: number, rot = 0) => put(bits?.children.find((c) => c.name === name), { x, z, height: h, rot });
  for (const [x, z] of [[-3, -27], [2, -33], [-6, -34]] as const) {
    bit("table_round_A_decorated", x, z, 0.85);
    bit("chair_A", x + 1, z, 0.95, -Math.PI / 2);
    bit("chair_A", x - 1, z, 0.95, Math.PI / 2);
  }
  bit("crate_carrots", -15.5, -28, 0.7);
  bit("crate_tomatoes", -15.5, -26.8, 0.7);
  bit("menu", -9, -27, 1.2, Math.PI / 4);

  // Quartier de la gare, plus au sud.
  put(models.station, { x: 0, z: -66, length: 34, level: true, rot: Math.PI });
  // Voie du métro au sud de la ville, hors de la zone praticable.
  const ballast = new THREE.Mesh(keep(new THREE.BoxGeometry(400, 0.5, 4)), keep(new THREE.MeshStandardMaterial({ color: "#8c8378", roughness: 1 })));
  ballast.position.set(0, 0.25, TRAIN_Z);
  root.add(ballast);
  const railMat = keep(new THREE.MeshStandardMaterial({ color: "#9aa0a8", metalness: 0.7, roughness: 0.4 }));
  for (const dz of [-0.75, 0.75]) {
    const rail = new THREE.Mesh(keep(new THREE.BoxGeometry(400, 0.15, 0.12)), railMat);
    rail.position.set(0, 0.57, TRAIN_Z + dz);
    root.add(rail);
  }
  const train = put(models.train, { x: 0, z: TRAIN_Z, height: 3.4, shadow: false });
  if (train) train.userData.dynamic = true;
  const trainLength = train ? new THREE.Box3().setFromObject(train).getSize(new THREE.Vector3()).x : 0;
  if (train) train.position.y = 0.5;

  // Place nord : yatai, fleuriste, lanternes de papier.
  plane(36, 14, 0, 30, 0.008, stone);
  put(models.yatai, { x: 12, z: 31, height: 2.8, rot: Math.PI / 2 });
  put(models.flower, { x: -11, z: 31, height: 5.5, rot: -Math.PI / 2 });
  for (const x of [-4, 4]) lantern(models.paperLantern, { x, z: 26, height: 1.3 });

  // Colline du sanctuaire : grand torii, allée de tōrō, bassin et pont, pagode, pavillon de la cloche, momiji.
  plane(14, 70, 0, 82, 0.009, stone);
  put(models.torii, { x: 0, z: 52, height: 13, rot: 0 });
  for (let z = 58; z <= 110; z += 7) for (const x of [-5, 5]) lantern(models.toro, { x, z, height: 2.2 }, "#ffcf7a");
  plane(30, 12, 0, 76, 0.03, water, true);
  put(models.shrineBridge, { x: 0, z: 76, length: 14, rot: Math.PI / 2 });
  put(models.pagoda, { x: -20, z: 102, height: 24 });
  put(models.bellHall, { x: 22, z: 98, length: 24, rot: Math.PI / 2 });
  put(models.kakigori, { x: 11, z: 64, height: 2.8, rot: -Math.PI / 2 });
  for (const [x, z] of [[-14, 62], [-24, 70], [-22, 86], [-34, 96], [18, 74], [28, 84], [34, 110], [-8, 116], [10, 118], [-36, 112]] as const)
    models.maple ? tree(models.maple, { x, z, height: 6, rot: x * 0.3 }) : tree(models.sakura, { x, z, height: 7, rot: x * 0.3, tint: "#ff8a5c" });
  for (const [x, z] of [[-26, 56], [26, 56]] as const) put(models.stoneLantern, { x, z, height: 1.8 });

  // Vieille ville à l'ouest (+x) : maisons et canal, restaurant Kawazuya.
  put(models.oldTown, { x: 64, z: 4, length: 48, level: true });
  put(models.kawazuya, { x: 44, z: SOUTH_ROAD + 13, length: 14, rot: Math.PI, level: true });
  plane(18, 10, 64, 32, 0.008, lawn);
  for (const [x, z] of [[40, 26], [52, 30], [74, 30], [86, 26]] as const) tree(models.sakura, { x, z, height: 6.5, rot: x });
  for (const x of [44, 58, 72, 86]) lantern(models.andon, { x, z: SOUTH_ROAD + ROAD / 2 + 1, height: 1.2 });

  // Quartier des néons à l'est (−x) : boutiques, soba Inakaya, enseignes lumineuses.
  put(models.shibuya, { x: -62, z: -22, length: 26, level: true });
  put(models.inakaya, { x: -48, z: 22, length: 13, rot: Math.PI / 2, level: true });
  put(models.shibuya, { x: -78, z: 20, length: 26, rot: Math.PI, level: true });
  const neon = lantern(models.neon, { x: -76, z: -6, length: 9, rot: -Math.PI / 2 }, "#ff5fd2");
  if (neon) neon.position.y = 3.2;
  const letters = lantern(models.neonLettering, { x: -47, z: -10, length: 6, rot: Math.PI / 2 }, "#7cf0ff");
  if (letters) letters.position.y = 3.4;

  // Mobilier : poteaux électriques et cerisiers le long des routes, lampes andon, distributeurs.
  // Poteaux côté nord des routes : la caméra, au sud du joueur, ne passe jamais derrière.
  for (let x = -88; x <= 88; x += 22) {
    if (Math.abs(x) > 14) put(models.pole, { x, z: SOUTH_ROAD + ROAD / 2 + 1, height: 7, shadow: false });
    if (Math.abs(x + 11) > 10) put(models.pole, { x: x + 11, z: NORTH_ROAD + ROAD / 2 + 1, height: 7, shadow: false });
  }
  for (const z of [-24, -8, 8, 24]) for (const x of [SIDE_ROAD - ROAD / 2 - 2, -SIDE_ROAD + ROAD / 2 + 2]) tree(models.sakura, { x, z, height: 6, rot: z });
  for (const z of [-20, 0, 20]) for (const x of [SIDE_ROAD + ROAD / 2 + 1, -SIDE_ROAD - ROAD / 2 - 1]) lantern(models.andon, { x, z, height: 1.2 });
  const vending = [
    { x: -20, z: 34 },
    { x: -50, z: -6 },
    { x: 40, z: -30 },
  ];
  put(models.vending, { x: vending[0]!.x - 1, z: vending[0]!.z, height: 1.9, rot: Math.PI / 2 });
  put(models.vending, { x: vending[1]!.x, z: vending[1]!.z - 1, height: 1.9, rot: 0 });
  put(models.vending, { x: vending[2]!.x + 1, z: vending[2]!.z, height: 1.9, rot: -Math.PI / 2 });

  // Matsuri : allée de stands le long du chemin du sanctuaire, guirlandes de chōchin, bannières nobori.
  const fair = lowPower ? [88, 104] : [88, 95, 102, 109];
  fair.forEach((z, i) => {
    const kaki = i % 2 === 1;
    put(kaki ? models.kakigori : models.yatai, { x: -10, z, height: 2.6, rot: kaki ? Math.PI / 2 : -Math.PI / 2 });
    put(kaki ? models.yatai : models.kakigori, { x: 10, z: z + 3, height: 2.6, rot: kaki ? Math.PI / 2 : -Math.PI / 2 });
  });
  garlands([
    [[-6.5, 56], [-6.5, 70]],
    [[6.5, 56], [6.5, 70]],
    [[-6.5, 84], [-6.5, 114]],
    [[6.5, 84], [6.5, 114]],
    [[-7, 25], [7, 25]],
    [[-7, -25], [7, -25]],
    [[-74, -8], [-50, -8]],
    [[-74, 8], [-50, 8]],
    [[44, 22], [86, 22]],
  ]);
  const banners = ["祭", "団子", "焼きそば", "ラムネ", "たこ焼き", "かき氷"];
  let b = 0;
  for (let z = 58; z <= 112; z += lowPower ? 18 : 9)
    for (const x of [-7.8, 7.8]) nobori(x, z, banners[b++ % banners.length]!, b % 3 === 0 ? "#2b4a8c" : "#d63b3b");
  for (const [x, z] of [[-17, 26], [17, 26], [-17, -26], [17, -26], [-50, 12], [-74, -12], [42, 18], [86, 18]] as const)
    nobori(x, z, banners[b++ % banners.length]!, b % 2 ? "#d63b3b" : "#2b4a8c");

  // Pâtés de maisons supplémentaires : la ville s'étend jusqu'à la lisière.
  if (!lowPower) {
    put(models.oldTown, { x: 64, z: 84, length: 44, rot: Math.PI, level: true });
    put(models.oldTown, { x: 64, z: -66, length: 40, rot: Math.PI / 2, level: true });
    put(models.shibuya, { x: -64, z: 66, length: 26, rot: Math.PI, level: true });
    put(models.inakaya, { x: -64, z: 100, length: 14, rot: -Math.PI / 2, level: true });
    put(models.shibuya, { x: -62, z: -66, length: 26, level: true });
    put(models.kawazuya, { x: -34, z: -66, length: 12, rot: Math.PI / 2, level: true });
  }

  // Places plus animées : terrasse au nord, caisses et paniers, lanternes de papier.
  for (const [x, z] of [[-2, 33], [3, 28]] as const) {
    bit("table_round_A_decorated", x, z, 0.85);
    bit("chair_A", x + 1, z, 0.95, -Math.PI / 2);
    bit("chair_A", x - 1, z, 0.95, Math.PI / 2);
  }
  bit("crate_carrots", 15.5, 34, 0.7);
  bit("crate_tomatoes", 15.5, 35.2, 0.7);
  for (const x of [-14, 14]) lantern(models.paperLantern, { x, z: -24, height: 1.3 });
  for (const [x, z] of [[-17, -34], [17, -34], [-17, 34], [17, 34]] as const) put(models.stoneLantern, { x, z, height: 1.4 });

  // Lisière : rangée de cerisiers tout autour de la ville.
  for (let x = AREA.minX + 4; x <= AREA.maxX - 4; x += 9) {
    tree(models.sakura, { x, z: AREA.minZ + 3, height: 6, rot: x });
    tree(models.sakura, { x, z: AREA.maxZ - 3, height: 6, rot: -x, tint: "#ff8a5c" });
  }
  for (let z = AREA.minZ + 12; z <= AREA.maxZ - 12; z += 9) {
    tree(models.sakura, { x: AREA.minX + 3, z, height: 6, rot: z });
    tree(models.sakura, { x: AREA.maxX - 3, z, height: 6, rot: -z });
  }

  return {
    spawn: { x: 0, z: -36 },
    // Points de service, devant le comptoir de chaque stand ; « sign » : hauteur de l'enseigne flottante.
    stalls: [
      { id: "truck", x: -8, z: -31, sign: 5 },
      { id: "yatai", x: 8.5, z: 31, sign: 4.6 },
      { id: "kakigori", x: 7.5, z: 64, sign: 4.6 },
      { id: "kawazuya", x: 44, z: SOUTH_ROAD + 6, sign: 9 },
      { id: "inakaya", x: -42, z: 22, sign: 8.5 },
    ],
    stamps: [
      { id: "hachiko", x: 9, z: -28 },
      { id: "torii", x: 0, z: 52 },
      { id: "pagoda", x: -20, z: 90 },
      { id: "kawazuya", x: 64, z: 4 },
      { id: "neon", x: -62, z: 0 },
    ],
    vending,
    glow,
    /** Sols qui blanchissent sous la neige. */
    ground: [paving, lawn],
    wind: [...wind],
    trees,
    districts: [
      { name: "Gare", x: 0, z: -66 },
      { name: "Shōtengai", x: 0, z: 0 },
      { name: "Sanctuaire", x: 0, z: 90 },
      { name: "Vieille ville", x: 64, z: 4 },
      { name: "Néons", x: -62, z: 0 },
    ],
    hangouts: [
      { x: 0, z: -30 },
      { x: 0, z: 30 },
      { x: 0, z: 84 },
      { x: 62, z: 30 },
      { x: -62, z: 4 },
      { x: 44, z: -40 },
      { x: -40, z: -40 },
    ],
    update(time) {
      if (!train) return;
      // Une rame toutes les 36 s, d'ouest en est à 22 m/s.
      const span = AREA.maxX - AREA.minX + trainLength + 80;
      const t = (time % 36) * 22;
      train.position.x = AREA.maxX + trainLength / 2 + 40 - Math.min(t, span);
      train.visible = t < span;
    },
  };
}

/**
 * Niveau de la rue d'un diorama : sous une grille de rayons verticaux, toutes les faces tournées vers le haut sont relevées
 * par fines tranches de hauteur ; la tranche touchée par le plus de rayons est le sol (rues et places couvrent plus de surface que les toits).
 */
function streetLevel(obj: THREE.Object3D, box: THREE.Box3): number {
  const ray = new THREE.Raycaster();
  const bins = new Map<number, number>();
  const n = 16;
  const bin = (box.max.y - box.min.y) / 400 || 0.01;
  for (let i = 1; i < n; i++)
    for (let j = 1; j < n; j++) {
      const x = box.min.x + ((box.max.x - box.min.x) * i) / n;
      const z = box.min.z + ((box.max.z - box.min.z) * j) / n;
      ray.set(new THREE.Vector3(x, box.max.y + 1, z), new THREE.Vector3(0, -1, 0));
      const seen = new Set<number>();
      for (const h of ray.intersectObject(obj, true)) {
        if (!h.face || h.face.normal.clone().transformDirection(h.object.matrixWorld).y < 0.5) continue;
        const k = Math.round(h.point.y / bin);
        if (seen.has(k)) continue;
        seen.add(k);
        bins.set(k, (bins.get(k) ?? 0) + 1);
      }
    }
  let best = box.min.y;
  let count = 0;
  for (const [k, c] of bins) if (c > count) [best, count] = [k * bin, c];
  return best;
}
