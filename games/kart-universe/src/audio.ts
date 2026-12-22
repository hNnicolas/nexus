/** Sons synthétisés en WebAudio : aucun fichier à télécharger. */
export interface KartAudio {
  muted: boolean;
  engine(speed: number, active: boolean): void;
  beep(final: boolean): void;
  boost(): void;
  wall(intensity: number): void;
  lap(): void;
  /** Boîte ramassée, objet utilisé, impact subi. */
  item(action: "pickup" | "use"): void;
  hit(blocked: boolean): void;
  dispose(): void;
}

export function createAudio(): KartAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let osc: OscillatorNode | null = null;
  let engineGain: GainNode | null = null;
  let muted = false;

  const ensure = () => {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.45;
      master.connect(ctx.destination);
      osc = ctx.createOscillator();
      osc.type = "sawtooth";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 700;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      osc.connect(filter).connect(engineGain).connect(master);
      osc.start();
    }
    if (ctx.state === "suspended") void ctx.resume();
    return ctx;
  };
  const tone = (freq: number, dur: number, gain: number, type: OscillatorType = "square") => {
    const c = ensure();
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master!);
    o.start(t);
    o.stop(t + dur);
  };
  const noise = (dur: number, freq: number, gain: number) => {
    const c = ensure();
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(master!);
    src.start();
  };

  return {
    get muted() {
      return muted;
    },
    set muted(m: boolean) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.45;
    },
    engine(speed, active) {
      // Le moteur ne démarre qu'après une interaction (politique d'autoplay des navigateurs).
      if (!ctx) return;
      const t = ctx.currentTime;
      osc!.frequency.setTargetAtTime(55 + Math.abs(speed) * 5.5, t, 0.08);
      engineGain!.gain.setTargetAtTime(active ? 0.05 : 0, t, 0.15);
    },
    beep(final) {
      tone(final ? 880 : 440, final ? 0.5 : 0.2, 0.12);
    },
    boost() {
      noise(0.5, 1800, 0.5);
    },
    wall(intensity) {
      noise(0.18, 220, Math.min(0.9, 0.2 + intensity * 0.08));
    },
    lap() {
      tone(660, 0.14, 0.1, "triangle");
      setTimeout(() => tone(990, 0.22, 0.1, "triangle"), 120);
    },
    item(action) {
      if (action === "pickup") [520, 780, 1040].forEach((f, i) => setTimeout(() => tone(f, 0.09, 0.06, "triangle"), i * 55));
      else tone(330, 0.12, 0.08, "sawtooth");
    },
    hit(blocked) {
      if (blocked) tone(1200, 0.25, 0.08, "sine");
      else {
        noise(0.45, 400, 0.8);
        tone(160, 0.4, 0.1, "sawtooth");
      }
    },
    dispose() {
      osc?.stop();
      void ctx?.close();
    },
  };
}
