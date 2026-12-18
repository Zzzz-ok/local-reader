// Caches the app and the voice model so it works with no internet after the first load.
const CACHE = "reader-offline-v4";
const SHELL = ["./", "./index.html", "./worker.js", "./manifest.webmanifest",
  "./vendor/kokoro.web.js", "./ort/ort-wasm-simd-threaded.jsep.mjs",
  "./ort/ort-wasm-simd-threaded.jsep.wasm", "./pdfjs/pdf.min.mjs", "./pdfjs/pdf.worker.min.mjs",
  "./ocr/tesseract.min.js", "./ocr/worker.min.js", "./ocr/tesseract-core-simd-lstm.wasm.js",
  "./ocr/tesseract-core-lstm.wasm.js", "./ocr/eng.traineddata.gz", "./ocr/kor.traineddata.gz",
  "./ko-worker.js", "./vendor/transformers-3.8.1.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone());
    return res;
  }));
});
