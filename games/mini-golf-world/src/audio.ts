/** Effets synthétisés en WebAudio : aucun fichier à télécharger, aucune licence à gérer. */
export interface GolfAudio {
  muted: boolean;
  hit(power: number): void;
  bounce(intensity: number): void;
  cup(): void;
  splash(): void;
  dispose(): void;
}

export function createAudio(): GolfAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;

  const ensure = () => {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return { ctx, out: master! };
  };

  const tone = (freq: number, dur: number, type: OscillatorType, gain: number, delay = 0) => {
    const { ctx, out } = ensure();
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + dur);
  };

  const noise = (dur: number, freq: number, gain: number) => {
    const { ctx, out } = ensure();
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter).connect(g).connect(out);
    src.start();
  };

  const api: GolfAudio = {
    muted: false,
    hit(power) {
      if (api.muted) return;
      noise(0.06, 2400, 0.5 + power * 0.6);
      tone(900 + power * 300, 0.08, "triangle", 0.25);
    },
    bounce(intensity) {
      if (api.muted) return;
      tone(320 + intensity * 120, 0.07, "square", Math.min(0.12, 0.03 + intensity * 0.03));
    },
    cup() {
      if (api.muted) return;
      tone(660, 0.18, "sine", 0.3);
      tone(990, 0.35, "sine", 0.25, 0.12);
    },
    splash() {
      if (api.muted) return;
      noise(0.45, 700, 0.7);
    },
    dispose() {
      void ctx?.close();
      ctx = null;
    },
  };
  return api;
}
