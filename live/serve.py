#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
serve.py —— 本地/内网预览服务，演示"页面侧实时更新"的三件套

  GET /            静态页面（ETag + must-revalidate，命中即 304）
  GET /data.js     数据包（ETag + 30s 缓存，命中即 304，省流量）
  GET /api/meta    极轻量版本信息（no-store），轮询兜底用
  GET /api/live    text/event-stream，数据包一更新就推一条 build 事件

用法: python serve.py --dir out --port 8787
"""

import argparse
import hashlib
import json
import mimetypes
import os
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

ROOT = Path(".")
_etag_cache = {}
_etag_lock = threading.Lock()


def file_etag(path: Path) -> tuple[str, bytes]:
    """按 (mtime, size) 缓存内容的 md5，避免每次请求都读 900KB。"""
    st = path.stat()
    key = (str(path), st.st_mtime_ns, st.st_size)
    with _etag_lock:
        hit = _etag_cache.get(key)
    if hit:
        return hit
    data = path.read_bytes()
    tag = '"' + hashlib.md5(data).hexdigest() + '"'
    with _etag_lock:
        _etag_cache[key] = (tag, data)
    return tag, data


def read_manifest() -> dict:
    path = ROOT / "manifest.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


class Handler(BaseHTTPRequestHandler):
    server_version = "live-demo/1.0"
    protocol_version = "HTTP/1.1"

    # ------------------------------------------------------------- 基础响应

    def _send(self, status, body: bytes = b"", headers=None, head_only=False):
        self.send_response(status)
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if not head_only and body:
            self.wfile.write(body)

    def _json(self, obj, status=HTTPStatus.OK):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self._send(status, body, {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store"})

    def _cache_headers(self, path: Path) -> dict:
        if path.suffix == ".html":
            return {"Cache-Control": "no-cache, must-revalidate"}
        if path.suffix in (".js", ".json", ".csv"):
            return {"Cache-Control": "public, max-age=30, must-revalidate"}
        if path.suffix in (".svg", ".png", ".webp", ".ico"):
            return {"Cache-Control": "public, max-age=86400"}
        return {"Cache-Control": "no-cache"}

    # ----------------------------------------------------------------- 路由

    def do_HEAD(self):
        self.do_GET(head_only=True)

    def do_GET(self, head_only=False):
        route = urlparse(self.path).path
        if route == "/api/meta":
            return self.handle_meta()
        if route == "/api/live":
            return self.handle_sse()
        return self.handle_static(route, head_only)

    def handle_meta(self):
        manifest = read_manifest()
        if not manifest:
            return self._json({"ready": False}, HTTPStatus.SERVICE_UNAVAILABLE)
        self._json(
            {
                "ready": True,
                "version": manifest.get("version"),
                "asOf": manifest.get("asOf"),
                "builtAt": manifest.get("builtAt"),
                "matchCount": manifest.get("matchCount"),
            }
        )

    def handle_static(self, route: str, head_only: bool):
        rel = unquote(route).lstrip("/") or "index.html"
        candidate = (ROOT / rel).resolve()
        try:
            candidate.relative_to(ROOT.resolve())  # 目录穿越保护
        except ValueError:
            return self._send(HTTPStatus.FORBIDDEN, b"forbidden")
        if candidate.is_dir():
            candidate = candidate / "index.html"
        if not candidate.is_file():
            return self._send(HTTPStatus.NOT_FOUND, b"not found")

        etag, data = file_etag(candidate)
        headers = self._cache_headers(candidate)
        headers["ETag"] = etag
        headers.setdefault("Content-Type", mimetypes.guess_type(candidate.name)[0] or "application/octet-stream")
        if headers["Content-Type"].startswith("text/") or headers["Content-Type"] in (
            "application/javascript",
            "application/json",
        ):
            headers["Content-Type"] += "; charset=utf-8"

        if self.headers.get("If-None-Match") == etag:
            return self._send(HTTPStatus.NOT_MODIFIED, b"", headers, head_only=True)
        self._send(HTTPStatus.OK, data, headers, head_only)

    def handle_sse(self):
        """SSE：长连接 + 心跳 + 版本变化推送。"""
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Accel-Buffering", "no")
        self.end_headers()

        def emit(event: str, payload: dict):
            chunk = f"event: {event}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n".encode("utf-8")
            self.wfile.write(chunk)
            self.wfile.flush()

        manifest = read_manifest()
        version = manifest.get("version")
        try:
            emit(
                "hello",
                {
                    "version": version,
                    "asOf": manifest.get("asOf"),
                    "builtAt": manifest.get("builtAt"),
                    "matchCount": manifest.get("matchCount"),
                },
            )
        except (BrokenPipeError, ConnectionResetError):
            return

        mtime = (ROOT / "manifest.json").stat().st_mtime if (ROOT / "manifest.json").exists() else 0
        last_beat = time.time()
        try:
            while True:
                time.sleep(1.0)
                path = ROOT / "manifest.json"
                if not path.exists():
                    continue
                current = path.stat().st_mtime
                if current != mtime:
                    mtime = current
                    fresh = read_manifest()
                    if fresh.get("version") and fresh["version"] != version:
                        version = fresh["version"]
                        emit(
                            "build",
                            {
                                "version": version,
                                "asOf": fresh.get("asOf"),
                                "builtAt": fresh.get("builtAt"),
                                "matchCount": fresh.get("matchCount"),
                            },
                        )
                        last_beat = time.time()
                elif time.time() - last_beat > 15:
                    self.wfile.write(b": ping\n\n")
                    self.wfile.flush()
                    last_beat = time.time()
        except (BrokenPipeError, ConnectionResetError):
            return

    def log_message(self, fmt, *args):
        if "/api/live" in str(args):
            return
        super().log_message(fmt, *args)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default="out")
    ap.add_argument("--port", type=int, default=8787)
    ap.add_argument("--host", default="127.0.0.1")
    args = ap.parse_args()

    global ROOT
    ROOT = Path(args.dir).resolve()
    if not (ROOT / "index.html").exists():
        raise SystemExit(f"{ROOT} 里没有 index.html，先跑 collect.py")

    srv = ThreadingHTTPServer((args.host, args.port), Handler)
    srv.daemon_threads = True
    print(f"服务已启动: http://{args.host}:{args.port}/   (Ctrl+C 停止)")
    print(f"根目录: {ROOT}")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止")
    finally:
        srv.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
