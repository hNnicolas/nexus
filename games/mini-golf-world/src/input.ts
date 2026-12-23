export interface ShotInput {
  /** Variation de visée en radians, accumulée depuis la dernière lecture. */
  consumeAimDelta(): number;
  /** Puissance courante 0..1. */
  power: number;
  /** Vrai une seule fois quand un tir est déclenché. */
  consumeShot(): boolean;
  consumeOverviewToggle(): boolean;
  update(dt: number): void;
  reset(): void;
  dispose(): void;
}

const AIM_SPEED = 1.7;
const FINE_AIM_SPEED = 0.35;
const CHARGE_TIME = 1.3;
const DRAG_AIM = 0.007;
const DRAG_POWER_PX = 170;

export function createInput(target: HTMLElement): ShotInput {
  const keys = new Set<string>();
  let aimDelta = 0;
  let power = 0;
  let shot = false;
  let overview = false;
  let charging = false;
  let drag: { id: number; x: number; y: number; lastX: number } | null = null;
  let padShotHeld = false;

  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(k)) e.preventDefault();
    if (e.repeat && (k === " " || k === "Enter")) return;
    keys.add(k.toLowerCase());
    if (k === " ") charging = true;
    if (k === "ArrowUp") power = Math.min(1, Math.round(power * 20 + 1) / 20);
    if (k === "ArrowDown") power = Math.max(0, Math.round(power * 20 - 1) / 20);
    if (k === "Enter" && power > 0.02) shot = true;
    if (k === "v" || k === "V") overview = true;
  };
  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.key.toLowerCase());
    if (e.key === " " && charging) {
      charging = false;
      if (power > 0.02) shot = true;
    }
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    target.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lastX: e.clientX };
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    aimDelta -= (e.clientX - drag.lastX) * DRAG_AIM;
    drag.lastX = e.clientX;
    power = Math.min(1, Math.max(0, (e.clientY - drag.y) / DRAG_POWER_PX));
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    if (power > 0.03) shot = true;
    else power = 0;
  };
  const onBlur = () => {
    keys.clear();
    charging = false;
    drag = null;
  };

  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("keyup", onKeyUp);
  target.addEventListener("pointerdown", onPointerDown);
  target.addEventListener("pointermove", onPointerMove);
  target.addEventListener("pointerup", onPointerUp);
  target.addEventListener("pointercancel", onPointerUp);
  target.addEventListener("blur", onBlur);

  return {
    get power() {
      return power;
    },
    set power(v: number) {
      power = v;
    },
    consumeAimDelta() {
      const d = aimDelta;
      aimDelta = 0;
      return d;
    },
    consumeShot() {
      const s = shot;
      shot = false;
      return s;
    },
    consumeOverviewToggle() {
      const o = overview;
      overview = false;
      return o;
    },
    update(dt) {
      const speed = keys.has("shift") ? FINE_AIM_SPEED : AIM_SPEED;
      if (keys.has("arrowleft") || keys.has("a") || keys.has("q")) aimDelta += speed * dt;
      if (keys.has("arrowright") || keys.has("d")) aimDelta -= speed * dt;
      if (charging) power = Math.min(1, power + dt / CHARGE_TIME);

      const pad = navigator.getGamepads?.().find((p) => p?.connected);
      if (pad) {
        const stick = pad.axes[0] ?? 0;
        if (Math.abs(stick) > 0.15) aimDelta -= stick * speed * dt;
        const trigger = pad.buttons[7]?.value ?? 0;
        if (trigger > 0.05) power = trigger;
        const a = pad.buttons[0]?.pressed ?? false;
        if (a && !padShotHeld && power > 0.02) shot = true;
        padShotHeld = a;
        if (pad.buttons[3]?.pressed) overview = true;
      }
    },
    reset() {
      power = 0;
      charging = false;
      shot = false;
    },
    dispose() {
      target.removeEventListener("keydown", onKeyDown);
      target.removeEventListener("keyup", onKeyUp);
      target.removeEventListener("pointerdown", onPointerDown);
      target.removeEventListener("pointermove", onPointerMove);
      target.removeEventListener("pointerup", onPointerUp);
      target.removeEventListener("pointercancel", onPointerUp);
      target.removeEventListener("blur", onBlur);
    },
  };
}

/** Manette d'un salon : le téléphone du joueur actif envoie sa visée, l'écran la lit à chaque image. */
export interface RemoteControl {
  read(seat: number): { aimDelta: number; power: number; fire: boolean };
}

export function createRemoteInput(remote: RemoteControl, seat: () => number): ShotInput {
  let aimDelta = 0;
  let power = 0;
  let shot = false;
  return {
    get power() {
      return power;
    },
    consumeAimDelta() {
      const d = aimDelta;
      aimDelta = 0;
      return d;
    },
    consumeShot() {
      const s = shot;
      shot = false;
      return s;
    },
    consumeOverviewToggle: () => false,
    update() {
      const r = remote.read(seat());
      aimDelta += r.aimDelta;
      power = r.power;
      if (r.fire && power > 0.02) shot = true;
    },
    reset() {
      aimDelta = 0;
      power = 0;
      shot = false;
    },
    dispose() {},
  };
}
