# -*- coding: utf-8 -*-
"""阿瓦隆 iPhone 局域网版。放到 a-Shell mini 文件夹，运行 python3 ~/Documents/avalon.py。
游戏仅在本机和同一网络内运行。保持本应用在前台。用 Ctrl+C 结束服务。
"""
import base64
import io
import ipaddress
import json
import os
import secrets
import socket
from socketserver import TCPServer
import sys
import threading
import time
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def local_ip():
    # Personal Hotspot can be active even when the default route is cellular
    # or missing. Only prefer its common gateway if this phone owns it.
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.bind(("172.20.10.1", 0))
            return ["172.20.10.1"]
    except OSError:
        pass
    # Ask the OS which interface it would use. UDP connect sends no data.
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("192.0.2.1", 9))
            address = sock.getsockname()[0]
            addr = ipaddress.ip_address(address)
            if addr.is_private and not (addr.is_loopback or addr.is_unspecified):
                return [address]
    except OSError:
        pass
    return []


class Relay:
    """Only the loopback game page runs the engine. Clients receive their own answers."""
    def __init__(self):
        self.key = secrets.token_hex(24)
        self.lock = threading.Condition()
        self.waiting = {}
        self.sequence = 0
        self.ready = threading.Event()

    def submit(self, command):
        with self.lock:
            if len(self.waiting) >= 48:
                return {"error": "牌桌繁忙，请稍后重试"}
            self.sequence += 1
            number = self.sequence
            record = [command, None]
            self.waiting[number] = record
            self.lock.notify_all()
            self.lock.wait_for(lambda: record[1] is not None, timeout=4.8)
            del self.waiting[number]
            return record[1]

    def step(self, replies):
        with self.lock:
            self.ready.set()
            for number, answer in replies:
                if number in self.waiting:
                    self.waiting[number][1] = answer
            self.lock.notify_all()

            def batch():
                return [(i, row[0]) for i, row in self.waiting.items() if row[1] is None][:12]
            return self.lock.wait_for(batch, timeout=1.8) or []


TYPES = {"html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8",
         "css": "text/css; charset=utf-8", "svg": "image/svg+xml", "webp": "image/webp",
         "woff": "font/woff", "txt": "text/plain; charset=utf-8"}


class TableHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def respond(self, body, status=200, mime="application/json; charset=utf-8"):
        if not isinstance(body, bytes):
            body = json.dumps(body, separators=(",", ":")).encode("ascii")
        try:
            self.send_response(status)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(body)
        except OSError:
            pass

    @property
    def local(self):
        return (self.client_address[0] == "127.0.0.1" and
                self.headers.get("Host") == "127.0.0.1:%d" % self.server.server_port)

    def do_GET(self):
        path = self.path.partition("?")[0]
        if path in ("/", "/index.html"):
            page = self.server.files["/index.html"]
            tags = b'<meta name="phone" content="guest">'
            if self.local:
                self.server.opened.set()
                tags = ('<meta name="phone" content="host"><meta name="table-key" content="%s">'
                        '<script defer src="/host.js"></script>' % self.server.relay.key).encode()
            page = page.replace(b'<script defer src="/app.js">', tags + b'<script defer src="/app.js">')
            return self.respond(page, mime=TYPES["html"])
        if path not in self.server.files or (path == "/host.js" and not self.local):
            return self.respond({}, 404)
        return self.respond(self.server.files[path], mime=TYPES[path.rsplit(".", 1)[1]])

    def do_POST(self):
        relay = self.server.relay
        bridge = self.path == "/table/step"
        if not bridge and self.path != "/api":
            return self.respond({}, 404)
        if (self.headers.get_content_type() != "application/json" or
                self.headers.get("Sec-Fetch-Site") == "cross-site" or
                self.headers.get("Origin", "http://" + self.headers.get("Host","")) != "http://" + self.headers.get("Host","")):
            return self.respond({}, 403)
        if bridge and (not self.local or self.headers.get("X-Table-Key") != relay.key):
            return self.respond({}, 403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= (8*1024*1024 if bridge else 16384):
                return self.respond({}, 413)
            obj = json.loads(self.rfile.read(size))
            if bridge:
                return self.respond(relay.step(obj))
            if not isinstance(obj, dict):
                return self.respond({}, 400)
        except (ValueError, TypeError, RecursionError, OSError):
            return self.respond({}, 400)
        if obj.get("type") == "network":
            return self.respond({"ips":local_ip() if self.local else [], "port":self.server.server_port})
        if obj.get("type") == "create" and not self.local:
            return self.respond({"error":"请在开房手机上创建房间"})
        answer = relay.submit(obj)
        if answer is None:
            return self.respond({"error":"请让开房手机保持游戏页面在前台"},503)
        self.respond(answer)


class TableServer(ThreadingHTTPServer):
    request_queue_size = 48
    # The default HTTPServer looks up the device hostname at startup.
    # Avoid blocking on DNS when the Wi-Fi has no internet.
    def server_bind(self):
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.socket.getsockname()[:2]


def main():
    with zipfile.ZipFile(io.BytesIO(base64.b64decode(DATA))) as archive:
        files = {"/"+name:archive.read(name) for name in archive.namelist()}
    try:
        server = TableServer(("0.0.0.0", 1530), TableHandler)
    except OSError:
        server = TableServer(("0.0.0.0", 0), TableHandler)
    server.files = files
    server.opened = threading.Event()
    server.relay = Relay()
    url = "http://127.0.0.1:%d/" % server.server_port
    zh = (os.getenv("LC_ALL") or os.getenv("LC_MESSAGES") or os.getenv("LANG", "")).lower().startswith("zh")
    print("阿瓦隆 · 开房手机请保持此应用在前台，勿锁屏。" if zh else "Avalon · Keep the host app in the foreground and the phone unlocked.", flush=True)
    print("本机牌桌" if zh else "Host", url, flush=True)
    print(("本机开热点时，朋友也可用 Safari 打开 http://路由器地址:%d/，再输入房号。" if zh else "On your hotspot, guests can open http://ROUTER_IP:%d/ in Safari and enter the room code.") % server.server_port, flush=True)
    worker = threading.Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        if "--no-open" not in sys.argv:
            # a-Shell provides an in-app browser. Keep Python and the game on screen together.
            previous = os.environ.get("BROWSER")
            try:
                os.environ["BROWSER"] = "internalbrowser"
                if hasattr(os, "system"):
                    try:
                        os.system("internalbrowser " + url)
                    except OSError:
                        pass
                if not server.opened.wait(3):
                    import webbrowser
                    try:
                        webbrowser.open(url)
                    except (webbrowser.Error, OSError, AttributeError):
                        pass
            finally:
                if previous is None:
                    os.environ.pop("BROWSER", None)
                else:
                    os.environ["BROWSER"] = previous
            if not server.relay.ready.wait(6):
                print("如未显示牌桌，请更新 a-Shell mini，按 Ctrl+C 后重新运行。" if zh else "If the table does not open, update a-Shell mini, press Ctrl+C and try again.", flush=True)
        while worker.is_alive():
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("牌桌已关闭。" if zh else "Table closed.")
    finally:
        server.shutdown()
        server.server_close()


# Compressed game scripts, interface, artwork and licenses. Built by iphone/build.py.
DATA = b"""
# EMBEDDED_DATA
"""
if __name__ == "__main__":
    main()
