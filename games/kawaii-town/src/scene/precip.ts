import * as THREE from "three";

/** Pluie (traits) et neige (flocons) autour de la caméra ; un appel de dessin chacune, densité réglée par l'intensité. */
export function createPrecipitation(scene: THREE.Scene, count: number) {
  const box = 40;
  const top = 16;
  const drops = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    drops[i * 3] = (Math.random() - 0.5) * box;
    drops[i * 3 + 1] = -100;
    drops[i * 3 + 2] = (Math.random() - 0.5) * box;
    seeds[i] = Math.random() * 100;
  }

  const rainPos = new Float32Array(count * 6);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: "#a9bddc", transparent: true, opacity: 0.75, depthWrite: false });
  const rain = new THREE.LineSegments(rainGeo, rainMat);

  const snowPos = new Float32Array(count * 3);
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
  const flake = document.createElement("canvas");
  flake.width = flake.height = 32;
  const g = flake.getContext("2d")!;
  const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.9)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 32, 32);
  const flakeMap = new THREE.CanvasTexture(flake);
  const snowMat = new THREE.PointsMaterial({ map: flakeMap, size: 0.26, transparent: true, depthWrite: false });
  const snow = new THREE.Points(snowGeo, snowMat);

  for (const o of [rain, snow]) {
    o.frustumCulled = false;
    o.userData.noWalkProbe = true;
    o.visible = false;
    scene.add(o);
  }

  let rainAmount = 0;
  let snowAmount = 0;
  let hidden = false;

  return {
    /** Intensités de 0 à 1 : la part des gouttes ou des flocons dessinés. */
    set(rainLevel: number, snowLevel: number) {
      rainAmount = rainLevel;
      snowAmount = snowLevel;
    },
    set visible(v: boolean) {
      hidden = !v;
    },
    update(center: THREE.Vector3, time: number, dt: number) {
      const nRain = Math.floor(count * rainAmount);
      const nSnow = Math.floor(count * snowAmount);
      rain.visible = !hidden && nRain > 0;
      snow.visible = !hidden && nSnow > 0;
      if (!rain.visible && !snow.visible) return;
      const n = Math.max(nRain, nSnow);
      for (let i = 0; i < n; i++) {
        const s = seeds[i]!;
        const k = i * 3;
        if (rain.visible) drops[k + 1] = drops[k + 1]! - (16 + (s % 4)) * dt;
        else {
          drops[k] = drops[k]! + Math.sin(time * 0.8 + s) * 0.4 * dt;
          drops[k + 1] = drops[k + 1]! - (0.9 + (s % 1) * 0.6) * dt;
          drops[k + 2] = drops[k + 2]! + Math.cos(time * 0.6 + s) * 0.4 * dt;
        }
        for (const [a, c] of [[0, center.x], [2, center.z]] as const) {
          const v = drops[k + a]! - c;
          if (v > box / 2) drops[k + a] = c - box / 2;
          else if (v < -box / 2) drops[k + a] = c + box / 2;
        }
        // Une goutte tombée repart du haut ; au premier passage, elles sont réparties sur toute la hauteur.
        if (drops[k + 1]! < center.y) drops[k + 1] = center.y + (drops[k + 1]! < center.y - 40 ? Math.random() * top : top - 2 + Math.random() * 2);
      }
      if (rain.visible) {
        for (let i = 0; i < nRain; i++) {
          const k = i * 3;
          rainPos.set([drops[k]!, drops[k + 1]!, drops[k + 2]!, drops[k]! + 0.05, drops[k + 1]! + 0.8, drops[k + 2]!], i * 6);
        }
        rainGeo.setDrawRange(0, nRain * 2);
        rainGeo.attributes.position!.needsUpdate = true;
      }
      if (snow.visible) {
        snowPos.set(drops.subarray(0, nSnow * 3));
        snowGeo.setDrawRange(0, nSnow);
        snowGeo.attributes.position!.needsUpdate = true;
      }
    },
    dispose() {
      scene.remove(rain, snow);
      rainGeo.dispose();
      snowGeo.dispose();
      rainMat.dispose();
      snowMat.dispose();
      flakeMap.dispose();
    },
  };
}
