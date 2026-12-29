"""Run `python3 serve.py [port]` (default 8861) behind Tailscale Serve.

Serve only public/ next to this file. Both / and /pillars/ work, so the proxy
may strip the prefix. Precompressed .gz files are decoded by the viewer.
"""

import os
import re
import stat
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


TYPES = {
    "html": "text/html; charset=utf-8",
    "css": "text/css; charset=utf-8",
    "js": "text/javascript; charset=utf-8",
    "webp": "image/webp",
    "ico": "image/x-icon",
    "mp4": "video/mp4",
    "jpg": "image/jpeg",
    "woff2": "font/woff2",
    "png": "image/png",
    "svg": "image/svg+xml",
    "txt": "text/plain; charset=utf-8",
    "bin": "application/octet-stream",
    "gz": "application/octet-stream",
}


def byte_range(value, size):
    """Return a half-open interval. Ignore unsupported units and multipart ranges."""
    match = re.fullmatch(r"bytes=([0-9]*)-([0-9]*)", value, re.I)
    if not match:
        return None
    left, right = match.groups()
    start = int(left) if left else max(0, size - int(right))
    stop = min(int(right) + 1, size) if left and right else size
    if start >= stop:
        raise ValueError("unsatisfiable range")
    return start, stop


class Viewer(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 30

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = self.path.partition("?")[0]
        if path == "/pillars":
            self.send_response(308)
            self.send_header("Location", "/pillars/")
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        match = re.fullmatch(r"/(?:pillars/)?([a-zA-Z0-9][a-zA-Z0-9._-]{0,199})?", path)
        if not match:
            return self.send_error(404)
        name = match[1] or "index.html"
        mime = TYPES.get(os.path.splitext(name)[1][1:])
        if not mime:
            return self.send_error(404)
        try:
            fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                         dir_fd=self.server.public)
        except OSError:
            return self.send_error(404)
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode):
            os.close(fd)
            return self.send_error(404)
        with os.fdopen(fd, "rb") as src:
            try:
                self.serve(src, info, mime)
            except (ConnectionError, TimeoutError):
                self.close_connection = True  # Seeking often cancels the previous request.

    def serve(self, src, info, mime):
        size = info.st_size
        etag = f'"{info.st_ino:x}-{size:x}-{info.st_mtime_ns:x}"'
        modified = self.date_time_string(info.st_mtime)
        tags = self.headers.get("If-None-Match")
        if tags is None:
            cached = self.headers.get("If-Modified-Since") == modified
        else:
            cached = any(t.strip() in ("*", etag, "W/" + etag) for t in tags.split(","))
        span = None
        if not cached and self.command == "GET" and self.headers.get("If-Range") in (None, etag, modified):
            try:
                span = byte_range(self.headers.get("Range", ""), size)
            except ValueError:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
        self.send_response(304 if cached else 206 if span else 200)
        self.send_header("Cache-Control", "private, no-cache")
        self.send_header("ETag", etag)
        self.send_header("Last-Modified", modified)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        if cached:
            return self.end_headers()
        start, stop = span or (0, size)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(stop - start))
        if span:
            self.send_header("Content-Range", f"bytes {start}-{stop - 1}/{size}")
        self.end_headers()
        if self.command == "HEAD":
            return
        src.seek(start)
        remaining = stop - start
        while remaining:
            chunk = src.read(min(remaining, 256 * 1024))
            if not chunk:
                self.close_connection = True
                break
            self.wfile.write(chunk)
            remaining -= len(chunk)


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8861
    with ThreadingHTTPServer(("127.0.0.1", port), Viewer) as server:
        server.public = os.open(Path(__file__).resolve().parent / "public",
                                os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        print(f"Serving http://127.0.0.1:{server.server_port}/", flush=True)
        server.serve_forever()
