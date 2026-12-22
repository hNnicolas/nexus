import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

export interface PbrSet {
  map: THREE.Texture;
  normalMap?: THREE.Texture;
  roughnessMap?: THREE.Texture;
}

export interface KartAssets {
  /** Racines nommées d'après les fichiers du pack : kart-oobi, kart-oodi… */
  karts: THREE.Object3D | null;
  /** Kart futuriste du joueur (Sketchfab, CC BY), sans pilote. */
  atomic: THREE.Object3D | null;
  /** Modules KayKit (basemodule_A, landingpad_large…) et modèles Sketchfab (scifi_tower, scifi_laser_barrier, scifi_terminal). */
  props: THREE.Object3D | null;
  /** Modèles des objets lancés : drone traqueur et mine. */
  items: { drone: THREE.Object3D | null; mine: THREE.Object3D | null };
  /** Pilotes glTF par identifiant de fichier (characters/<id>.glb). */
  characters: Record<string, THREE.Object3D | null>;
  asphalt: PbrSet | null;
  ground: PbrSet | null;
  dispose(): void;
}

/** Charge les modèles et textures du kart ; un asset manquant vaut null et le rendu retombe sur la géométrie du code. */
export async function loadKartAssets(
  base: string,
  opts: { anisotropy: number; lite: boolean; characters: readonly string[]; style: "neon" | "day" },
): Promise<KartAssets> {
  const disposables: { dispose(): void }[] = [];
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const textures = new THREE.TextureLoader();

  const model = (path: string) =>
    gltf.loadAsync(`${base}/${path}`).then(
      (g) => {
        g.scene.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            disposables.push(o.geometry);
            for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
              disposables.push(m);
              if (m.map) disposables.push(m.map);
            }
          }
        });
        g.scene.animations = g.animations;
        return g.scene;
      },
      (err: unknown) => {
        console.warn(`kart: ${path} indisponible`, err);
        return null;
      },
    );

  const texture = (path: string, srgb: boolean) =>
    textures.loadAsync(`${base}/${path}`).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = opts.anisotropy;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      disposables.push(t);
      return t;
    });

  const pbr = async (id: string): Promise<PbrSet | null> => {
    try {
      if (opts.lite) return { map: await texture(`textures/${id}_diff.webp`, true) };
      const [map, normalMap, roughnessMap] = await Promise.all([
        texture(`textures/${id}_diff.webp`, true),
        texture(`textures/${id}_nor.webp`, false),
        texture(`textures/${id}_rough.webp`, false),
      ]);
      return { map, normalMap, roughnessMap };
    } catch (err) {
      console.warn(`kart: texture ${id} indisponible`, err);
      return null;
    }
  };

  // Seul le décor du circuit choisi est téléchargé ; tout part en parallèle.
  const decor = opts.style === "day"
      ? (["kenney_racing_kit", "track_cones", "track_safety_rail", "track_fence", "kenney_mini_characters", "kenney_city_roads", "kenney_watercraft", "kenney_nature_rocks"] as const) : (["kaykit_space_base_bits", "scifi_tower", "scifi_laser_barrier", "scifi_terminal", "scifi_gate", "quad_drone", "track_cones", "track_safety_rail", "track_fence", "kenney_racing_kit", "kenney_mini_characters", "kenney_city_roads"] as const);
  const [karts, atomic, asphalt, ground, drone, mine, characterList, decorList] = await Promise.all([
    model("vehicles/kenney_car_kit.glb"),
    model("vehicles/atomic_go_kart.glb"),
    pbr("asphalt_track"),
    opts.style === "day" ? Promise.resolve(null) : pbr("cracked_red_ground"),
    model("items/scifi_drone.glb"),
    model("items/thorned_mine.glb"),
    Promise.all(opts.characters.map((id) => model(`characters/${id}.glb`))),
    Promise.all(decor.map((id) => model(`props/${id}.glb`))),
  ]);
  const characters = Object.fromEntries(opts.characters.map((id, i) => [id, characterList[i] ?? null]));
  // Une seule racine de décor : le monde y cherche chaque modèle par son nom.
  const loaded: THREE.Object3D[] = [];
  decorList.forEach((scene, i) => {
    if (!scene) return;
    scene.name = decor[i]!;
    loaded.push(scene);
  });
  const props = loaded.length ? new THREE.Group().add(...loaded) : null;
  return {
    karts,
    atomic,
    characters,
    items: { drone, mine },
    props,
    asphalt,
    ground,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
