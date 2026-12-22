import * as THREE from "three";
import type { WalkGrid } from "../sim";

/**
 * Caméra à la troisième personne : tourne autour du joueur à la souris, au doigt, à la manette ou au clavier.
 * Elle se rapproche quand un mur s'interpose (relevé dans la grille de hauteurs).
 */
export function createOrbit(camera: THREE.PerspectiveCamera, dom: HTMLElement) {
  let yaw = 0;
  let pitch = 0.55;
  let distance = 9;
  let dragging: number | null = null;
  let lastX = 0;
  let lastY = 0;
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  let ready = false;

  const onDown = (e: PointerEvent) => {
    if (dragging !== null) return;
    dragging = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== dragging) return;
    yaw -= (e.clientX - lastX) * 0.006;
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY - lastY) * 0.004, 0.15, 1.2);
    lastX = e.clientX;
    lastY = e.clientY;
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId === dragging) dragging = null;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.01, 4, 18);
  };
  dom.addEventListener("pointerdown", onDown);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  dom.addEventListener("wheel", onWheel, { passive: false });

  return {
    get yaw() {
      return yaw;
    },
    rotate(dYaw: number, dPitch = 0) {
      yaw += dYaw;
      pitch = THREE.MathUtils.clamp(pitch + dPitch, 0.15, 1.2);
    },
    /** Replace la caméra derrière le personnage. */
    recenter(heading: number) {
      yaw = heading;
    },
    /** Direction monde d'une entrée écran (x vers la droite, y vers l'avant). */
    toWorld(x: number, y: number) {
      return { dx: Math.sin(yaw) * y - Math.cos(yaw) * x, dz: Math.cos(yaw) * y + Math.sin(yaw) * x };
    },
    update(target: THREE.Vector3, grid: WalkGrid | null, dt: number, snap = false) {
      const head = target.clone().add(new THREE.Vector3(0, 1.4, 0));
      const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      // En portrait, on recule pour garder le décor autour du personnage.
      const reach = distance * (camera.aspect < 1 ? 1.35 : 1);
      let d = reach;
      if (grid)
        for (let s = 0.8; s < reach; s += 0.4) {
          const p = head.clone().addScaledVector(dir, s);
          const c = Math.floor((p.x - grid.minX) / grid.cell);
          const r = Math.floor((p.z - grid.minZ) / grid.cell);
          if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) break;
          const h = grid.height[r * grid.cols + c]!;
          if (h > p.y - 0.4 && h < 40) {
            d = Math.max(1.6, s - 0.6);
            break;
          }
        }
      const want = head.clone().addScaledVector(dir, d);
      const k = snap || !ready ? 1 : 1 - Math.exp(-dt * 10);
      pos.lerp(want, k);
      look.lerp(head, snap || !ready ? 1 : 1 - Math.exp(-dt * 14));
      ready = true;
      camera.position.copy(pos);
      camera.lookAt(look);
    },
    dispose() {
      dom.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dom.removeEventListener("wheel", onWheel);
    },
  };
}
