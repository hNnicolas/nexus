// Voix et bruitages d'origine en WAV ou FLAC : silences coupés, volume normalisé, mono 22 kHz, OGG Vorbis (oggenc).
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** WAV PCM 8 à 32 bits ou flottant 32 bits, ramené en mono. */
export function decodeWav(buf) {
  let fmt = null;
  let data = null;
  for (let i = 12; i + 8 <= buf.length; ) {
    const id = buf.toString("ascii", i, i + 4);
    const size = buf.readUInt32LE(i + 4);
    if (id === "fmt ") fmt = { format: buf.readUInt16LE(i + 8), channels: buf.readUInt16LE(i + 10), rate: buf.readUInt32LE(i + 12), bits: buf.readUInt16LE(i + 22) };
    if (id === "data") data = buf.subarray(i + 8, Math.min(buf.length, i + 8 + size));
    i += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new Error("WAV illisible");
  const { format, channels, bits } = fmt;
  const bytes = bits / 8;
  const frames = Math.floor(data.length / (bytes * channels));
  const read =
    format === 3 && bits === 32 ? (o) => data.readFloatLE(o)
    : bits === 16 ? (o) => data.readInt16LE(o) / 32768
    : bits === 24 ? (o) => data.readIntLE(o, 3) / 8388608
    : bits === 32 ? (o) => data.readInt32LE(o) / 2147483648
    : bits === 8 ? (o) => (data.readUInt8(o) - 128) / 128
    : null;
  if (!read) throw new Error(`WAV ${bits} bits non pris en charge`);
  const out = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += read((f * channels + c) * bytes);
    out[f] = s / channels;
  }
  return { rate: fmt.rate, samples: out };
}

/** Coupe ce qui précède et suit la voix (sous 6 % du pic), garde un souffle, fondu de sortie, pic à -1 dB. */
export function tidy({ rate, samples }) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  if (peak === 0) return { rate, samples };
  const th = peak * 0.06;
  let start = samples.findIndex((s) => Math.abs(s) > th);
  let end = samples.length - 1;
  while (end > start && Math.abs(samples[end]) <= th) end--;
  start = Math.max(0, start - Math.round(rate * 0.01));
  end = Math.min(samples.length, end + Math.round(rate * 0.06));
  const out = samples.slice(start, end);
  const gain = 0.89 / peak;
  const fade = Math.min(out.length, Math.round(rate * 0.03));
  for (let i = 0; i < out.length; i++) out[i] *= gain * Math.min(1, (out.length - i) / fade);
  return { rate, samples: out };
}

function encodeWav({ rate, samples }) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write("WAVEfmt ", 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s * 32767))), 44 + i * 2));
  return buf;
}

export async function loadPcm(file) {
  if (file.endsWith(".flac")) {
    const { stdout } = await run("flac", ["-d", "-c", "-s", file], { encoding: "buffer", maxBuffer: 64 << 20 });
    return decodeWav(stdout);
  }
  return decodeWav(await readFile(file));
}

/** WAV ou FLAC vers OGG Vorbis prêt à jouer. */
export async function toOgg(src, dest) {
  const dir = await mkdtemp(join(tmpdir(), "nexus-audio-"));
  try {
    const wav = join(dir, "clip.wav");
    await writeFile(wav, encodeWav(tidy(await loadPcm(src))));
    await run("oggenc", ["-Q", "-q", "3", "--resample", "22050", "-o", dest, wav]);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
