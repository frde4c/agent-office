"""Agent Office, a loopback-only, single-user application."""
import argparse
from contextlib import closing, contextmanager
import hashlib
import json
import os
from pathlib import Path
import queue
import secrets
import sqlite3
import socket
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread, RLock, Timer
from urllib.parse import parse_qs, urlsplit
import webbrowser

import engine as e
import providers

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
STATIC = {"/" + f.name: f for f in WEB.iterdir() if f.suffix in (".css", ".js", ".svg", ".html")}
STATIC["/"] = WEB / "index.html"


def workspace_dir():
    if os.environ.get("AGENT_OFFICE_HOME"):
        return Path(os.environ["AGENT_OFFICE_HOME"])
    if sys.platform == "darwin":
        return Path.home() / "Library/Application Support/Agent Office"
    app_dir = Path(sys.executable).parent if getattr(sys, "frozen", False) else ROOT
    return app_dir / "local"


DB = workspace_dir() / "office.sqlite3"
LOCK = RLock()
NONCE = secrets.token_hex(24)
on_result = None
on_minimize = None

_SSE_LOCK = RLock()
_SSE_CLIENTS = set()

DEFAULT_PREFS = {
    "theme": "system",
    "sidebar_collapsed": False,
    "right_panel_open": True,
    "last_page": "chat",
    "last_task": "",
    "win_bounds": None,
}


@contextmanager
def workspace_lock():
    """Keep the desktop and browser editions from running different writers."""
    DB.parent.mkdir(exist_ok=True, parents=True)
    with (DB.parent / "office.lock").open("a+b") as guard:
        guard.seek(0)
        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(guard.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise RuntimeError("같은 데이터 폴더를 사용 중인 Agent Office를 먼저 종료하세요.") from exc
        yield


class LocalServer(ThreadingHTTPServer):
    allow_reuse_address = False

    def server_bind(self):
        if os.name == "nt":
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()
        self.apphost = "127.0.0.1:" + str(self.server_port)


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def close_sse():
    with _SSE_LOCK:
        for q in list(_SSE_CLIENTS):
            try:
                q.put_nowait(None)
            except Exception:
                pass
        _SSE_CLIENTS.clear()


def broadcast(event_name="update", payload=None):
    msg = f"event: {event_name}\ndata: {json.dumps(payload or {}, ensure_ascii=False)}\n\n".encode("utf-8")
    with _SSE_LOCK:
        dead = []
        for q in list(_SSE_CLIENTS):
            try:
                q.put_nowait(msg)
            except Exception:
                dead.append(q)
        for q in dead:
            _SSE_CLIENTS.discard(q)


def read():
    with closing(sqlite3.connect(DB)) as db:
        return json.loads(db.execute("select value from workspace where id=1").fetchone()[0])


def write(s, archive=False):
    data = encode(s)
    with closing(sqlite3.connect(DB)) as db, db:
        if archive:
            db.execute("insert or replace into workspace values(2,(select value from workspace where id=1))")
        db.execute("insert or replace into workspace values(1,?)", (data,))
    broadcast("update", {"stamp": hashlib.sha256(data).hexdigest()})


def read_prefs():
    prefs = dict(DEFAULT_PREFS)
    if not DB.exists():
        return prefs
    try:
        with closing(sqlite3.connect(DB)) as db:
            row = db.execute("select value from workspace where id=3").fetchone()
        if row:
            raw = json.loads(row[0])
            if isinstance(raw, dict):
                if raw.get("theme") in ("system", "light", "dark"):
                    prefs["theme"] = raw["theme"]
                if isinstance(raw.get("sidebar_collapsed"), bool):
                    prefs["sidebar_collapsed"] = raw["sidebar_collapsed"]
                if isinstance(raw.get("right_panel_open"), bool):
                    prefs["right_panel_open"] = raw["right_panel_open"]
                if isinstance(raw.get("last_page"), str) and len(raw["last_page"]) <= 40:
                    prefs["last_page"] = raw["last_page"]
                if isinstance(raw.get("last_task"), str) and len(raw["last_task"]) <= 40:
                    prefs["last_task"] = raw["last_task"]
                wb = raw.get("win_bounds")
                if isinstance(wb, dict) and all(isinstance(wb.get(k), int) for k in ("x", "y", "w", "h")):
                    prefs["win_bounds"] = {"x": wb["x"], "y": wb["y"], "w": wb["w"], "h": wb["h"]}
    except (sqlite3.Error, ValueError, TypeError):
        pass
    return prefs


def write_prefs(patch):
    cur = read_prefs()
    if isinstance(patch, dict):
        if patch.get("theme") in ("system", "light", "dark"):
            cur["theme"] = patch["theme"]
        if isinstance(patch.get("sidebar_collapsed"), bool):
            cur["sidebar_collapsed"] = patch["sidebar_collapsed"]
        if isinstance(patch.get("right_panel_open"), bool):
            cur["right_panel_open"] = patch["right_panel_open"]
        if isinstance(patch.get("last_page"), str) and len(patch["last_page"]) <= 40:
            cur["last_page"] = patch["last_page"]
        if isinstance(patch.get("last_task"), str) and len(patch["last_task"]) <= 40:
            cur["last_task"] = patch["last_task"]
        wb = patch.get("win_bounds")
        if isinstance(wb, dict) and all(isinstance(wb.get(k), int) for k in ("x", "y", "w", "h")):
            cur["win_bounds"] = {"x": wb["x"], "y": wb["y"], "w": wb["w"], "h": wb["h"]}
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("insert or replace into workspace values(3,?)", (encode(cur),))
    return cur


def has_undo():
    with closing(sqlite3.connect(DB)) as db:
        return db.execute("select 1 from workspace where id=2").fetchone() is not None


def recover(s):
    for t in s["tasks"]:
        a = e.pending(t)
        if a:
            e.finish(t, a["id"], "unknown", "앱이 중단되어 결과를 확인할 수 없습니다. 자동 재실행하지 않았습니다.", False)
        run = e.active_run(t)
        if run:
            aid = run.get("active_attempt_id", "")
            run["status"] = "unknown"
            run["active_attempt_id"] = ""
            for st in run.get("steps", []):
                if st.get("status") == "running":
                    st["status"] = "unknown"
                    st["end"] = e.now()
            for n in e._normalize_queued_notes(run):
                if n.get("state") == "sent":
                    n["state"] = "uncertain"
                    n["attempt_id"] = ""
            if aid:
                ha = next((h for h in reversed(t["history"]) if h["id"] == aid), None)
                if ha and ha.get("state") == "running":
                    ha.update(state="unknown", end=e.now())
            t["status"] = "unknown"
            e.add_message(t, "system", "시스템", "중단 복구", "앱이 종료되어 이전 실행 결과를 확인할 수 없습니다. 자동 재실행하지 않았습니다.", kind="notice", run_id=run["id"], warn=True)


def boot():
    DB.parent.mkdir(exist_ok=True, parents=True)
    with closing(sqlite3.connect(DB)) as db, db:
        db.execute("create table if not exists workspace(id integer primary key, value blob not null)")
        db.execute("insert or ignore into workspace values(1,?)", (encode(e.initial()),))
        # Preserve a one-time pre-v2 safety snapshot (id=4) before adding Room/Run fields
        existing_row = db.execute("select value from workspace where id=1").fetchone()[0]
        parsed = json.loads(existing_row)
        needs_snapshot = any("runs" not in t for t in parsed.get("tasks", []))
        if needs_snapshot:
            db.execute("insert or ignore into workspace values(4,?)", (existing_row,))
    s = read()
    e.ensure_workspace(s)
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
        f["steps"] = e.check_steps(f["steps"])
    for t in s["tasks"]:
        t.update(e.fields(s, t))
        e.find(s["flows"], t["flow"])
        t["steps"] = e.check_steps(t["steps"])
        e.require(t["status"] in e.STATUS and type(t["pos"]) is int and 0 <= t["pos"] <= len(t["steps"]))
        e.require(isinstance(t["updated"], str) and isinstance(t["history"], list))
        e.require(type(t["token"]) is int and type(t["version"]) is int)
        t["archived"] = bool(t.get("archived", False))
        for entry in t["history"]:
            e.clean(entry["text"], 100000)
            e.require(type(entry["id"]) is str and type(entry.get("errors", [])) is list)
            if entry.get("current"):
                e.require(entry["kind"] == "output" and 0 <= entry["step"] < len(t["steps"]))
            e.require(entry["who"] in e.AGENTS and type(entry["step"]) is int)
            e.require(type(entry["at"]) is str and entry["kind"] in ("log", "note", "output", "attempt", "error", "stale", "approval"))
        e.ensure_room(t)
    e.ensure_agents(s)
    recover(s)
    return s


def execute(tid, aid, agent, prompt):
    """Legacy v1 single-step executor."""
    try:
        result = providers.run(agent, prompt, cancel_key=aid)
    except Exception:
        result = ("unknown", "실행 오류 · 결과를 확인할 수 없습니다.", False)
    with LOCK:
        s = read()
        try:
            task = e.find(s["tasks"], tid)
            e.finish(task, aid, *result)
            write(s)
        except ValueError:
            pass
    if on_result:
        on_result(agent, result[0])


def _check_cli_ready(agents_needed):
    """Verify official CLI presence and known auth state before spending earlier steps' quota."""
    prov = providers.details()
    for ag in agents_needed:
        if ag not in e.AI_AGENTS:
            continue
        info = prov.get(ag) or {}
        if not info.get("detected"):
            if ag == "Gemini" and info.get("legacy_path"):
                raise ValueError("Gemini 자동 실행 경로인 Antigravity CLI(agy)가 설치되어 있지 않습니다(구 gemini CLI는 개인 구독 지원 종료). 역할 배정에서 Codex/Claude로 변경하거나 Gemini 일반 앱 수동 연계를 이용해 주세요.")
            raise ValueError(f"{ag} 공식 CLI가 감지되지 않았습니다. AI 관리에서 설치 상태를 확인하거나 역할 배정에서 다른 AI를 선택해 주세요.")
        auth = info.get("auth") or {}
        if auth.get("auto") and auth.get("state") == "logged_out":
            raise ValueError(f"{ag} CLI에 로그인되어 있지 않습니다. AI 관리에서 공식 로그인을 완료한 뒤 다시 시도해 주세요.")
        quota_err = providers.quota_exhausted_reason(info.get("quota"))
        if quota_err:
            raise ValueError(f"{ag} AI: {quota_err}")


def execute_run(tid, run_id):
    """v2 Program-controlled multi-AI orchestration worker."""
    last_agent = ""
    last_state = "ok"
    while True:
        with LOCK:
            s = read()
            try:
                task = e.find(s["tasks"], tid)
                run = e.find(task["runs"], run_id)
                if run["status"] == "running" and run["step_idx"] < len(run["steps"]) and run["calls"] < run["max_calls"]:
                    next_step = run["steps"][run["step_idx"]]
                    # Pre-flight server checks BEFORE creating any attempt record or counting calls
                    e.check_agent_policy(s, next_step["agent"], run.get("importance", task.get("importance", "medium")))
                    e.check_vendor_consent(task, next_step["agent"], mask=run.get("mask", True))
                    _check_cli_ready([next_step["agent"]])
                nxt = e.start_next_run_step(task, run_id, state=s)
                write(s)
            except ValueError as exc:
                try:
                    task = e.find(s["tasks"], tid)
                    run = e.find(task["runs"], run_id)
                    run["status"] = "paused"
                    task["status"] = "doing"
                    e.add_message(task, "system", "시스템", "실행 사전 차단", str(exc), kind="notice", run_id=run_id, warn=True)
                    write(s)
                except ValueError:
                    pass
                return
        if not nxt:
            break
        attempt_id, agent, prompt = nxt
        last_agent = agent
        try:
            state, payload, diag = providers.run_orchestration(agent, prompt, cancel_key=attempt_id)
        except Exception:
            state, payload, diag = "unknown", "실행 오류 · 결과를 확인할 수 없습니다.", ""
        last_state = state
        with LOCK:
            s = read()
            try:
                task = e.find(s["tasks"], tid)
                decision = e.complete_run_step(task, run_id, attempt_id, state, payload, diag)
                write(s)
            except ValueError:
                return
        if not decision.get("next"):
            break
    if on_result and last_agent:
        on_result(last_agent, last_state)


def process(p):
    op = p["op"]
    if op == "minimize":
        minimize = on_minimize
        if minimize is None:
            raise ValueError("데스크톱 앱에서만 최소화할 수 있습니다.")
        minimize()
        return True
    if op == "check_auth":
        agent = p.get("agent")
        providers.refresh_auth([agent] if agent else None)
        prov = providers.details()
        broadcast("auth", {})
        return dict(available={k: v["detected"] for k, v in prov.items()}, providers=prov)
    if op == "check_quota":
        agent = p.get("agent")
        providers.refresh_quota([agent] if agent else None, background=bool(p.get("background", False)))
        prov = providers.details()
        broadcast("auth", {})
        return dict(available={k: v["detected"] for k, v in prov.items()}, providers=prov)
    if op == "login_cli":
        providers.launch_login(p.get("agent", ""))
        return True
    with LOCK:
        if op == "prefs":
            return write_prefs(p.get("prefs", {}))
        s = read()
        e.ensure_workspace(s)
        if op == "state":
            prov = providers.details()
            return dict(
                data=s,
                desktop=on_minimize is not None,
                available={k: v["detected"] for k, v in prov.items()},
                providers=prov,
                prefs=read_prefs(),
                has_undo=has_undo(),
                stamp=hashlib.sha256(encode(s)).hexdigest(),
            )
        if op == "stamp":
            return hashlib.sha256(encode(s)).hexdigest()
        if op == "restore":
            e.require(not any(e.pending(t) or e.active_run(t) for t in s["tasks"]), "실행 중에는 복원할 수 없습니다.")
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
                if not p.get("undo"):
                    # Never trust external backup JSON's pre-approved vendor consents
                    t["approved_vendors"] = []
                    t["vendor_consents"] = {}
            write(new, True)
            return
        if op == "run":
            _check_cli_ready([p["agent"]])

        result = e.change(s, p)
        if op == "preview":
            return dict(text=result, confirm=hashlib.sha256(result.encode()).hexdigest())
        if op in ("diff", "compare", "artifact_compare"):
            return result
        if op in ("chat_send", "run_continue") and isinstance(result, dict) and result.get("run_id"):
            task_obj = e.find(s["tasks"], p["id"])
            run_obj = e.find(task_obj["runs"], result["run_id"])
            planned_agents = [st["agent"] for st in run_obj["steps"][run_obj["step_idx"]:] if st["agent"] in e.AI_AGENTS]
            _check_cli_ready(planned_agents)
        write(s)

        if op == "run":
            Thread(target=execute, args=result, daemon=True).start()
            return
        if op in ("chat_send", "run_continue") and isinstance(result, dict) and result.get("run_id"):
            Thread(target=execute_run, args=(p["id"], result["run_id"]), daemon=True).start()
            return result
        if op == "run_cancel" and isinstance(result, tuple):
            _, attempt_id = result
            if attempt_id:
                providers.cancel(attempt_id)
            return True
        if op == "run_intervene" and isinstance(result, dict) and result.get("action") == "immediate":
            attempt_id = result.get("attempt_id")
            if attempt_id:
                providers.cancel(attempt_id)
            return result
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

    def _serve_sse(self, query):
        token = (parse_qs(query).get("token") or [""])[0]
        if token != NONCE:
            return self.send_error(403)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        q = queue.SimpleQueue()
        with _SSE_LOCK:
            _SSE_CLIENTS.add(q)
        try:
            self.wfile.write(b"event: ready\ndata: {}\n\n")
            self.wfile.flush()
            while True:
                try:
                    chunk = q.get(timeout=15)
                except queue.Empty:
                    chunk = b": keepalive\n\n"
                if chunk is None:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError, OSError):
            pass
        finally:
            with _SSE_LOCK:
                _SSE_CLIENTS.discard(q)

    def do_GET(self):
        if self.headers.get("Host") != self.server.apphost:
            return self.send_error(403)
        parsed = urlsplit(self.path)
        if parsed.path == "/events":
            return self._serve_sse(parsed.query)
        f = STATIC.get(parsed.path)
        if not f or not f.exists():
            return self.send_error(404)
        content = f.read_bytes()
        if f.suffix == ".html":
            content = content.replace(b"__NONCE__", NONCE.encode())
        self.send(200, content, {".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml"}[f.suffix] + "; charset=utf-8")

    def do_POST(self):
        if (self.path != "/action" or self.headers.get("Host") != self.server.apphost or
            self.headers.get("Origin") != "http://" + self.server.apphost or
            self.headers.get("X-Office") != NONCE):
            return self.send(403, encode({"error": "세션이 만료됐습니다. 페이지를 새로고침하세요."}))
        try:
            n = int(self.headers["Content-Length"])
            e.require(0 < n <= 64 * 1024 * 1024, "요청이 너무 큽니다.")
            payload = process(json.loads(self.rfile.read(n)))
            self.send(200, encode({"value": payload}))
        except json.JSONDecodeError:
            self.send(400, encode({"error": "요청 데이터 형식이 올바르지 않습니다."}))
        except ValueError as exc:
            self.send(400, encode({"error": str(exc)[:240]}))
        except (TypeError, AttributeError, IndexError, KeyError):
            self.send(400, encode({"error": "요청 형식을 확인해 주세요."}))
        except sqlite3.Error:
            self.send(500, encode({"error": "저장소 오류입니다. 디스크 공간과 권한을 확인하세요."}))

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    cli = argparse.ArgumentParser()
    cli.add_argument("--open", action="store_true")
    cli.add_argument("--port", type=int, default=8765)
    args = cli.parse_args()
    host = f"127.0.0.1:{args.port}"
    url = "http://" + host + "/"
    try:
        server = LocalServer(("127.0.0.1", args.port), Handler)
    except OSError:
        import urllib.request
        try:
            if b"Agent Office" not in urllib.request.urlopen(url, timeout=2).read(1000):
                raise ValueError()
        except Exception:
            raise SystemExit("Port already in use: " + host)
        if args.open:
            webbrowser.open(url)
        raise SystemExit()
    with server, workspace_lock():
        boot()
        providers.refresh_auth_async()
        providers.refresh_quota_async(on_done=lambda: broadcast("auth", {}))
        print("Agent Office  " + url + "  |  Stop: Ctrl+C", flush=True)
        if args.open:
            Timer(.3, webbrowser.open, args=[url]).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
