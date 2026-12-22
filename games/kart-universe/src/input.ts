import { STEER_STEPS, type KartInput } from "./race";

/** Commandes tactiles affichées par le site : l'état des boutons est poussé ici. */
export interface TouchControls {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  drift: boolean;
  item: boolean;
}

export interface KartControls {
  /** Entrée du prochain tick, quantifiée comme l'attend la simulation. */
  sample(dt: number): KartInput;
  setTouch(touch: TouchControls): void;
  /** Vrai une fois après une demande de pause à la manette. */
  consumePause(): boolean;
  reset(): void;
  dispose(): void;
}

/** Temps pour braquer à fond au clavier : un braquage instantané rend la conduite nerveuse. */
const STEER_RAMP = 0.16;
const KEYS = {
  gas: ["arrowup", "w", "z"],
  brake: ["arrowdown", "s"],
  left: ["arrowleft", "a", "q"],
  right: ["arrowright", "d"],
  drift: [" ", "shift"],
  item: ["e", "x", "enter"],
};

export function createControls(target: HTMLElement): KartControls {
  const keys = new Set<string>();
  let touch: TouchControls = { left: false, right: false, gas: false, brake: false, drift: false, item: false };
  let steer = 0;
  let pause = false;
  let padPauseHeld = false;

  const held = (list: string[]) => list.some((k) => keys.has(k));
  const onKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (["arrowleft", "arrowright", "arrowup", "arrowdown", " ", "enter"].includes(k)) e.preventDefault();
    keys.add(k);
  };
  const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const onBlur = () => keys.clear();
  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("keyup", onKeyUp);
  target.addEventListener("blur", onBlur);

  const gamepad = () => {
    for (const pad of navigator.getGamepads?.() ?? []) if (pad?.connected) return pad;
    return null;
  };

  return {
    sample(dt) {
      const pad = gamepad();
      const stick = pad ? (Math.abs(pad.axes[0] ?? 0) > 0.12 ? (pad.axes[0] ?? 0) : 0) : 0;
      const padGas = pad ? (pad.buttons[7]?.value ?? 0) > 0.3 || !!pad.buttons[0]?.pressed : false;
      const padBrake = pad ? (pad.buttons[6]?.value ?? 0) > 0.3 || !!pad.buttons[1]?.pressed : false;
      const padDrift = pad ? !!pad.buttons[5]?.pressed || !!pad.buttons[2]?.pressed : false;
      const padItem = pad ? !!pad.buttons[4]?.pressed || !!pad.buttons[3]?.pressed : false;
      const padStart = pad ? !!pad.buttons[9]?.pressed : false;
      if (padStart && !padPauseHeld) pause = true;
      padPauseHeld = padStart;

      const digital = (held(KEYS.right) || touch.right ? 1 : 0) - (held(KEYS.left) || touch.left ? 1 : 0);
      if (stick !== 0) steer = stick;
      else if (digital !== 0) steer = Math.max(-1, Math.min(1, steer + (digital * dt) / STEER_RAMP));
      else steer = 0;

      const gas = held(KEYS.gas) || touch.gas || padGas;
      const brake = held(KEYS.brake) || touch.brake || padBrake;
      return {
        throttle: gas && !brake ? 1 : brake && !gas ? -1 : 0,
        steer: Math.round(steer * STEER_STEPS),
        drift: held(KEYS.drift) || touch.drift || padDrift,
        item: held(KEYS.item) || touch.item || padItem,
      };
    },
    setTouch(t) {
      touch = t;
    },
    consumePause() {
      const p = pause;
      pause = false;
      return p;
    },
    reset() {
      keys.clear();
      steer = 0;
    },
    dispose() {
      target.removeEventListener("keydown", onKeyDown);
      target.removeEventListener("keyup", onKeyUp);
      target.removeEventListener("blur", onBlur);
    },
  };
}
