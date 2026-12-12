"""Text-only jobs. Child processes receive data on stdin, never in shell arguments."""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

TOOLS = {"Codex": "codex", "Claude": "claude", "Gemini": "agy"}
SCHEMA = {"type": "object", "properties": {
    "text": {"type": "string"}, "passed": {"type": "boolean"}},
    "required": ["text", "passed"], "additionalProperties": False}


def discover():
    return {k: shutil.which(v + (".exe" if os.name == "nt" else ""))
            for k, v in TOOLS.items()}


def parse(agent, result):
    outer = json.loads(result)
    value = outer if agent == "Codex" else outer["structured_output"]
    if not isinstance(value["text"], str) or not value["text"].strip() or type(value["passed"]) is not bool:
        raise ValueError("invalid result")
    return value["text"], value["passed"]


def run(agent, prompt):
    path = discover()[agent]
    if not path:
        return "failed", "실행 파일을 찾지 못했습니다. 연결 상태를 확인하세요.", False
    schema = json.dumps(SCHEMA, separators=(",", ":"))
    with tempfile.TemporaryDirectory(prefix="ao-") as tmp:
        spec = Path(tmp, "schema.json")
        spec.write_text(schema, encoding="utf8")
        result = Path(tmp, "result.txt")
        options = {
            "Codex": ["exec", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
                      "--ephemeral", "--sandbox", "read-only", "--output-schema", str(spec),
                      "--output-last-message", str(result), "-"],
            "Claude": ["-p", "--tools", "", "--no-session-persistence", "--output-format",
                       "json", "--json-schema", schema],
            "Gemini": ["-p", "Read the input from stdin and respond using the schema.",
                       "--mode", "default", "--output-format", "json", "--json-schema", str(spec)]
        }
        env = {k: v for k, v in os.environ.items() if not k.upper().endswith(("_API_KEY", "_AUTH_TOKEN", "_BASE_URL"))
               and not k.upper().startswith(("CLAUDECODE", "CODEX_THREAD", "ANTHROPIC_", "GOOGLE_GENAI_"))}
        try:
            response = subprocess.run([path, *options[agent]], cwd=tmp, env=env,
                                      capture_output=True, input=prompt.encode("utf8"), timeout=240,
                                      creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            if response.returncode:
                err = (response.stderr + response.stdout).decode("utf8", "replace").lower()
                if any(x in err for x in ("usage limit", "quota", "rate_limit", "rate limit", "429")):
                    return "quota", "사용 한도에 도달했습니다. 한도 초기화 후 같은 단계에서 재개하세요.", False
                return "failed", "CLI 실행 실패 · 로그인, 버전과 지원 옵션을 확인하세요.", False
            data = result.read_text(encoding="utf8") if agent == "Codex" else response.stdout.decode("utf8")
            text, passed = parse(agent, data)
            return "ok", text, passed
        except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired):
            return "unknown", "시간 초과 또는 결과 형식 오류 · 사용량이 차감됐을 수 있어 자동 재시도하지 않습니다.", False
