import * as THREE from "three";

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Asphalte bruité avec lignes de bord ; répété le long de la piste. */
export function asphaltTexture(base: string): THREE.CanvasTexture {
  return canvasTexture(128, 256, (g) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 128, 256);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 2600; i++) {
      const v = Math.floor(rand() * 40) - 20;
      g.fillStyle = `rgba(${128 + v},${128 + v},${132 + v},0.14)`;
      g.fillRect(rand() * 128, rand() * 256, 1 + rand() * 2, 1 + rand() * 2);
    }
    g.fillStyle = "rgba(244,241,234,0.85)";
    g.fillRect(3, 0, 3, 256);
    g.fillRect(122, 0, 3, 256);
  });
}

export function checkerTexture(): THREE.CanvasTexture {
  const t = canvasTexture(64, 16, (g) => {
    for (let x = 0; x < 16; x++)
      for (let y = 0; y < 4; y++) {
        g.fillStyle = (x + y) % 2 ? "#111" : "#f4f1ea";
        g.fillRect(x * 4, y * 4, 4, 4);
      }
  });
  t.magFilter = THREE.NearestFilter;
  return t;
}

/** Chevrons d'un tapis d'accélération, orientés dans le sens de course. */
export function chevronTexture(color: string): THREE.CanvasTexture {
  return canvasTexture(64, 64, (g) => {
    g.fillStyle = "rgba(10,12,20,0.85)";
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = color;
    g.lineWidth = 9;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(10, 50);
    g.lineTo(32, 22);
    g.lineTo(54, 50);
    g.stroke();
  });
}
