"""Agent Office, a loopback-only, single-user application."""
import argparse
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import secrets
import sqlite3
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread, RLock, Timer
import webbrowser

import engine as e
import providers

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
STATIC = {"/" + f.name: f for f in WEB.iterdir() if f.suffix in (".css", ".js", ".svg", ".html")}
STATIC["/"] = WEB / "index.html"
DB = Path(os.environ.get("AGENT_OFFICE_HOME", ROOT / "local")) / "office.sqlite3"
LOCK = RLock()
NONCE = secrets.token_hex(24)


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def read():
    with closing(sqlite3.connect(DB)) as db:
        return json.loads(db.execute("select value from workspace where id=1").fetchone()[0])


def write(s, archive=False):
    data = encode(s)
    with closing(sqlite3.connect(DB)) as db, db:
        if archive:
            db.execute("insert or replace into workspace values(2,(select value from workspace where id=1))")
        db.execute("insert or replace into workspace values(1,?)", (data,))


def recover(s):
    for t in s["tasks"]:
        a = e.pending(t)
        if a:
            e.finish(t, a["id"], "unknown", "앱이 중단되어 결과를 확인할 수 없습니다. 자동 재실행하지 않았습니다.", False)


def boot():
    DB.parent.mkdir(exist_ok=True, parents=True)
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("create table if not exists workspace(id integer primary key, value blob not null)")
        db.execute("insert or ignore into workspace values(1,?)", (encode(e.initial()),))
    s = read()
    recover(s)
    write(s)


def checked(s):
    e.require(s["format"] == 1)
    for table in ["projects", "flows", "tasks"]:
        seen = set()
        for r in s[table]:
            key = r["id"]
            e.require(key.isascii() and key.isalnum() and key not in seen)
            seen.add(key)
            if table != "tasks":
                e.clean(r["name"], 40, True)
    e.find(s["projects"], "inbox")
    e.find(s["flows"], "manual")
    for r in s["projects"]:
        e.require(type(r["color"]) is int and 0 <= r["color"] < 6)
    for f in s["flows"]:
        e.check_steps(f["steps"])
    for t in s["tasks"]:
        t.update(e.fields(s, t))
        e.find(s["flows"], t["flow"])
        e.check_steps(t["steps"])
        e.require(t["status"] in e.STATUS and type(t["pos"]) is int and 0 <= t["pos"] <= len(t["steps"]))
        e.require(isinstance(t["updated"],str) and isinstance(t["history"],list))
        e.require(type(t["token"]) is int and type(t["version"]) is int)
        for entry in t["history"]:
            e.clean(entry["text"], 100000)
            e.require(type(entry["id"]) is str and type(entry.get("errors",[])) is list)
            if entry.get("current"):
                e.require(entry["kind"] == "output" and 0 <= entry["step"] < len(t["steps"]))
            e.require(entry["who"] in e.AGENTS and type(entry["step"]) is int)
            e.require(type(entry["at"]) is str and entry["kind"] in ("log","note","output","attempt","error","stale","approval"))
    recover(s)
    return s


def execute(tid, aid, agent, prompt):
    try:
        result = providers.run(agent, prompt)
    except Exception:
        result = ("unknown", "실행 오류 · 결과를 확인할 수 없습니다.", False)
    with LOCK:
        s = read()
        e.finish(e.find(s["tasks"], tid), aid, *result)
        write(s)


def process(p):
    with LOCK:
        s = read()
        op = p["op"]
        if op == "state":
            return dict(data=s, available={k: bool(v) for k, v in providers.discover().items()},
                        stamp=hashlib.sha256(encode(s)).hexdigest())
        if op == "stamp":
            return hashlib.sha256(encode(s)).hexdigest()
        if op == "restore":
            e.require(not any(e.pending(t) for t in s["tasks"]), "실행 중에는 복원할 수 없습니다.")
            e.require(p["stamp"] == hashlib.sha256(encode(s)).hexdigest(), "작업 내역이 바뀌었습니다. 새로고침하세요.")
            if p.get("undo"):
                with closing(sqlite3.connect(DB)) as db:
                    r = db.execute("select value from workspace where id=2").fetchone()
                e.require(r, "이전 복원 기록이 없습니다.")
                backup = json.loads(r[0])
            else:
                backup = p["data"]
            try:
                new = checked(backup)
            except Exception:
                raise ValueError("유효한 Agent Office 백업 파일이 아닙니다.")
            for t in new["tasks"]:
                t["token"] = secrets.randbits(45)
            write(new, True)
            return
        if op == "run":
            e.require(providers.discover().get(p["agent"]), "CLI가 없습니다. 직접 입력도 가능합니다.")
        result = e.change(s, p)
        if op == "preview":
            return dict(text=result, confirm=hashlib.sha256(result.encode()).hexdigest())
        if op == "diff":
            return result
        write(s)
        if op == "run":
            Thread(target=execute, args=result, daemon=True).start()
            return
        return result


class Handler(BaseHTTPRequestHandler):
    def send(self, status, data, mime="application/json; charset=utf-8"):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") != self.server.apphost:
            return self.send_error(403)
        f = STATIC.get(self.path.split("?")[0])
        if not f:
            return self.send_error(404)
        content = f.read_bytes()
        if f.suffix == ".html":
            content = content.replace(b"__NONCE__", NONCE.encode())
        self.send(200, content, {".js":"text/javascript",".css":"text/css",".html":"text/html",".svg":"image/svg+xml"}[f.suffix]+"; charset=utf-8")

    def do_POST(self):
        if (self.path != "/action" or self.headers.get("Host") != self.server.apphost or
            self.headers.get("Origin") != "http://" + self.server.apphost or
            self.headers.get("X-Office") != NONCE):
            return self.send(403, encode({"error":"세션이 만료됐습니다. 페이지를 새로고침하세요."}))
        try:
            n = int(self.headers["Content-Length"])
            e.require(0 < n <= 64*1024*1024, "요청이 너무 큽니다.")
            payload = process(json.loads(self.rfile.read(n)))
            self.send(200, encode({"value":payload}))
        except ValueError as exc:
            self.send(400, encode({"error":str(exc)[:240]}))
        except (TypeError, AttributeError, IndexError, KeyError):
            self.send(400, encode({"error":"요청 형식을 확인해 주세요."}))
        except sqlite3.Error:
            self.send(500, encode({"error":"저장소 오류입니다. 디스크 공간과 권한을 확인하세요."}))

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--open",action="store_true")
    cli.add_argument("--port",type=int,default=8765)
    args = cli.parse_args()
    host = f"127.0.0.1:{args.port}"
    url = "http://" + host + "/"
    try:
        server = ThreadingHTTPServer(("127.0.0.1",args.port),Handler)
    except OSError:
        import urllib.request
        try:
            if b"Agent Office" not in urllib.request.urlopen(url,timeout=2).read(1000):
                raise ValueError()
        except Exception:
            raise SystemExit("Port already in use: " + host)
        if args.open:
            webbrowser.open(url)
        raise SystemExit()
    server.apphost = host
    boot()
    print("Agent Office  " + url + "  |  Stop: Ctrl+C",flush=True)
    if args.open:
        Timer(.3,webbrowser.open,args=[url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
