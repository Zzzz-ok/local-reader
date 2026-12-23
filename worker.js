// Runs the voice model off the main thread so the page never freezes.
// Everything is loaded from this folder; nothing is fetched from the internet.
const HF = "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/";
const realFetch = self.fetch.bind(self);
// GitHub caps files at 100 MB, so the big GPU model is stored as two parts and joined here.
const PARTS = { "onnx/model_fp16.onnx": ["onnx/model_fp16.onnx.part1", "onnx/model_fp16.onnx.part2"],
  "onnx/model.onnx": [1, 2, 3, 4].map((n) => "onnx/model.onnx.part" + n) };
const local = (rel) => new URL("./model/" + rel, self.location).href;
self.fetch = async (input, init) => {
  try { return await redirected(input, init); }
  catch (e) { self.failedUrl = String(typeof input === "string" ? input : input.url || input).split("/").slice(-2).join("/"); throw e; }
};
async function redirected(input, init) {
  const url = typeof input === "string" ? input : input.url;
  if (!url.startsWith(HF)) return realFetch(input, init);
  const rel = url.slice(HF.length).split("?")[0];
  if (PARTS[rel]) {
    const bufs = [];
    for (const part of PARTS[rel]) {
      const r = await realFetch(local(part));
      if (!r.ok) throw new Error("Missing voice file part: " + part);
      bufs.push(await r.arrayBuffer());
    }
    // Join in plain memory: Safari fails on large Blobs ("Blob loading failed").
    const whole = new Uint8Array(bufs.reduce((n, x) => n + x.byteLength, 0));
    for (let i = 0, at = 0; i < bufs.length; i++) { whole.set(new Uint8Array(bufs[i]), at); at += bufs[i].byteLength; bufs[i] = null; }
    return new Response(whole, { status: 200, headers: {
      "Content-Type": "application/octet-stream", "Content-Length": String(whole.byteLength) } });
  }
  return realFetch(local(rel), init);
}

let tts = null;

async function load() {
  const { KokoroTTS, env } = await import("./vendor/kokoro.web.js");
  env.wasmPaths = new URL("./ort/", self.location).href;
  const wantGpu = new URL(self.location).searchParams.get("gpu") !== "0" && self.navigator.gpu;
  const id = "onnx-community/Kokoro-82M-v1.0-ONNX";
  if (wantGpu) {
    // "?gpu=32": full 32-bit model, for graphics chips that produce garbled sound with the 16-bit one.
    const dtype = new URL(self.location).searchParams.get("gpu") === "32" ? "fp32" : "fp16";
    try {  // fast path: GPU
      tts = await KokoroTTS.from_pretrained(id, { dtype, device: "webgpu" });
      self.dtype = dtype;
      self.backend = "webgpu";
      return;
    } catch (e) { self.gpuError = String(e && e.message || e) + (self.failedUrl ? " (file: " + self.failedUrl + ")" : ""); console.warn("WebGPU unavailable, using CPU:", e); }
  }
  tts = await KokoroTTS.from_pretrained(id, { dtype: "q8", device: "wasm" });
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

let ready = null;
self.onmessage = async (e) => {
  const { id, type, text, voice, speed } = e.data;
  try {
    if (!ready) ready = load();
    await ready;
    if (type === "init") { postMessage({ id, ok: true, backend: self.backend, dtype: self.dtype, gpuError: self.gpuError }); return; }
    const t0 = performance.now();
    // The 16-bit GPU model sometimes returns invalid numbers (heard as silence) for a given
    // sentence. The failure is input-specific, so retrying at a slightly different speed fixes it.
    const speeds = [speed || 1, 0.97, 1.03, 0.94, 1.06, 0.9, 1.1];
    let audio, bad = 0, peak = 0, tries = 0;
    for (const sp of speeds) {
      tries++; bad = 0; peak = 0;
      audio = await tts.generate(text, { voice, speed: sp });
      for (const x of audio.audio) { if (!Number.isFinite(x)) bad++; else peak = Math.max(peak, Math.abs(x)); }
      if (!bad && peak > 0.01) break;
    }
    const wav = toWav(audio.audio, audio.sampling_rate);
    const secs = audio.audio.length / audio.sampling_rate;
    postMessage({ id, ok: true, wav, bad, peak, tries, backend: self.backend,
      rtf: (performance.now() - t0) / 1000 / secs }, [wav]);
  } catch (err) {
    ready = ready && null;  // allow retry
    postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
