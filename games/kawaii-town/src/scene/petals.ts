import * as THREE from "three";

/** Pétales de sakura qui tombent autour de la caméra en tourbillonnant ; un seul appel de dessin. */
export function createPetals(scene: THREE.Scene, count: number) {
  const box = 36;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * box;
    positions[i * 3 + 1] = Math.random() * 14;
    positions[i * 3 + 2] = (Math.random() - 0.5) * box;
    seeds[i] = Math.random() * 100;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const g = canvas.getContext("2d")!;
  const draw = (outer: string, inner: string) => {
    g.clearRect(0, 0, 32, 32);
    g.fillStyle = outer;
    g.beginPath();
    g.ellipse(16, 16, 13, 7, Math.PI / 5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = inner;
    g.beginPath();
    g.ellipse(16, 16, 6, 3, Math.PI / 5, 0, Math.PI * 2);
    g.fill();
  };
  draw("#ffc4dc", "#ff9ec7");
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.PointsMaterial({ size: 0.22, map, transparent: true, depthWrite: false, alphaTest: 0.2 });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.userData.noWalkProbe = true;
  scene.add(points);

  return {
    update(center: THREE.Vector3, time: number, dt: number) {
      const p = geo.attributes.position!.array as Float32Array;
      for (let i = 0; i < count; i++) {
        const s = seeds[i]!;
        p[i * 3] = p[i * 3]! + (Math.sin(time * 0.9 + s) * 0.6 + 0.5) * dt;
        p[i * 3 + 1] = p[i * 3 + 1]! - (0.6 + (s % 1) * 0.5) * dt;
        p[i * 3 + 2] = p[i * 3 + 2]! + Math.cos(time * 0.7 + s) * 0.5 * dt;
        // Les pétales sortis de la boîte reviennent de l'autre côté : la pluie suit la caméra sans à-coups.
        for (const [k, c] of [[0, center.x], [2, center.z]] as const) {
          const v = p[i * 3 + k]! - c;
          if (v > box / 2) p[i * 3 + k] = c - box / 2;
          else if (v < -box / 2) p[i * 3 + k] = c + box / 2;
        }
        if (p[i * 3 + 1]! < center.y - 1) p[i * 3 + 1] = center.y + 12 + Math.random() * 2;
      }
      geo.attributes.position!.needsUpdate = true;
    },
    set visible(v: boolean) {
      points.visible = v;
    },
    /** Pétales de cerisier au printemps, feuilles d'érable à l'automne. */
    setStyle(style: "sakura" | "maple") {
      if (style === "maple") draw("#ff7a3d", "#d9381e");
      else draw("#ffc4dc", "#ff9ec7");
      map.needsUpdate = true;
    },
    dispose() {
      scene.remove(points);
      geo.dispose();
      mat.dispose();
      map.dispose();
    },
  };
}
