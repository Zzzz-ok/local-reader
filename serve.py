#!/usr/bin/env python3
"""Serve this folder with the headers that unlock multi-threaded WASM (needed for speed).
   python serve.py [port]   ->   http://localhost:8010/"""
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class H(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8010
print(f"http://localhost:{port}/")
ThreadingHTTPServer(("127.0.0.1", port), H).serve_forever()
