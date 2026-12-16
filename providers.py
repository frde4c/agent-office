"""Text-only jobs. Child processes receive data on stdin, never in shell arguments."""
from concurrent.futures import ThreadPoolExecutor
import json
import math
import os
import re
import shlex
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from threading import Event, Lock, Thread
from pathlib import Path

import engine as e

TOOLS = {"Codex": "codex", "Claude": "claude", "Gemini": "agy"}

SCHEMA = {
    "type": "object",
    "properties": {"text": {"type": "string"}, "passed": {"type": "boolean"}},
    "required": ["text", "passed"],
    "additionalProperties": False,
}

ORCH_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "artifact": {
            "anyOf": [
                {"type": "null"},
                {
                    "type": "object",
                    "properties": {
                        "title": {"type": "string"},
                        "format": {"type": "string", "enum": ["markdown", "text", "code"]},
                        "content": {"type": "string"},
                    },
                    "required": ["title", "format", "content"],
                    "additionalProperties": False,
                },
            ]
        },
        "review": {
            "anyOf": [
                {"type": "null"},
                {
                    "type": "object",
                    "properties": {
                        "verdict": {"type": "string", "enum": ["pass", "revise"]},
                        "issues": {
                            "type": "array",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "severity": {"type": "string", "enum": ["major", "minor"]},
                                    "reason": {"type": "string"},
                                    "suggestion": {"type": "string"},
                                },
                                "required": ["severity", "reason", "suggestion"],
                                "additionalProperties": False,
                            },
                        },
                    },
                    "required": ["verdict", "issues"],
                    "additionalProperties": False,
                },
            ]
        },
        "warnings": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "artifact", "review", "warnings"],
    "additionalProperties": False,
}

_AUTH_LOCK = Lock()
_AUTH_CACHE = {}
_QUOTA_CACHE = {}
_CLAUDE_USAGE_LAST_TS = 0.0
_CLAUDE_USAGE_BACKOFF_UNTIL = 0.0

_PROC_LOCK = Lock()
_RUNNING_PROCS = {}  # cancel_key -> {"proc": Popen, "cancelled": Event}
_CANCELLED_KEYS = set()  # cancel keys requested before Popen registration


def _effective_path():
    """GUI에서 실행할 때 빠질 수 있는 CLI 설치 경로를 현재 PATH 뒤에 추가합니다."""
    parts = []

    def add_list(raw):
        if not raw:
            return
        for item in raw.split(os.pathsep):
            expanded = os.path.expandvars(item.strip().strip('"'))
            if expanded and expanded not in parts:
                parts.append(expanded)

    add_list(os.environ.get("PATH", ""))

    if sys.platform == "darwin":
        home = Path.home()
        for directory in (
            home / ".local/bin", home / ".npm-global/bin", home / ".volta/bin",
            home / ".nvm/current/bin", home / ".bun/bin", home / ".agy/bin",
            home / ".gemini/antigravity/bin",
            Path("/opt/homebrew/bin"), Path("/usr/local/bin"),
        ):
            if directory.is_dir() and str(directory) not in parts:
                parts.append(str(directory))
    elif os.name == "nt":
        try:
            import winreg
            reg_paths = [
                (winreg.HKEY_CURRENT_USER, r"Environment"),
                (winreg.HKEY_LOCAL_MACHINE, r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment"),
            ]
            for root, subkey in reg_paths:
                try:
                    with winreg.OpenKey(root, subkey) as key:
                        val, _ = winreg.QueryValueEx(key, "Path")
                        add_list(val)
                except OSError:
                    pass
        except ImportError:
            pass
        for fallback in (
            os.path.expandvars(r"%APPDATA%\npm"),
            os.path.expandvars(r"%USERPROFILE%\.local\bin"),
            os.path.expandvars(r"%LOCALAPPDATA%\agy\bin"),
            os.path.expandvars(r"%LOCALAPPDATA%\Programs\Antigravity\bin"),
            os.path.expandvars(r"%APPDATA%\Antigravity\bin"),
            os.path.expandvars(r"%USERPROFILE%\.gemini\antigravity\bin"),
            r"C:\Program Files\nodejs",
        ):
            if fallback and fallback not in parts and Path(fallback).is_dir():
                parts.append(fallback)

    return os.pathsep.join(parts)


def _clean_env():
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.upper().endswith(("_API_KEY", "_AUTH_TOKEN", "_BASE_URL"))
        and not k.upper().startswith(("CLAUDECODE", "CODEX_THREAD", "ANTHROPIC_", "GOOGLE_GENAI_"))
    }
    env["PATH"] = _effective_path()
    return env


def _find_tool(command, search_path):
    if os.name == "nt":
        for ext in (".exe", ".cmd", ".bat"):
            hit = shutil.which(command + ext, path=search_path)
            if hit:
                return hit
        return shutil.which(command, path=search_path)
    return shutil.which(command, path=search_path)


def discover():
    """Find official supported CLI executables (codex, claude, agy)."""
    search_path = _effective_path()
    return {agent: _find_tool(cmd, search_path) for agent, cmd in TOOLS.items()}


def detect_legacy_gemini():
    """Detect deprecated legacy @google/gemini-cli so UI can guide transition to agy."""
    return _find_tool("gemini", _effective_path())


def _run_cmd(path, args, timeout=12):
    cmd = [path, *args]
    if os.name == "nt" and path.lower().endswith((".cmd", ".bat")):
        cmd = ["cmd.exe", "/d", "/c", path, *args]
    return subprocess.run(
        cmd,
        env=_clean_env(),
        capture_output=True,
        timeout=timeout,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    )


def _parse_codex_auth(returncode, combined_text):
    low = combined_text.lower()
    if returncode == 0 and "logged in" in low and "not logged in" not in low:
        detail = combined_text.strip().splitlines()[0][:80] if combined_text.strip() else "로그인됨"
        return {"state": "logged_in", "label": "로그인됨", "detail": detail, "auto": True}
    if "not logged in" in low or returncode != 0:
        return {"state": "logged_out", "label": "로그인 필요", "detail": "공식 로그인을 진행해 주세요.", "auto": True}
    return {"state": "unknown", "label": "확인 필요", "detail": "로그인 상태를 판별할 수 없습니다.", "auto": True}


def _parse_claude_auth(returncode, stdout_text):
    try:
        data = json.loads(stdout_text.strip())
        if isinstance(data, dict) and isinstance(data.get("loggedIn"), bool):
            if data["loggedIn"]:
                method = data.get("authMethod") or "계정"
                return {"state": "logged_in", "label": "로그인됨", "detail": f"Claude ({method})", "auto": True}
            return {"state": "logged_out", "label": "로그인 필요", "detail": "Claude 계정에 로그인되지 않았습니다.", "auto": True}
    except (ValueError, TypeError):
        pass
    if returncode == 0:
        return {"state": "logged_in", "label": "로그인됨", "detail": "", "auto": True}
    return {"state": "logged_out", "label": "로그인 필요", "detail": "Claude 로그인 상태를 확인해 주세요.", "auto": True}


def check_auth(agent, path=None):
    """Check official CLI login status (read-only, zero inference/cost)."""
    if path is None:
        path = discover().get(agent)
    if not path:
        if agent == "Gemini" and detect_legacy_gemini():
            return {
                "state": "deprecated",
                "label": "agy 전환 필요",
                "detail": "기존 gemini CLI는 개인 Google AI Pro 지원이 종료되었습니다. Antigravity CLI(agy)를 설치해 주세요.",
                "auto": True,
            }
        return {"state": "missing", "label": "CLI 미설치", "detail": "", "auto": True}
    try:
        if agent == "Codex":
            res = _run_cmd(path, ["login", "status"], timeout=12)
            out = (res.stdout + b"\n" + res.stderr).decode("utf8", "replace")
            return _parse_codex_auth(res.returncode, out)
        if agent == "Claude":
            res = _run_cmd(path, ["auth", "status"], timeout=12)
            out = res.stdout.decode("utf8", "replace")
            return _parse_claude_auth(res.returncode, out)
        # Official Antigravity CLI (agy) — no non-interactive auth status command guaranteed
        return {
            "state": "manual",
            "label": "직접 확인 필요",
            "detail": "Antigravity CLI(agy) 로그인 후 확인 표시를 사용해 주세요.",
            "auto": False,
        }
    except (OSError, subprocess.TimeoutExpired):
        return {"state": "unknown", "label": "확인 실패", "detail": "상태 확인 중 시간이 초과되었거나 실행할 수 없습니다.", "auto": True}


def refresh_auth(agents=None):
    """Refresh official auth status for all (or specified) agents in parallel."""
    found = discover()
    targets = list(agents) if agents else list(TOOLS.keys())
    results = {}
    try:
        with ThreadPoolExecutor(max_workers=len(targets) or 1) as pool:
            futs = {a: pool.submit(check_auth, a, found.get(a)) for a in targets}
            for a, fut in futs.items():
                try:
                    results[a] = fut.result()
                except Exception:
                    results[a] = {"state": "unknown", "label": "확인 실패", "detail": "", "auto": True}
    except RuntimeError:
        return results
    with _AUTH_LOCK:
        _AUTH_CACHE.update(results)
    return results


def refresh_auth_async():
    Thread(target=refresh_auth, daemon=True).start()


def _strict_pct(val):
    """Parse an explicit percentage strictly within [0, 100] without rounding >0 down to 0."""
    if val is None or isinstance(val, bool):
        return None
    try:
        n = float(val)
    except (ValueError, TypeError):
        return None
    if not math.isfinite(n) or n < 0.0 or n > 100.0:
        return None
    return int(n) if n.is_integer() else n


def _complement_pct(pct):
    """Compute 100 - pct strictly within [0, 100] without truncating small non-zero remainders to 0."""
    rem = max(0.0, min(100.0, 100.0 - float(pct)))
    if rem == 0.0:
        return 0
    rounded = round(rem, 6)
    if rounded == 0.0:
        return rem
    return int(rounded) if rounded.is_integer() else rounded


def _pick_observed_at(candidates):
    """Pick the first valid observation timestamp in priority order, returning (iso_str, epoch_sec)."""
    from datetime import datetime
    for cand in candidates:
        if cand is None or cand == "" or isinstance(cand, bool):
            continue
        ep = _normalize_epoch(cand)
        if ep is not None:
            if isinstance(cand, str) and not cand.strip().isdigit():
                return cand.strip(), ep
            return datetime.fromtimestamp(ep).astimezone().isoformat(timespec="seconds"), ep
    return "", None


def _strict_nonneg_int(val):
    if val is None or isinstance(val, bool):
        return None
    if isinstance(val, int):
        return val if val >= 0 else None
    if isinstance(val, float):
        return int(val) if math.isfinite(val) and val >= 0 and val.is_integer() else None
    if isinstance(val, str) and val.strip().isdigit():
        return int(val.strip())
    return None


def _normalize_epoch(val):
    if val is None or val == "" or isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        n = float(val)
        if not math.isfinite(n) or n <= 0:
            return None
        return int(n / 1000) if n > 1e12 else int(n)
    if isinstance(val, str):
        s = val.strip()
        if s.isdigit():
            n = int(s)
            return int(n / 1000) if n > 1e12 else n
        try:
            from datetime import datetime
            return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp())
        except ValueError:
            return None
    return None


def normalize_quota_freshness(quota_info, now_ts=None):
    """Re-evaluate >24h staleness and per-window reset expiry on any live or cached quota payload."""
    if not isinstance(quota_info, dict) or not quota_info.get("available"):
        return quota_info
    cur_ts = time.time() if now_ts is None else float(now_ts)
    obs_str, obs_epoch = _pick_observed_at((
        quota_info.get("observed_at"),
        quota_info.get("updated_at"),
        quota_info.get("checked_at"),
    ))
    if obs_epoch is not None and (cur_ts - obs_epoch) > 86400:
        out = dict(quota_info)
        out.update({
            "available": False,
            "expired": False,
            "stale": True,
            "windows": [],
            "reason": "마지막 잔여 한도 관측 후 24시간 이상 경과했습니다. 재조회가 필요합니다.",
        })
        if obs_str:
            out["observed_at"] = obs_str
        return out
    raw_windows = quota_info.get("windows") or []
    updated_windows = []
    for w in raw_windows:
        if not isinstance(w, dict):
            continue
        nw = dict(w)
        resets_at = nw.get("resets_at")
        nw["expired"] = bool(nw.get("expired") or (resets_at and resets_at <= cur_ts))
        updated_windows.append(nw)
    if updated_windows and all(w["expired"] for w in updated_windows):
        out = dict(quota_info)
        out.update({
            "available": False,
            "expired": True,
            "stale": False,
            "windows": updated_windows,
            "reason": "한도 초기화 시각이 지났습니다. 재조회가 필요합니다.",
        })
        return out
    out = dict(quota_info)
    out["windows"] = updated_windows
    return out


def quota_exhausted_reason(quota_info, now_ts=None):
    """Return blocking reason if an active (non-expired, non-stale) official quota window is exactly 0."""
    cur_ts = time.time() if now_ts is None else float(now_ts)
    norm = normalize_quota_freshness(quota_info, now_ts=cur_ts)
    if not isinstance(norm, dict) or not norm.get("available"):
        return None
    if norm.get("expired") or norm.get("stale"):
        return None
    for w in norm.get("windows") or []:
        if not isinstance(w, dict) or w.get("expired"):
            continue
        resets_at = w.get("resets_at")
        if resets_at and resets_at <= cur_ts:
            continue  # Window already reset; needs re-check rather than permanent block
        label = w.get("label") or "구독 한도"
        if w.get("kind", "percent") == "count":
            if w.get("remaining_count") == 0:
                return f"공식 {label} 잔여 횟수가 0회 남음 상태입니다. 초기화 후 다시 조회해 주세요."
        else:
            lp = w.get("left_pct")
            if isinstance(lp, (int, float)) and not isinstance(lp, bool) and math.isfinite(lp) and lp <= 0:
                return f"공식 {label} 잔여량이 0% 남음 상태입니다. 초기화 후 다시 조회해 주세요."
    return None


def _iso_from_ts(ts):
    from datetime import datetime
    return datetime.fromtimestamp(ts).astimezone().isoformat(timespec="seconds")


def _parse_codex_rate_limits(rpc_obj, now_ts=None):
    """Parse official `codex app-server` `account/rateLimits/read` JSON-RPC result."""
    cur_ts = time.time() if now_ts is None else float(now_ts)
    checked_at = e.now() if now_ts is None else _iso_from_ts(cur_ts)
    if not isinstance(rpc_obj, dict):
        return {"available": False, "source": "codex_app_server", "reason": "응답 형식을 해석할 수 없습니다.", "checked_at": checked_at}
    result = rpc_obj.get("result", rpc_obj)
    if not isinstance(result, dict):
        return {"available": False, "source": "codex_app_server", "reason": "한도 정보가 없습니다.", "checked_at": checked_at}
    rl = result.get("rateLimits") or result.get("rate_limits") or result
    if not isinstance(rl, dict):
        return {"available": False, "source": "codex_app_server", "reason": "한도 필드가 없습니다.", "checked_at": checked_at}

    windows = []
    for key, alt_key, wid, default_label in (
        ("primary", "primary_window", "five_hour", "5시간 한도"),
        ("secondary", "secondary_window", "weekly", "주간 한도"),
    ):
        w = rl.get(key) or rl.get(alt_key)
        if not isinstance(w, dict):
            continue
        used_raw = w.get("usedPercent", w.get("used_percent"))
        rem_raw = w.get("remainingPercent", w.get("remaining_percent"))
        if rem_raw is not None:
            left_pct = _strict_pct(rem_raw)
        elif used_raw is not None:
            used_pct = _strict_pct(used_raw)
            left_pct = _complement_pct(used_pct) if used_pct is not None else None
        else:
            left_pct = None
        if left_pct is None:
            continue
        resets_at = _normalize_epoch(w.get("resetsAt", w.get("resets_at", w.get("resetAt", w.get("reset_at")))))
        mins = w.get("windowDurationMins") or (int(w["limit_window_seconds"] // 60) if isinstance(w.get("limit_window_seconds"), (int, float)) else None)
        label = default_label
        if mins == 300:
            label = "5시간 한도"
        elif mins in (10080, 10080.0):
            label = "주간 한도"
        windows.append({
            "id": wid,
            "label": label,
            "kind": "percent",
            "left_pct": left_pct,
            "used_pct": _complement_pct(left_pct),
            "resets_at": resets_at,
            "expired": bool(resets_at and resets_at <= cur_ts),
        })

    credits_obj = rl.get("credits") or result.get("credits")
    credits_text = ""
    if isinstance(credits_obj, dict):
        bal = credits_obj.get("balance")
        if bal is not None and not isinstance(bal, bool):
            credits_text = f"{bal} credits"
        elif credits_obj.get("unlimited") is True:
            credits_text = "Unlimited"
        elif credits_obj.get("hasCredits") is False:
            credits_text = "0 credits"

    plan = rl.get("planType") or result.get("planType") or result.get("plan") or ""
    if not windows:
        return {"available": False, "source": "codex_app_server", "reason": "유효한 Codex 한도 창이 없습니다.", "checked_at": checked_at}
    if all(w["expired"] for w in windows):
        return {
            "available": False,
            "expired": True,
            "source": "codex_app_server",
            "reason": "한도 초기화 시각이 지났습니다. 잔여 한도 조회를 다시 실행해 주세요.",
            "observed_at": checked_at,
            "checked_at": checked_at,
        }
    return {
        "available": True,
        "expired": False,
        "stale": False,
        "source": "codex_app_server",
        "source_label": f"Codex 공식 CLI ({plan})" if plan else "Codex 공식 CLI (app-server)",
        "plan": str(plan),
        "windows": windows,
        "credits": credits_text,
        "observed_at": checked_at,
        "checked_at": checked_at,
        "updated_at": checked_at,
    }


def _extract_agy_window(w, wid, label, cur_ts):
    """Parse one agy usage window strictly distinguishing percent vs request count; reject ambiguous units."""
    if not isinstance(w, dict):
        return None
    unit = str(w.get("unit") or "").strip().lower()
    resets_at = _normalize_epoch(w.get("resets_at", w.get("resetsAt", w.get("reset_time", w.get("resetTime")))))
    expired = bool(resets_at and resets_at <= cur_ts)

    # 1) Explicit percentage fields, explicit remaining_fraction [0, 1], or explicit percent unit
    rem_frac_raw = w.get("remaining_fraction", w.get("remainingFraction"))
    if rem_frac_raw is not None and not isinstance(rem_frac_raw, bool):
        try:
            f = float(rem_frac_raw)
        except (ValueError, TypeError):
            return None
        if not math.isfinite(f) or f < 0.0 or f > 1.0:
            return None
        left_pct = _strict_pct(round(f * 100.0, 6))
        if left_pct is None:
            return None
        return {"id": wid, "label": label, "kind": "percent", "left_pct": left_pct, "used_pct": _complement_pct(left_pct), "resets_at": resets_at, "expired": expired}

    rem_pct_raw = w.get("remaining_percent", w.get("remainingPercent"))
    used_pct_raw = w.get("used_percent", w.get("usedPercent"))
    if rem_pct_raw is None and unit in ("percent", "%"):
        rem_pct_raw = w.get("remaining")
    if rem_pct_raw is not None:
        left_pct = _strict_pct(rem_pct_raw)
        if left_pct is None:
            return None
        return {"id": wid, "label": label, "kind": "percent", "left_pct": left_pct, "used_pct": _complement_pct(left_pct), "resets_at": resets_at, "expired": expired}
    if used_pct_raw is not None:
        used_pct = _strict_pct(used_pct_raw)
        if used_pct is None:
            return None
        return {"id": wid, "label": label, "kind": "percent", "left_pct": _complement_pct(used_pct), "used_pct": used_pct, "resets_at": resets_at, "expired": expired}

    # 2) Explicit remaining request count fields or explicit count unit (NEVER display count as %)
    rem_cnt_raw = w.get("remaining_requests", w.get("remainingRequests", w.get("remaining_count", w.get("remainingCount"))))
    if rem_cnt_raw is None and unit in ("requests", "request", "count", "messages"):
        rem_cnt_raw = w.get("remaining")
    if rem_cnt_raw is not None:
        cnt = _strict_nonneg_int(rem_cnt_raw)
        if cnt is None:
            return None
        lim = _strict_nonneg_int(w.get("limit_requests", w.get("limitRequests", w.get("limit_count", w.get("limit")))))
        return {"id": wid, "label": label, "kind": "count", "remaining_count": cnt, "limit_count": lim, "left_pct": None, "resets_at": resets_at, "expired": expired}

    # Ambiguous bare "remaining" with no unit -> do NOT guess % or count!
    return None


def _parse_agy_usage_json(raw_text, now_ts=None):
    """Parse official `agy usage --json` (v1.5.22+) strictly for the Gemini model group (never borrow Claude/GPT)."""
    cur_ts = time.time() if now_ts is None else float(now_ts)
    checked_at = e.now() if now_ts is None else _iso_from_ts(cur_ts)
    try:
        data = _extract_json_object(raw_text) if isinstance(raw_text, str) else raw_text
    except (ValueError, TypeError):
        return {"available": False, "source": "agy_usage", "reason": "agy usage JSON을 해석할 수 없습니다.", "checked_at": checked_at}
    if not isinstance(data, dict):
        return {"available": False, "source": "agy_usage", "reason": "agy usage 형식이 올바르지 않습니다.", "checked_at": checked_at}
    groups = data.get("groups")
    if groups is None and isinstance(data.get("command"), dict):
        groups = (data["command"].get("data") or {}).get("groups")
    if not isinstance(groups, list) or not groups:
        return {"available": False, "source": "agy_usage", "reason": "표시 가능한 Antigravity 한도 그룹이 없습니다.", "checked_at": checked_at}

    # Strict Gemini group identification — NEVER fall back to another model family's group!
    picked = None
    for g in groups:
        if not isinstance(g, dict):
            continue
        ident = " ".join(str(g.get(k, "")) for k in ("name", "label", "family", "id")).lower()
        if "gemini" in ident:
            picked = g
            break
    if picked is None:
        return {
            "available": False,
            "source": "agy_usage",
            "reason": "agy usage 응답에서 Gemini 모델 그룹을 식별할 수 없어 미조회 처리했습니다.",
            "checked_at": checked_at,
        }

    windows = []
    raw_windows = picked.get("buckets") or picked.get("windows") or picked.get("limits")
    if isinstance(raw_windows, list):
        for idx, w in enumerate(raw_windows):
            if not isinstance(w, dict):
                continue
            lbl_raw = " ".join(str(w.get(k) or "") for k in ("window", "label", "name", "type", "id")).lower()
            is_5h = ("5h" in lbl_raw or "5-hour" in lbl_raw or "five hour" in lbl_raw or "five_hour" in lbl_raw or "session" in lbl_raw)
            is_wk = ("week" in lbl_raw or "7d" in lbl_raw or "7-day" in lbl_raw or "seven" in lbl_raw)
            wid = "five_hour" if is_5h else ("weekly" if is_wk else f"agy_{idx}")
            label = "5시간 한도" if is_5h else ("주간 한도" if is_wk else (w.get("label") or w.get("name") or f"한도 {idx + 1}"))
            parsed_w = _extract_agy_window(w, wid, str(label), cur_ts)
            if parsed_w:
                windows.append(parsed_w)
        # Keep 5-hour window first for consistent sidebar & card ordering
        windows.sort(key=lambda x: 0 if x["id"] == "five_hour" else (1 if x["id"] == "weekly" else 2))
    else:
        for key, alt, wid, label in (
            ("five_hour", "fiveHour", "five_hour", "5시간 한도"),
            ("weekly", "seven_day", "weekly", "주간 한도"),
        ):
            w = picked.get(key) or picked.get(alt)
            parsed_w = _extract_agy_window(w, wid, label, cur_ts)
            if parsed_w:
                windows.append(parsed_w)

    if not windows:
        return {
            "available": False,
            "source": "agy_usage",
            "reason": "Antigravity Gemini 잔여 한도 수치나 단위를 명확히 확인할 수 없습니다.",
            "checked_at": checked_at,
        }
    if all(w["expired"] for w in windows):
        return {
            "available": False,
            "expired": True,
            "source": "agy_usage",
            "reason": "Antigravity 한도 초기화 시각이 지났습니다. 다시 조회해 주세요.",
            "observed_at": checked_at,
            "checked_at": checked_at,
        }
    return {
        "available": True,
        "expired": False,
        "stale": False,
        "source": "agy_usage",
        "source_label": "Antigravity 공식 CLI (agy usage · Gemini)",
        "plan": "Google AI Pro · Antigravity",
        "windows": windows,
        "credits": "",
        "observed_at": checked_at,
        "checked_at": checked_at,
        "updated_at": checked_at,
    }


def _parse_claude_statusline(raw_obj, observed_at=None, now_ts=None):
    """Parse official passive Claude Code `statusLine` JSON snapshot (`rate_limits.five_hour` / `seven_day`)."""
    cur_ts = time.time() if now_ts is None else float(now_ts)
    checked_at = e.now() if now_ts is None else _iso_from_ts(cur_ts)
    if isinstance(raw_obj, str):
        try:
            raw_obj = json.loads(raw_obj)
        except ValueError:
            return {"available": False, "source": "claude_statusline", "reason": "Claude statusLine JSON 형식 오류", "checked_at": checked_at}
    if not isinstance(raw_obj, dict):
        return {"available": False, "source": "claude_statusline", "reason": "Claude statusLine 데이터 없음", "checked_at": checked_at}
    rl = raw_obj.get("rate_limits")
    if not isinstance(rl, dict):
        return {"available": False, "source": "claude_statusline", "reason": "rate_limits 필드가 아직 기록되지 않았습니다.", "checked_at": checked_at}

    obs_str, obs_epoch = _pick_observed_at((
        raw_obj.get("observed_at"),
        raw_obj.get("updated_at"),
        raw_obj.get("timestamp"),
        observed_at,
    ))

    windows = []
    for key, wid, label in (("five_hour", "five_hour", "5시간 한도"), ("seven_day", "weekly", "주간 한도")):
        w = rl.get(key)
        if not isinstance(w, dict):
            continue
        used_raw = w.get("used_percentage", w.get("usedPercent"))
        rem_raw = w.get("remaining_percentage", w.get("remainingPercent"))
        if rem_raw is not None:
            left_pct = _strict_pct(rem_raw)
        elif used_raw is not None:
            used_pct = _strict_pct(used_raw)
            left_pct = _complement_pct(used_pct) if used_pct is not None else None
        else:
            left_pct = None
        if left_pct is None:
            continue
        resets_at = _normalize_epoch(w.get("resets_at", w.get("resetsAt")))
        windows.append({
            "id": wid,
            "label": label,
            "kind": "percent",
            "left_pct": left_pct,
            "used_pct": _complement_pct(left_pct),
            "resets_at": resets_at,
            "expired": bool(resets_at and resets_at <= cur_ts),
        })
    if not windows:
        return {"available": False, "source": "claude_statusline", "reason": "표시 가능한 Claude 한도 창이 없습니다.", "checked_at": checked_at}
    # Deactivate any snapshot older than 24 hours regardless of resets_at so stale data never blocks execution
    if obs_epoch is not None and (cur_ts - obs_epoch) > 86400:
        return {
            "available": False,
            "expired": False,
            "stale": True,
            "source": "claude_statusline",
            "reason": "Claude statusLine 스냅샷이 24시간 이상 오래되어 비활성화했습니다. 새 세션 응답 후 재조회해 주세요.",
            "observed_at": obs_str,
            "checked_at": checked_at,
        }
    if all(w["expired"] for w in windows):
        return {
            "available": False,
            "expired": True,
            "stale": False,
            "source": "claude_statusline",
            "reason": "Claude statusLine 스냅샷의 초기화 시각이 이미 지났습니다. 새 세션 응답 후 재조회해 주세요.",
            "observed_at": obs_str,
            "checked_at": checked_at,
        }
    return {
        "available": True,
        "expired": False,
        "stale": False,
        "source": "claude_statusline",
        "source_label": "Claude Code 공식 statusLine 스냅샷",
        "plan": "Claude Pro / Code",
        "windows": windows,
        "credits": "",
        "observed_at": obs_str,
        "checked_at": checked_at,
        "updated_at": obs_str or checked_at,
    }


def _claude_statusline_paths():
    paths = []
    ao_home = os.environ.get("AGENT_OFFICE_HOME")
    if ao_home:
        paths.append(Path(ao_home) / "claude_statusline.json")
    paths.append(Path.home() / ".agent-office" / "claude_statusline.json")
    return paths


def _start_cli(cmd, *, cwd, env, stdin):
    """취소와 시간 초과 처리 시 앱과 분리된 CLI 프로세스 그룹만 종료합니다."""
    return subprocess.Popen(
        cmd, cwd=cwd, env=env, stdin=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        start_new_session=os.name == "posix",
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0),
    )


def _close_pipes(proc):
    for pipe in (proc.stdin, proc.stdout, proc.stderr):
        if pipe and not pipe.closed:
            try:
                pipe.close()
            except OSError:
                pass


def _query_codex_quota(path):
    """Query official `codex -s read-only -a never app-server` JSON-RPC `account/rateLimits/read` (zero model calls)."""
    from threading import Timer
    cmd = [path, "-s", "read-only", "-a", "never", "app-server"]
    if os.name == "nt" and path.lower().endswith((".cmd", ".bat")):
        cmd = ["cmd.exe", "/d", "/c", path, "-s", "read-only", "-a", "never", "app-server"]
    reqs = (
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"clientInfo": {"name": "agent-office", "version": "2.0"}}},
        {"jsonrpc": "2.0", "method": "initialized"},
        {"jsonrpc": "2.0", "id": 2, "method": "account/rateLimits/read"},
    )
    try:
        with tempfile.TemporaryDirectory(prefix="ao-q-") as tmp:
            proc = None
            timed_out = False
            watchdog = None
            try:
                proc = _start_cli(cmd, cwd=tmp, env=_clean_env(), stdin=subprocess.PIPE)

                def _on_timeout():
                    nonlocal timed_out
                    timed_out = True
                    _kill_process_tree(proc)

                watchdog = Timer(12.0, _on_timeout)
                watchdog.daemon = True
                watchdog.start()

                # Keep stdin open while reading response so app-server does not exit on EOF before replying to id=2
                for req in reqs:
                    proc.stdin.write((json.dumps(req) + "\n").encode("utf-8"))
                    proc.stdin.flush()

                while True:
                    line_b = proc.stdout.readline()
                    if not line_b:
                        break
                    line = line_b.decode("utf-8", "replace").strip()
                    if not line.startswith("{"):
                        continue
                    try:
                        msg = json.loads(line)
                    except ValueError:
                        continue
                    if msg.get("id") == 2 and ("result" in msg or "rateLimits" in msg):
                        return _parse_codex_rate_limits(msg)
                if timed_out:
                    return {"available": False, "source": "codex_app_server", "reason": "Codex 한도 조회 시간이 초과되었습니다."}
                return {"available": False, "source": "codex_app_server", "reason": "Codex app-server에서 한도 응답을 받지 못했습니다."}
            finally:
                if watchdog:
                    watchdog.cancel()
                if proc:
                    _close_pipes(proc)
                    _kill_process_tree(proc)
    except (OSError, ValueError):
        return {"available": False, "source": "codex_app_server", "reason": "Codex 한도 조회 중 오류가 발생했습니다."}


def _query_agy_quota(path):
    """Query official `agy usage --json` (v1.5.22+, closed stdin, auto-update disabled, zero model prompts)."""
    env = _clean_env()
    env["AGY_CLI_DISABLE_AUTO_UPDATE"] = "true"
    cmd = [path, "usage", "--json"]
    if os.name == "nt" and path.lower().endswith((".cmd", ".bat")):
        cmd = ["cmd.exe", "/d", "/c", path, "usage", "--json"]
    proc = None
    try:
        with tempfile.TemporaryDirectory(prefix="ao-q-") as tmp:
            proc = _start_cli(cmd, cwd=tmp, env=env, stdin=subprocess.DEVNULL)
            stdout_b, _ = proc.communicate(timeout=12)
            if proc.returncode != 0:
                return {"available": False, "source": "agy_usage", "reason": "agy usage --json 조회 실패 (v1.5.22 이상 및 로그인 필요)"}
            return _parse_agy_usage_json(stdout_b.decode("utf-8", "replace"))
    except (OSError, subprocess.TimeoutExpired):
        _kill_process_tree(proc)
        return {"available": False, "source": "agy_usage", "reason": "Antigravity 한도 조회 시간이 초과되었습니다."}


def _parse_claude_usage_report(raw_stream, now_ts=None):
    """Parse official `claude -p /usage --output-format stream-json --verbose` NDJSON usage_report (0 model turns)."""
    cur_ts = time.time() if now_ts is None else float(now_ts)
    checked_at = e.now() if now_ts is None else _iso_from_ts(cur_ts)
    if not isinstance(raw_stream, str) or not raw_stream.strip():
        return {"available": False, "source": "claude_usage_cmd", "reason": "Claude /usage 응답이 비어 있습니다.", "checked_at": checked_at}

    report = None
    obs_raw = ""
    text_blobs = []
    for line in raw_stream.splitlines():
        s = line.strip()
        if not s.startswith("{"):
            continue
        try:
            obj = json.loads(s)
        except ValueError:
            continue
        if isinstance(obj.get("usage_report"), dict):
            report = obj["usage_report"]
            obs_raw = obj.get("timestamp") or obj.get("written_at") or ""
        if isinstance(obj.get("result"), str):
            text_blobs.append(obj["result"])
        msg_obj = obj.get("message")
        if isinstance(msg_obj, dict) and isinstance(msg_obj.get("content"), list):
            for blk in msg_obj["content"]:
                if isinstance(blk, dict) and isinstance(blk.get("text"), str):
                    text_blobs.append(blk["text"])

    combined_txt = "\n".join(text_blobs).lower()
    if "rate limited" in combined_txt and report is None:
        return {
            "available": False,
            "endpoint_limited": True,
            "source": "claude_usage_cmd",
            "reason": "Claude 사용량 조회 엔드포인트가 일시 제한되었습니다. 잠시 후 다시 조회해 주세요.",
            "checked_at": checked_at,
        }
    if not isinstance(report, dict):
        return {
            "available": False,
            "source": "claude_usage_cmd",
            "reason": "Claude /usage 응답에 usage_report가 포함되지 않았습니다.",
            "checked_at": checked_at,
        }
    rl = report.get("rate_limits")
    limits = rl.get("limits") if isinstance(rl, dict) else None
    if not isinstance(limits, list) or not limits:
        return {
            "available": False,
            "source": "claude_usage_cmd",
            "reason": "Claude /usage에서 구독 한도 목록을 확인할 수 없습니다.",
            "checked_at": checked_at,
        }

    obs_str, obs_epoch = _pick_observed_at((obs_raw, checked_at))
    windows = []
    for idx, lim in enumerate(limits):
        if not isinstance(lim, dict):
            continue
        used_pct = _strict_pct(lim.get("percent"))
        if used_pct is None:
            continue
        kind = str(lim.get("kind") or "").strip().lower()
        scope = str(lim.get("scope") or "").strip()
        if kind == "session":
            wid, label, order = "five_hour", "5시간 한도", 0
        elif kind == "weekly_all":
            wid, label, order = "weekly", "주간 한도", 1
        elif kind == "weekly_scoped":
            wid = f"weekly_{scope.lower() or idx}"
            label = f"주간 한도 ({scope})" if scope else "주간 한도 (모델별)"
            order = 2
        else:
            wid, label, order = f"claude_{kind or idx}", (kind or f"한도 {idx + 1}"), 3
        resets_at = _normalize_epoch(lim.get("resets_at", lim.get("resetsAt")))
        left_pct = _complement_pct(used_pct)
        windows.append((order, {
            "id": wid,
            "label": label,
            "kind": "percent",
            "left_pct": left_pct,
            "used_pct": used_pct,
            "resets_at": resets_at,
            "expired": bool(resets_at and resets_at <= cur_ts),
        }))

    if not windows:
        return {
            "available": False,
            "source": "claude_usage_cmd",
            "reason": "표시 가능한 Claude /usage 한도 항목이 없습니다.",
            "checked_at": checked_at,
        }
    windows.sort(key=lambda x: x[0])
    win_list = [w for _, w in windows]
    if obs_epoch is not None and (cur_ts - obs_epoch) > 86400:
        return {
            "available": False,
            "expired": False,
            "stale": True,
            "source": "claude_usage_cmd",
            "reason": "Claude /usage 관측 시각이 24시간 이상 지났습니다. 재조회해 주세요.",
            "observed_at": obs_str,
            "checked_at": checked_at,
        }
    if all(w["expired"] for w in win_list):
        return {
            "available": False,
            "expired": True,
            "stale": False,
            "source": "claude_usage_cmd",
            "reason": "Claude 한도 초기화 시각이 지났습니다. 재조회해 주세요.",
            "observed_at": obs_str,
            "checked_at": checked_at,
        }
    return {
        "available": True,
        "expired": False,
        "stale": False,
        "source": "claude_usage_cmd",
        "source_label": "Claude 공식 CLI (/usage)",
        "plan": "Claude Pro",
        "windows": win_list,
        "credits": "",
        "observed_at": obs_str,
        "checked_at": checked_at,
        "updated_at": obs_str or checked_at,
    }


def _query_claude_usage(path):
    """Query official `claude -p /usage --output-format stream-json --verbose` (0 model turns, 0 token cost)."""
    cmd = [path, "-p", "/usage", "--output-format", "stream-json", "--verbose", "--no-session-persistence", "--tools", ""]
    if os.name == "nt" and path.lower().endswith((".cmd", ".bat")):
        cmd = ["cmd.exe", "/d", "/c", *cmd]
    proc = None
    try:
        with tempfile.TemporaryDirectory(prefix="ao-q-") as tmp:
            try:
                proc = _start_cli(cmd, cwd=tmp, env=_clean_env(), stdin=subprocess.DEVNULL)
                stdout_b, _ = proc.communicate(timeout=18)
                return _parse_claude_usage_report(stdout_b.decode("utf-8", "replace"))
            finally:
                _kill_process_tree(proc)
    except (OSError, subprocess.TimeoutExpired):
        _kill_process_tree(proc)
        return {"available": False, "source": "claude_usage_cmd", "reason": "Claude /usage 조회 시간이 초과되었습니다."}


def _read_claude_statusline_snapshot():
    for snap_path in _claude_statusline_paths():
        if snap_path.is_file():
            try:
                raw = snap_path.read_text(encoding="utf-8")
                from datetime import datetime
                mtime_iso = datetime.fromtimestamp(snap_path.stat().st_mtime).astimezone().isoformat(timespec="seconds")
                parsed = _parse_claude_statusline(raw, observed_at=mtime_iso)
                if parsed.get("available") or parsed.get("expired") or parsed.get("stale"):
                    return parsed
            except OSError:
                pass
    return None


def _pick_fresher_quota(q1, q2):
    """Pick whichever available quota snapshot has the newer observation timestamp."""
    if not isinstance(q1, dict) or not q1.get("available"):
        return q2
    if not isinstance(q2, dict) or not q2.get("available"):
        return q1
    _, ep1 = _pick_observed_at((q1.get("observed_at"), q1.get("updated_at"), q1.get("checked_at")))
    _, ep2 = _pick_observed_at((q2.get("observed_at"), q2.get("updated_at"), q2.get("checked_at")))
    return q1 if (ep1 or 0) >= (ep2 or 0) else q2


def check_quota(agent, path=None, allow_live_claude=True):
    """Read-only official subscription quota check (never fabricates percentages, never scrapes cookies)."""
    global _CLAUDE_USAGE_LAST_TS, _CLAUDE_USAGE_BACKOFF_UNTIL
    if agent == "Claude":
        snap_q = _read_claude_statusline_snapshot()
        live_q = None
        if path is None:
            path = discover().get("Claude")
        now_t = time.time()
        with _AUTH_LOCK:
            in_backoff = now_t < _CLAUDE_USAGE_BACKOFF_UNTIL
            prev_cached = normalize_quota_freshness(_QUOTA_CACHE.get("Claude"))
        if allow_live_claude and path and not in_backoff:
            live_q = _query_claude_usage(path)
            with _AUTH_LOCK:
                _CLAUDE_USAGE_LAST_TS = time.time()
                if live_q.get("endpoint_limited"):
                    _CLAUDE_USAGE_BACKOFF_UNTIL = time.time() + 600
        # Pick freshest available result among live /usage, statusLine snapshot, and still-fresh previous cache
        best = _pick_fresher_quota(live_q, snap_q)
        if not (isinstance(best, dict) and best.get("available")):
            if isinstance(prev_cached, dict) and prev_cached.get("available"):
                return prev_cached
            if isinstance(live_q, dict) and (live_q.get("expired") or live_q.get("stale") or live_q.get("endpoint_limited")):
                return live_q
            if isinstance(snap_q, dict):
                return snap_q
            return {
                "available": False,
                "source": "claude_usage_cmd",
                "reason": "Claude 공식 /usage 또는 statusLine 조회 결과가 없습니다.",
                "checked_at": e.now(),
            }
        return best
    if path is None:
        path = discover().get(agent)
    if not path:
        return {"available": False, "source": "missing", "reason": f"{agent} 공식 CLI 미설치"}
    if agent == "Codex":
        return _query_codex_quota(path)
    if agent == "Gemini":
        return _query_agy_quota(path)
    return {"available": False, "source": "none", "reason": "지원하지 않는 항목입니다."}


def refresh_quota(agents=None, background=False):
    """On-demand read-only official quota refresh (respects Claude /usage endpoint rate-limit cooldown in background)."""
    found = discover()
    targets = list(agents) if agents else list(TOOLS.keys())
    results = {}
    for a in targets:
        try:
            if a == "Claude":
                with _AUTH_LOCK:
                    last_ts = _CLAUDE_USAGE_LAST_TS
                # Avoid frequent background polling of Claude /usage (separate endpoint rate limit); refresh on startup/explicit/post-run or >10m
                allow_live = (not background) or ((time.time() - last_ts) >= 600)
                results[a] = check_quota(a, found.get(a), allow_live_claude=allow_live)
            else:
                results[a] = check_quota(a, found.get(a))
        except Exception:
            results[a] = {"available": False, "source": "error", "reason": "한도 조회 중 오류가 발생했습니다."}
    with _AUTH_LOCK:
        _QUOTA_CACHE.update(results)
    return results


def refresh_quota_async(agents=None, on_done=None):
    def _worker():
        try:
            refresh_quota(agents)
        finally:
            if on_done:
                try:
                    on_done()
                except Exception:
                    pass
    Thread(target=_worker, daemon=True).start()


def _mac_login(cmd, env):
    # Terminal이 새로 읽은 셸 설정에서 API 키를 상속하지 않도록 로그인 환경을 제한합니다.
    script = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="w", encoding="utf-8", prefix="AgentOffice-", suffix=".command", delete=False,
        ) as f:
            script = Path(f.name)
            f.write('#!/bin/sh\n/bin/rm -f "$0"\ncd "$HOME" || exit 1\n')
            f.write('exec /usr/bin/env -i HOME="$HOME" USER="$USER" SHELL="$SHELL" TERM="$TERM" '
                    'TMPDIR="$TMPDIR" LANG="${LANG:-en_US.UTF-8}" '
                    + shlex.join(["PATH=" + env["PATH"], *cmd]) + "\n")
        script.chmod(0o700)
        subprocess.run(["/usr/bin/open", "-a", "Terminal", str(script)], env=env, check=True, timeout=10)
    except (OSError, subprocess.SubprocessError) as exc:
        if script:
            script.unlink(missing_ok=True)
        raise ValueError("터미널을 열 수 없습니다. 터미널에서 직접 CLI에 로그인하세요.") from exc


def launch_login(agent):
    """Open an interactive official CLI login window so the user can sign in with one click."""
    if agent not in TOOLS:
        raise ValueError("지원하지 않는 AI 항목입니다.")
    path = discover().get(agent)
    if not path:
        if agent == "Gemini":
            raise ValueError("Antigravity CLI(agy)가 설치되어 있지 않습니다. 공식 설치 안내를 확인해 주세요.")
        raise ValueError(f"{agent} CLI가 설치되어 있지 않습니다.")
    with _AUTH_LOCK:
        _AUTH_CACHE.pop(agent, None)
    env = _clean_env()
    if os.name != "nt":
        args = ["auth", "login"] if agent == "Claude" else ["login"]
        if sys.platform == "darwin":
            _mac_login([path, *args], env)
        else:
            subprocess.Popen([path, *args], cwd=str(Path.home()), env=env)
        return True

    env["AO_CLI"] = path
    if agent == "Codex":
        ps_cmd = "Write-Host '=== Codex 공식 로그인 (브라우저에서 로그인 후 창을 닫고 앱에서 다시 확인을 누르세요) ==='; & $env:AO_CLI login"
    elif agent == "Claude":
        ps_cmd = "Write-Host '=== Claude 공식 로그인 (브라우저에서 로그인 후 창을 닫고 앱에서 다시 확인을 누르세요) ==='; & $env:AO_CLI auth login"
    else:
        ps_cmd = "Write-Host '=== Antigravity(agy) 공식 로그인 (로그인 완료 후 창을 닫으세요) ==='; & $env:AO_CLI login"

    subprocess.Popen(
        ["powershell.exe", "-NoProfile", "-NoExit", "-Command", ps_cmd],
        cwd=str(Path.home()),
        env=env,
        creationflags=getattr(subprocess, "CREATE_NEW_CONSOLE", 0),
    )
    return True


def details():
    found = discover()
    legacy_gemini = detect_legacy_gemini() if not found.get("Gemini") else None
    with _AUTH_LOCK:
        cached = dict(_AUTH_CACHE)
        quota_cached = dict(_QUOTA_CACHE)
    out = {}
    for agent in TOOLS:
        path = found.get(agent) or ""
        cmd_name = Path(path).stem.lower() if path else TOOLS[agent]
        auth = cached.get(agent)
        if not path:
            if agent == "Gemini" and legacy_gemini:
                auth = {
                    "state": "deprecated",
                    "label": "agy 전환 필요",
                    "detail": "기존 gemini CLI는 개인 Google AI Pro 지원이 종료되었습니다. Antigravity CLI(agy)를 설치해 주세요.",
                    "auto": True,
                }
            else:
                auth = {"state": "missing", "label": "CLI 미설치", "detail": "", "auto": True}
        elif not auth:
            auth = (
                {"state": "manual", "label": "직접 확인 필요", "detail": "Antigravity CLI(agy) 로그인 후 확인 표시를 사용해 주세요.", "auto": False}
                if agent == "Gemini"
                else {"state": "checking", "label": "확인 중...", "detail": "", "auto": True}
            )
        ch_id = e.AGENT_DEFAULT_CHANNEL.get(agent, "")
        ch_meta = e.CHANNELS.get(ch_id, {})
        default_quota_reason = (
            "‘사용량 조회’ 클릭 시 공식 codex app-server로 확인" if agent == "Codex"
            else "공식 Claude Code statusLine 연동 시 표시 (비공식 쿠키 추출 안 함)" if agent == "Claude"
            else ("Antigravity CLI(agy v1.5.22+) 설치 후 공식 agy usage --json 지원" if not path else "‘사용량 조회’ 클릭 시 공식 agy usage --json으로 확인")
        )
        quota_raw = quota_cached.get(agent)
        quota = normalize_quota_freshness(quota_raw) if quota_raw else {"available": False, "source": "unqueried", "reason": default_quota_reason}
        out[agent] = {
            "detected": bool(path),
            "path": path,
            "command": cmd_name,
            "auth": auth,
            "quota": quota,
            "legacy_path": legacy_gemini if agent == "Gemini" and not path else "",
            "channel": ch_id,
            "channel_label": ch_meta.get("label", agent),
            "model_family": ch_meta.get("model_family", ""),
            "quota_pool": ch_meta.get("quota_pool", ""),
            "model_selection": ch_meta.get("model_selection", "cli_default"),
        }
    return out


def _extract_json_object(text):
    cleaned = text.strip()
    fence = re.match(r"^```(?:json)?\s*\n(.*?)\n```$", cleaned, re.DOTALL | re.IGNORECASE)
    if fence:
        cleaned = fence.group(1).strip()
    return json.loads(cleaned)


def parse(agent, result):
    """Legacy v1 parser returning (text, passed)."""
    outer = _extract_json_object(result)
    value = outer if agent == "Codex" else outer["structured_output"]
    if not isinstance(value, dict) or not isinstance(value.get("text"), str) or not value["text"].strip() or type(value.get("passed")) is not bool:
        raise ValueError("invalid result")
    return value["text"], value["passed"]


def parse_orchestration(agent, result):
    """v2 structured orchestration parser separating chat summary, artifact, and review."""
    outer = _extract_json_object(result)
    value = outer if agent == "Codex" else (outer.get("structured_output", outer) if isinstance(outer, dict) else outer)
    if not isinstance(value, dict):
        raise ValueError("invalid orchestration payload")
    # Graceful support if a CLI returns minimal {text, passed}
    if "summary" not in value and isinstance(value.get("text"), str):
        text = value["text"].strip()
        if not text:
            raise ValueError("empty text")
        passed_val = value.get("passed")
        review_obj = {"verdict": "pass" if passed_val else "revise", "issues": []} if type(passed_val) is bool else None
        return {
            "summary": text[:280],
            "artifact": None,
            "review": review_obj,
            "warnings": [],
            "raw_text": text,
        }
    summary = value.get("summary")
    if not isinstance(summary, str) or not summary.strip():
        raise ValueError("missing summary")
    artifact = value.get("artifact")
    if artifact is not None:
        if not isinstance(artifact, dict) or not isinstance(artifact.get("content"), str) or not artifact["content"].strip():
            artifact = None
        else:
            fmt = artifact.get("format") if artifact.get("format") in ("markdown", "text", "code") else "markdown"
            artifact = {
                "title": (artifact.get("title") or "결과물").strip()[:80],
                "format": fmt,
                "content": artifact["content"],
            }
    review = value.get("review")
    if review is not None:
        if not isinstance(review, dict) or review.get("verdict") not in ("pass", "revise"):
            raise ValueError("invalid review verdict")
        issues = []
        for item in review.get("issues") or []:
            if isinstance(item, dict) and isinstance(item.get("reason"), str):
                issues.append({
                    "severity": "major" if item.get("severity") == "major" else "minor",
                    "reason": item["reason"].strip()[:300],
                    "suggestion": str(item.get("suggestion", "")).strip()[:300],
                })
        review = {"verdict": review["verdict"], "issues": issues[:12]}
    warnings = [str(w).strip()[:200] for w in (value.get("warnings") or []) if str(w).strip()][:8]
    return {"summary": summary.strip()[:2000], "artifact": artifact, "review": review, "warnings": warnings}


def _classify_failure(returncode, combined_output):
    err = combined_output.lower()
    if any(x in err for x in ("usage limit", "quota", "rate_limit", "rate limit", "too many requests", "429")):
        return "quota", "사용 한도에 도달했습니다. 한도 초기화 후 같은 단계에서 재개하세요."
    if any(x in err for x in ("unauthorized", "unauthenticated", "not logged in", "please login", "sign in", "401", "403", "auth")):
        return "failed", "CLI 로그인 또는 인증을 확인하세요. AI 관리에서 로그인하기를 실행한 뒤 다시 시도하세요."
    if any(x in err for x in ("econn", "enotfound", "network", "connection refused", "connection reset", "dns", "timed out")):
        return "failed", "네트워크 연결 오류입니다. 인터넷 연결을 확인한 뒤 같은 단계에서 재개하세요."
    return "failed", f"CLI 실행 실패 (종료 코드 {returncode}) · 로그인, 버전과 지원 옵션을 확인하세요."


def _sanitize_diagnostic(raw_text):
    if not raw_text:
        return ""
    redacted = e.redact(raw_text.strip())
    lines = [ln.strip() for ln in redacted.splitlines() if ln.strip()]
    tail = "\n".join(lines[-6:])
    return tail[-360:]


def _kill_process_tree(proc):
    """_start_cli로 시작한 CLI와 해당 하위 프로세스를 함께 종료합니다."""
    if proc is None or proc.returncode is not None:
        return
    if os.name == "posix":
        # 최상위 CLI가 먼저 끝나도 파이프를 상속한 자식이 남을 수 있어 poll() 전에 그룹을 종료합니다.
        try:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=3)
            return
        except (OSError, subprocess.TimeoutExpired):
            pass
    elif os.name == "nt":
        if proc.poll() is not None:
            return
        try:
            res = subprocess.run(
                ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                capture_output=True,
                timeout=5,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if res.returncode == 0 or proc.poll() is not None:
                try:
                    proc.wait(timeout=3)
                except Exception:
                    pass
                return
        except Exception:
            pass
    try:
        proc.kill()
        proc.wait(timeout=3)
    except Exception:
        pass


def cancel(cancel_key):
    """Request cancellation of a running (or about-to-spawn) CLI process tree."""
    if not cancel_key:
        return False
    with _PROC_LOCK:
        _CANCELLED_KEYS.add(cancel_key)
        entry = _RUNNING_PROCS.get(cancel_key)
    if not entry:
        return False
    entry["cancelled"].set()
    _kill_process_tree(entry["proc"])
    return True


def _exec_cli(agent, prompt, schema_obj, cancel_key=None, timeout=240):
    """공식 CLI를 취소 가능한 프로세스 그룹에서 실행합니다."""
    path = discover().get(agent)
    if not path:
        if agent == "Gemini" and detect_legacy_gemini():
            return "failed", "기존 gemini CLI는 개인 Google AI Pro 지원이 종료되었습니다. Antigravity CLI(agy)를 설치해 주세요.", ""
        return "failed", "실행 파일을 찾지 못했습니다. AI 관리에서 CLI 설치 상태를 확인하세요.", ""

    schema = json.dumps(schema_obj, separators=(",", ":"))
    with tempfile.TemporaryDirectory(prefix="ao-") as tmp:
        spec = Path(tmp, "schema.json")
        spec.write_text(schema, encoding="utf8")
        result = Path(tmp, "result.txt")
        options = {
            "Codex": [
                "exec", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
                "--ephemeral", "--sandbox", "read-only", "--output-schema", str(spec),
                "--output-last-message", str(result), "-",
            ],
            "Claude": [
                "-p", "--tools", "", "--no-session-persistence", "--output-format",
                "json", "--json-schema", schema,
            ],
            "Gemini": [
                "-p", "Read the input from stdin and respond using the schema.",
                "--mode", "plan", "--disable-slash-commands", "--output-format", "json", "--json-schema", str(spec),
            ],
        }
        cmd = [path, *options[agent]]
        if os.name == "nt" and path.lower().endswith((".cmd", ".bat")):
            cmd = ["cmd.exe", "/d", "/c", path, *options[agent]]
        env = _clean_env()
        cancelled = Event()
        proc = None
        try:
            if cancel_key:
                with _PROC_LOCK:
                    if cancel_key in _CANCELLED_KEYS:
                        _CANCELLED_KEYS.discard(cancel_key)
                        return "cancelled", "사용자 요청으로 실행을 취소했습니다.", ""
            proc = _start_cli(cmd, cwd=tmp, env=env, stdin=subprocess.PIPE)
            if cancel_key:
                pre_cancelled = False
                with _PROC_LOCK:
                    if cancel_key in _CANCELLED_KEYS:
                        pre_cancelled = True
                        cancelled.set()
                    else:
                        _RUNNING_PROCS[cancel_key] = {"proc": proc, "cancelled": cancelled}
                if pre_cancelled:
                    _kill_process_tree(proc)
                    return "cancelled", "사용자 요청으로 실행을 취소했습니다.", ""
            stdout_b, stderr_b = proc.communicate(input=prompt.encode("utf8"), timeout=timeout)
            if cancelled.is_set():
                return "cancelled", "사용자 요청으로 실행을 취소했습니다. 처리된 일부 사용량은 차감되었을 수 있습니다.", ""
            if proc.returncode:
                combined = (stderr_b + b"\n" + stdout_b).decode("utf8", "replace")
                state, message = _classify_failure(proc.returncode, combined)
                return state, message, _sanitize_diagnostic(combined)
            if agent == "Codex":
                data = result.read_text(encoding="utf8") if result.exists() else ""
                if not data.strip():
                    data = stdout_b.decode("utf8", "replace")
            else:
                data = stdout_b.decode("utf8", "replace")
            return "ok", data, ""
        except subprocess.TimeoutExpired:
            _kill_process_tree(proc)
            if cancelled.is_set():
                return "cancelled", "사용자 요청으로 실행을 취소했습니다. 처리된 일부 사용량은 차감되었을 수 있습니다.", ""
            return "unknown", "응답 시간이 240초를 초과했습니다. 사용량이 차감됐을 수 있어 자동 재시도하지 않습니다.", ""
        except OSError as exc:
            return "failed", "CLI 실행 파일을 시작하지 못했습니다. 설치 경로와 권한을 확인하세요.", _sanitize_diagnostic(str(exc))
        finally:
            if cancel_key:
                with _PROC_LOCK:
                    _RUNNING_PROCS.pop(cancel_key, None)
                    _CANCELLED_KEYS.discard(cancel_key)
            if proc:
                _close_pipes(proc)


def run(agent, prompt, cancel_key=None):
    """Legacy v1 single-step runner returning (state, text_or_error, passed)."""
    state, data, diag = _exec_cli(agent, prompt, SCHEMA, cancel_key=cancel_key)
    if state != "ok":
        return state, (f"{data}\n\n[진단 요약]\n{diag}" if diag else data), False
    try:
        text, passed = parse(agent, data)
        return "ok", text, passed
    except (ValueError, KeyError, TypeError):
        return "unknown", "결과 형식 오류 · 응답을 해석할 수 없으며 사용량이 차감됐을 수 있어 자동 재시도하지 않습니다.", False


def run_orchestration(agent, prompt, cancel_key=None):
    """v2 structured runner returning (state, parsed_dict_or_error_str, diag_snippet)."""
    state, data, diag = _exec_cli(agent, prompt, ORCH_SCHEMA, cancel_key=cancel_key)
    if state != "ok":
        return state, data, diag
    try:
        parsed = parse_orchestration(agent, data)
        return "ok", parsed, ""
    except (ValueError, KeyError, TypeError):
        return "unknown", "결과 형식 오류 · 응답을 해석할 수 없으며 사용량이 차감됐을 수 있어 자동 재시도하지 않습니다.", _sanitize_diagnostic(data)
