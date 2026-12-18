# Offline reader (voice runs on the phone/tablet)

Static web page: no server code, no computer needed after the first load.
Files: index.html, worker.js (voice), sw.js (offline cache), vendor/ ort/ pdfjs/ (libraries), model/ (voice, ~280 MB total).

## Test on this computer
    cd offline && python3 -m http.server 8010 --bind 127.0.0.1     ->  http://localhost:8010/

## Use on a phone/tablet
Service workers (what makes it work offline) only run over HTTPS or on localhost, so the
folder must be hosted somewhere that serves HTTPS. Nothing in it is private (the model is public).
Easy free options: GitHub Pages, Netlify, or Cloudflare Pages (note: Cloudflare limits files to 25 MB,
which the model exceeds; GitHub Pages allows up to 100 MB per file).
Open the page once on Wi-Fi, wait for "Voice ready", then Add to Home Screen. After that it works offline.

## Speed (measured on a 12-core Mac, Chromium)
- GPU mode (WebGPU, default): about 7-10x faster than real time.
- CPU mode (fallback): about 0.8x real time, too slow for smooth reading.
Phones/tablets need WebGPU: iOS/iPadOS 26+ Safari, recent Chrome on Android. Not yet measured on your devices.

## Korean
Sentences containing Hangul are spoken by Supertonic 2 (a second voice, ten voices F1-F5 / M1-M5, picker in the toolbar);
English sentences keep using Kokoro, so mixed text works. The Korean voice loads only the first time Korean is read
(about 270 MB, stored in `model-ko/`). To have Korean work offline, read one Korean sentence while online first.
Scanned PDFs are OCR'd in Korean and English together. Supertonic's model license is OpenRAIL-M (restricts impersonation
and passing generated speech off as human); check it if you share this beyond personal use.
Korean pronunciation quality has not been judged by ear.

## Known quirk (handled)
The fast English GPU model returns invalid audio (silence) for roughly 1 in 12 sentences. The page detects this and
retries at a slightly different speed; after the fix 0 of 40 test sentences were silent. Also check the browser console
for "Voice produced silence" if a sentence ever sounds missing.

## PDFs and OCR
Pages with a text layer are read directly; image-only pages are OCR'd on the device (Tesseract, ~11 MB, English).
Turn "OCR scans" off in the toolbar to skip image-only pages (the OCR engine is then never loaded). Pages load one at a time: reading can start after page 1 while later pages finish, and OCR waits if it gets
more than 3 pages ahead of you. Finished PDFs are saved in the browser so reopening is instant.
Tested: a 3-page scan (clean computer-generated text) was recognised correctly, page 1 ready in ~1 s,
all pages in ~4 s on a fast Mac, with speech still at ~9x real time. Real-world scans (skew, noise, columns)
and phone speeds are not tested. English only.

## Not done
- Offline caching was not verified: the test browser refused to register the service worker.
