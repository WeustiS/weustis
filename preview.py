"""Preview the site on this machine, with drafts that are not on the public media store yet.

    python3 preview.py [--media FOLDER] [--port 8080]

Files under FOLDER win over the public store: FOLDER/rocks/manifest.json replaces the live catalog.
Everything else is fetched from the live store. Nothing is uploaded.
"""

import argparse
import re
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

SITE = Path(__file__).resolve().parent
PUBLIC = {"", "index.html", "splat.js", "viewer", "vendor"}
STORE = re.search(r"https://pub-[0-9a-f]+\.r2\.dev", (SITE / "index.html").read_text())[0]


class Preview(SimpleHTTPRequestHandler):
    media = None

    def do_GET(self):
        path = self.path.split("?")[0].lstrip("/")
        if path.startswith("media/"):
            return self.stored(path.removeprefix("media/"))
        if path.split("/")[0] not in PUBLIC:
            return self.send_error(404)
        if path in ("", "index.html"):
            page = (SITE / "index.html").read_text().replace(STORE, "/media")
            return self.reply(page.encode(), "text/html; charset=utf-8")
        super().do_GET()

    def stored(self, name):
        if self.media:
            local = (self.media / name).resolve()
            if local.is_relative_to(self.media) and local.is_file():
                return self.reply(local.read_bytes(), self.guess_type(str(local)))
        try:
            ask = urllib.request.Request(f"{STORE}/{name}", headers={"User-Agent": "site-preview"})
            with urllib.request.urlopen(ask, timeout=30) as r:
                return self.reply(r.read(), r.headers.get("content-type", "application/octet-stream"))
        except urllib.error.HTTPError as e:
            return self.send_error(e.code)

    def reply(self, body, kind):
        part = re.fullmatch(r"bytes=(\d+)-(\d*)", self.headers.get("Range", ""))  # lets a video jump around
        if part and int(part[1]) < len(body):
            first, last, size = int(part[1]), min(int(part[2] or len(body)), len(body) - 1), len(body)
            body = body[first:last + 1]
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {first}-{last}/{size}")
        else:
            self.send_response(200)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--media", type=Path)
    p.add_argument("--port", type=int, default=8080)
    args = p.parse_args()
    Preview.media = args.media and args.media.resolve()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), lambda *a: Preview(*a, directory=str(SITE)))
    print(f"http://127.0.0.1:{args.port}/")
    server.serve_forever()
