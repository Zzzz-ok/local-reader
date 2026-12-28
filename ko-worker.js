// Korean voice (Supertonic 2), run in its own worker so English reading never loads it.
// Loads only from this folder; the first Korean use downloads ~270 MB, then it is cached.
const HF = "https://huggingface.co/onnx-community/Supertonic-TTS-2-ONNX/resolve/main/";
const realFetch = self.fetch.bind(self);
// GitHub caps files at 100 MB, so the largest file is stored as two parts and joined here.
const PARTS = { "onnx/latent_denoiser.onnx_data":
  ["onnx/latent_denoiser.onnx_data.part1", "onnx/latent_denoiser.onnx_data.part2"] };
const PART_SIZE = { "onnx/latent_denoiser.onnx_data": 132098880 };
const local = (rel) => new URL("./model-ko/" + rel, self.location).href;
// Tell the page how far loading got, so a stall or crash on a phone can be located in the Log.
let got = 0;
const step = (s) => postMessage({ progress: s });
const tally = (name, bytes) => { got += bytes; if (bytes > 1e6) step(`got ${name} (${Math.round(got / 1e6)} MB so far)`); };
self.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input.url;
  if (!url.startsWith(HF)) return realFetch(input, init);
  const rel = url.slice(HF.length).split("?")[0];
  if (PARTS[rel]) {
    // Fill one buffer of the final size part by part, so a phone never holds two full copies.
    // (Also avoids large Blobs, which fail in Safari.)
    const whole = new Uint8Array(PART_SIZE[rel]);
    let at = 0;
    for (const part of PARTS[rel]) {
      const r = await realFetch(local(part));
      if (!r.ok) throw new Error("Missing Korean voice file part: " + part);
      const buf = new Uint8Array(await r.arrayBuffer());
      whole.set(buf, at); at += buf.length;
      tally(part.split("/").pop(), buf.length);
    }
    if (at !== whole.length) throw new Error("Korean voice file is incomplete");
    return new Response(whole, { status: 200, headers: {
      "Content-Type": "application/octet-stream", "Content-Length": String(whole.byteLength) } });
  }
  const res = await realFetch(local(rel), init);
  if (res.ok) tally(rel.split("/").pop(), +res.headers.get("Content-Length") || 0);
  return res;
};

let tts = null, ready = null;

async function load() {
  const { pipeline, env } = await import("./vendor/transformers-3.8.1.js");
  env.backends.onnx.wasm.wasmPaths = new URL("./ort/", self.location).href;
  const id = "onnx-community/Supertonic-TTS-2-ONNX";
  step("program loaded, fetching voice files");
  if (self.navigator.gpu && new URL(self.location).searchParams.get("gpu") !== "0") {
    try {
      tts = await pipeline("text-to-speech", id, { device: "webgpu" });
      self.backend = "webgpu"; return;
    } catch (e) { console.warn("Korean voice: WebGPU unavailable, using CPU", e); step("graphics chip failed: " + String((e && e.message) || e).slice(0, 160)); }
  }
  step("starting on the processor");
  tts = await pipeline("text-to-speech", id, { device: "wasm" });
  self.backend = "cpu";
}

function toWav(samples, sr) {
  const n = samples.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVEfmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true);
  v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

self.onmessage = async (e) => {
  const { id, type, text, voice } = e.data;
  try {
    if (!ready) ready = load();
    await ready;
    if (type === "init") { postMessage({ id, ok: true, backend: self.backend }); return; }
    const t0 = performance.now();
    let audio, bad = 0, peak = 0;
    for (const steps of [5, 6, 8]) {   // retry with more steps if the output is invalid or silent
      audio = await tts(`<ko>${text}</ko>`, {
        speaker_embeddings: local(`voices/${voice || "F1"}.bin`),
        num_inference_steps: steps, speed: 1.0,
      });
      bad = 0; peak = 0;
      for (const x of audio.audio) { if (!Number.isFinite(x)) bad++; else peak = Math.max(peak, Math.abs(x)); }
      if (!bad && peak > 0.01) break;
    }
    const sr = audio.sampling_rate, data = audio.audio;
    const wav = toWav(data, sr);
    postMessage({ id, ok: true, wav, bad, peak, rtf: (performance.now() - t0) / 1000 / (data.length / sr) }, [wav]);
  } catch (err) {
    ready = null;
    postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
