// Caches the app and the voice model so it works with no internet after the first load.
const CACHE = "reader-offline-v30";
const SHELL = ["./", "./index.html", "./worker.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png", "./apple-touch-icon.png",
  "./vendor/kokoro.web.js", "./vendor/pdf-lib.min.js", "./ort/ort-wasm-simd-threaded.jsep.mjs",
  "./ort/ort-wasm-simd-threaded.jsep.wasm", "./pdfjs/pdf.min.mjs", "./pdfjs/pdf.worker.min.mjs",
  "./ocr/tesseract.min.js", "./ocr/worker.min.js", "./ocr/tesseract-core-simd-lstm.wasm.js",
  "./ocr/tesseract-core-lstm.wasm.js", "./ocr/eng.traineddata.gz", "./ocr/kor.traineddata.gz",
  "./pdfjs/cmaps/Adobe-Korea1-0.bcmap", "./pdfjs/cmaps/Adobe-Korea1-1.bcmap", "./pdfjs/cmaps/Adobe-Korea1-2.bcmap", "./pdfjs/cmaps/Adobe-Korea1-UCS2.bcmap", "./pdfjs/cmaps/UniKS-UCS2-H.bcmap", "./pdfjs/cmaps/UniKS-UCS2-V.bcmap", "./pdfjs/cmaps/UniKS-UTF16-H.bcmap", "./pdfjs/cmaps/UniKS-UTF16-V.bcmap", "./pdfjs/cmaps/KSC-H.bcmap", "./pdfjs/cmaps/KSC-V.bcmap", "./pdfjs/cmaps/KSC-EUC-H.bcmap", "./pdfjs/cmaps/KSC-EUC-V.bcmap", "./pdfjs/cmaps/KSCms-UHC-H.bcmap", "./pdfjs/cmaps/KSCms-UHC-V.bcmap", "./pdfjs/cmaps/KSCms-UHC-HW-H.bcmap", "./pdfjs/cmaps/KSCms-UHC-HW-V.bcmap", "./pdfjs/cmaps/KSCpc-EUC-H.bcmap", "./pdfjs/cmaps/KSC-Johab-H.bcmap",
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
  const path = new URL(req.url).pathname;
  const small = /\/(index\.html|sw\.js|worker\.js|ko-worker\.js|manifest\.webmanifest)?$/.test(path);
  if (small) {                      // app code: newest copy first so fixes arrive at once; cached copy only when offline
    e.respondWith(caches.open(CACHE).then(async (c) => {
      try { const res = await fetch(req, { cache: "no-cache" }); if (res.ok) c.put(req, res.clone()); return res; }
      catch { return (await c.match(req, { ignoreSearch: true })) || Response.error(); }
    }));
    return;
  }
  e.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) c.put(req, res.clone());
    return res;
  }));
});
