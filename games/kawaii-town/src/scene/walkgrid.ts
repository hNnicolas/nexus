import * as THREE from "three";
import type { WalkGrid } from "../sim";

/** Au-delà de cette hauteur au-dessus du sol, le décor est ignoré : câbles, toits et balcons ne bouchent pas la rue. */
const CEILING = 3;
/** Plus haute marche franchissable entre deux cases voisines (m). */
const STEP = 0.45;
const SUBSAMPLE = 4;

/**
 * Carte des hauteurs du décor, rendue une fois vue de dessus dans une texture flottante,
 * puis cases praticables par remplissage depuis le point de départ.
 */
export function buildWalkGrid(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  area: { minX: number; maxX: number; minZ: number; maxZ: number; cell: number },
  spawn: { x: number; z: number },
): WalkGrid {
  const cols = Math.ceil((area.maxX - area.minX) / area.cell);
  const rows = Math.ceil((area.maxZ - area.minZ) / area.cell);
  const w = cols * SUBSAMPLE;
  const h = rows * SUBSAMPLE;
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `varying float vY;
      void main(){
        vec4 local = vec4(position, 1.0);
        #ifdef USE_INSTANCING
        local = instanceMatrix * local;
        #endif
        vec4 w = modelMatrix * local;
        vY = w.y;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: "varying float vY; void main(){ gl_FragColor = vec4(vY, 1.0, 0.0, 1.0); }",
  });
  // Eau et bassins (userData.blocker) : rendus comme un mur, jamais praticables.
  const blocker = material.clone();
  blocker.fragmentShader = "void main(){ gl_FragColor = vec4(50.0, 1.0, 0.0, 1.0); }";
  // Caméra orthographique au-dessus de la zone, qui ne voit que ce qui est sous le plafond.
  // Vue vers le bas, « haut » de l'image vers −z : l'axe x de l'image est x, son axe y est −z.
  const camera = new THREE.OrthographicCamera(area.minX, area.maxX, -area.minZ, -area.maxZ, 0, CEILING + 20);
  camera.position.set(0, CEILING, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, -1, 0);
  camera.updateProjectionMatrix();

  const previous = { target: renderer.getRenderTarget(), background: scene.background, fog: scene.fog };
  const clear = renderer.getClearColor(new THREE.Color());
  const clearAlpha = renderer.getClearAlpha();
  // Chaque maillage prend le matériau de hauteur ; le reste (sprites, particules, objets marqués noWalkProbe) est masqué le temps du rendu.
  const restore: (() => void)[] = [];
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.userData.noWalkProbe) {
      const m = o.material;
      o.material = o.userData.blocker ? blocker : material;
      restore.push(() => (o.material = m));
    } else if (o.visible && (o instanceof THREE.Sprite || o instanceof THREE.Points || o instanceof THREE.Line || o.userData.noWalkProbe)) {
      o.visible = false;
      restore.push(() => (o.visible = true));
    }
  });
  scene.background = null;
  scene.fog = null;
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(scene, camera);
  const pixels = new Float32Array(w * h * 4);
  renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
  renderer.setRenderTarget(previous.target);
  renderer.setClearColor(clear, clearAlpha);
  for (const undo of restore) undo();
  scene.background = previous.background;
  scene.fog = previous.fog;
  target.dispose();
  material.dispose();
  blocker.dispose();

  // Hauteur d'une case : le point le plus haut de ses sous-échantillons (un mur fin n'échappe pas à la grille).
  const height = new Float32Array(cols * rows).fill(-99);
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const k = (py * w + px) * 4;
      if (pixels[k + 1]! < 0.5) continue;
      // La ligne 0 de la texture est en bas de l'image : z maximal.
      const c = Math.floor(px / SUBSAMPLE);
      const r = rows - 1 - Math.floor(py / SUBSAMPLE);
      const i = r * cols + c;
      height[i] = Math.max(height[i]!, pixels[k]!);
    }

  const walk = new Uint8Array(cols * rows);
  const start = Math.floor((spawn.z - area.minZ) / area.cell) * cols + Math.floor((spawn.x - area.minX) / area.cell);
  const queue = [start];
  walk[start] = 1;
  while (queue.length) {
    const i = queue.pop()!;
    const c = i % cols;
    const r = (i - c) / cols;
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const j = nr * cols + nc;
      if (walk[j] || height[j]! < -50 || Math.abs(height[j]! - height[i]!) > STEP) continue;
      walk[j] = 1;
      queue.push(j);
    }
  }
  for (let i = 0; i < height.length; i++) if (height[i]! < -50) height[i] = 0;
  return { minX: area.minX, minZ: area.minZ, cell: area.cell, cols, rows, walk, height };
}
