import * as THREE from "three";

const PER_BURST = 140;
const BURSTS = 8;
const LIFE = 2.6;
const COLORS = ["#ff7eb6", "#ffd166", "#7cf0ff", "#9be564", "#c3a6ff", "#ff9f5a"];

/** Feu d'artifice du matsuri : gerbes de particules additives, relancées en boucle tant qu'il est actif. */
export function createFireworks(scene: THREE.Scene, center: THREE.Vector3) {
  const count = PER_BURST * BURSTS;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const velocity = new Float32Array(count * 3);
  const born = new Float32Array(BURSTS).fill(-99);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const material = new THREE.PointsMaterial({ size: 0.9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);
  let active = false;
  let next = 0;
  let burst = 0;
  const color = new THREE.Color();

  const launch = (time: number) => {
    const b = burst++ % BURSTS;
    born[b] = time;
    const origin = new THREE.Vector3(center.x + (Math.random() - 0.5) * 50, center.y + 26 + Math.random() * 16, center.z + (Math.random() - 0.5) * 20);
    color.set(COLORS[Math.floor(Math.random() * COLORS.length)]!);
    for (let k = 0; k < PER_BURST; k++) {
      const i = (b * PER_BURST + k) * 3;
      const u = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const speed = 9 + Math.random() * 3;
      velocity[i] = r * Math.cos(a) * speed;
      velocity[i + 1] = u * speed;
      velocity[i + 2] = r * Math.sin(a) * speed;
      positions[i] = origin.x;
      positions[i + 1] = origin.y;
      positions[i + 2] = origin.z;
      colors[i] = color.r;
      colors[i + 1] = color.g;
      colors[i + 2] = color.b;
    }
  };

  return {
    start(time: number) {
      active = true;
      points.visible = true;
      next = time;
    },
    stop() {
      active = false;
      points.visible = false;
    },
    update(time: number, dt: number) {
      if (!active) return;
      if (time >= next) {
        launch(time);
        next = time + 0.45 + Math.random() * 0.5;
      }
      for (let b = 0; b < BURSTS; b++) {
        const age = time - born[b]!;
        const fade = age < LIFE ? 1 - age / LIFE : 0;
        for (let k = 0; k < PER_BURST; k++) {
          const i = (b * PER_BURST + k) * 3;
          if (fade <= 0) {
            positions[i + 1] = -999;
            continue;
          }
          velocity[i + 1] = velocity[i + 1]! - 6 * dt;
          velocity[i] = velocity[i]! * 0.985;
          velocity[i + 2] = velocity[i + 2]! * 0.985;
          positions[i] = positions[i]! + velocity[i]! * dt;
          positions[i + 1] = positions[i + 1]! + velocity[i + 1]! * dt;
          positions[i + 2] = positions[i + 2]! + velocity[i + 2]! * dt;
        }
      }
      material.opacity = 1;
      geometry.attributes.position!.needsUpdate = true;
      geometry.attributes.color!.needsUpdate = true;
    },
    dispose() {
      scene.remove(points);
      geometry.dispose();
      material.dispose();
    },
  };
}
