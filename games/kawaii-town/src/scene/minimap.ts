import type { WalkGrid } from "../sim";

export interface MinimapMarker {
  x: number;
  z: number;
  color: string;
  /** Lettre ou symbole dessiné dans le repère. */
  label?: string;
  size?: number;
}

/**
 * Minimap : fond calculé une fois depuis la grille praticable (rues claires, bâtiments foncés),
 * puis marqueurs redessinés à chaque appel. Le nord est en haut ; l'est (−x) à droite, comme à l'écran.
 */
export function createMinimap(canvas: HTMLCanvasElement, grid: WalkGrid) {
  const ctx = canvas.getContext("2d")!;
  const base = document.createElement("canvas");
  base.width = grid.cols;
  base.height = grid.rows;
  const bctx = base.getContext("2d")!;
  const img = bctx.createImageData(grid.cols, grid.rows);
  for (let r = 0; r < grid.rows; r++)
    for (let c = 0; c < grid.cols; c++) {
      // Ligne du haut = z maximal (nord) ; colonne de gauche = x maximal (ouest).
      const i = r * grid.cols + c;
      const k = ((grid.rows - 1 - r) * grid.cols + (grid.cols - 1 - c)) * 4;
      const open = grid.walk[i] === 1;
      img.data[k] = open ? 250 : 120;
      img.data[k + 1] = open ? 232 : 96;
      img.data[k + 2] = open ? 238 : 118;
      img.data[k + 3] = open ? 235 : 200;
    }
  bctx.putImageData(img, 0, 0);
  const toPx = (x: number, z: number) => ({
    u: ((grid.minX + grid.cols * grid.cell - x) / (grid.cols * grid.cell)) * canvas.width,
    v: ((grid.minZ + grid.rows * grid.cell - z) / (grid.rows * grid.cell)) * canvas.height,
  });

  return {
    draw(player: { x: number; z: number; heading: number }, markers: readonly MinimapMarker[]) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const m of markers) {
        const { u, v } = toPx(m.x, m.z);
        const s = (m.size ?? 1) * canvas.width * 0.03;
        ctx.fillStyle = m.color;
        ctx.strokeStyle = "#2a1422";
        ctx.lineWidth = Math.max(1, s * 0.25);
        ctx.beginPath();
        ctx.arc(u, v, s, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        if (m.label) {
          ctx.fillStyle = "#2a1422";
          ctx.font = `700 ${Math.round(s * 1.3)}px system-ui, sans-serif`;
          ctx.fillText(m.label, u, v + 0.5);
        }
      }
      // Joueur : flèche orientée selon son cap (0 = nord ; à l'écran, +x part vers la gauche).
      const { u, v } = toPx(player.x, player.z);
      const s = canvas.width * 0.045;
      ctx.save();
      ctx.translate(u, v);
      ctx.rotate(-player.heading);
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#2a1422";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.7, s * 0.8);
      ctx.lineTo(0, s * 0.35);
      ctx.lineTo(-s * 0.7, s * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },
  };
}
