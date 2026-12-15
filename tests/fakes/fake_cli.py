"""Independent local fake-CLI subprocess for testing providers._exec_cli, cancel, and quota readers.
Zero external network calls, zero real credentials, zero modification of user files.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import time


def main():
    mode = os.environ.get("AO_FAKE_MODE", "ok")
    log_path = os.environ.get("AO_FAKE_LOG", "")
    args = sys.argv[1:]

    if mode == "codex_quota":
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except ValueError:
                continue
            if msg.get("id") == 1:
                sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": 1, "result": {"serverInfo": {"name": "fake-codex"}}}) + "\n")
                sys.stdout.flush()
            elif msg.get("id") == 2 and msg.get("method") == "account/rateLimits/read":
                now_sec = int(time.time())
                sys.stdout.write(json.dumps({
                    "jsonrpc": "2.0",
                    "id": 2,
                    "result": {
                        "rateLimits": {
                            "planType": "Plus",
                            "primary": {"usedPercent": 70, "windowDurationMins": 300, "resetsAt": now_sec + 10860},
                            "secondary": {"usedPercent": 12, "windowDurationMins": 10080, "resetsAt": now_sec + 345600},
                            "credits": {"balance": 0, "hasCredits": False},
                        }
                    },
                }) + "\n")
                sys.stdout.flush()
                return 0
        return 0

    if mode == "agy_quota":
        now_sec = int(time.time())
        sys.stdout.write(json.dumps({
            "command": {
                "name": "usage",
                "data": {
                    "groups": [
                        {
                            "name": "Gemini",
                            "five_hour": {"remaining_percent": 91, "resets_at": now_sec + 14400},
                            "weekly": {"remaining_percent": 96, "resets_at": now_sec + 432000},
                        }
                    ]
                },
            }
        }))
        sys.stdout.flush()
        return 0

    stdin_text = sys.stdin.read()
    if log_path:
        Path(log_path).write_text(
            json.dumps({"argv": args, "cwd": os.getcwd(), "stdin": stdin_text, "pid": os.getpid()}, ensure_ascii=False),
            encoding="utf-8",
        )

    if mode == "spawn_child_sleep":
        child_pid_file = os.environ.get("AO_FAKE_CHILD_PID", "")
        child = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
        if child_pid_file:
            Path(child_pid_file).write_text(str(child.pid), encoding="utf-8")
        time.sleep(60)
        return 0

    if mode == "timeout":
        time.sleep(10)
        return 0

    if mode == "quota_err":
        sys.stderr.write("Error 429 usage limit exceeded for test@example.com\n")
        return 1

    if mode == "login_err":
        sys.stderr.write("401 Unauthorized: authentication required (010-1234-5678)\n")
        return 1

    if mode == "bad_json":
        sys.stdout.write("NOT VALID JSON {{{")
        return 0

    if mode == "stderr_noise_ok":
        sys.stderr.write("diagnostic warning: harmless stderr noise\n")

    # Echo back received stdin length and sample inside valid ORCH_SCHEMA payload
    payload = {
        "summary": f"수신 {len(stdin_text)}자 처리 완료",
        "artifact": {"title": "가짜 응답", "format": "markdown", "content": stdin_text[:500]},
        "review": None,
        "warnings": [],
    }
    # Codex uses --output-last-message <file>; Claude/Gemini print {"structured_output": ...} on stdout
    if "--output-last-message" in args:
        out_path = Path(args[args.index("--output-last-message") + 1])
        out_path.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    else:
        sys.stdout.write(json.dumps({"structured_output": payload}, ensure_ascii=False))
    sys.stdout.flush()
    return 0


if __name__ == "__main__":
    sys.exit(main())
