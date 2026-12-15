"""Phase 5 regression tests: P0-1 exact consent, P0-2 note lifecycle, P1-2 window bounds, quota parsers, fake-CLI subprocesses."""
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import patch

import desktop
import engine as e
import office
import providers


FAKE_CLI = Path(__file__).resolve().parent / "fakes" / "fake_cli.py"


def reply(content=None, verdict=None, summary="report"):
    return dict(
        summary=summary,
        warnings=[],
        artifact=dict(title="essay", content=content, format="text") if content else None,
        review=dict(verdict=verdict, issues=[]) if verdict else None,
    )


def _pid_alive(pid):
    if os.name == "nt":
        res = subprocess.run(
            ["tasklist", "/FI", f"PID eq {pid}", "/NH"],
            capture_output=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        out = (res.stdout or b"").decode("utf-8", "replace")
        return str(pid) in out
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


class Phase5RegressionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp_dir = Path(tmp.name)
        db_patch = patch.object(office, "DB", self.tmp_dir / "temp.db")
        db_patch.start()
        self.addCleanup(db_patch.stop)
        office.boot()
        self.s = office.read()
        self.t = e.create(self.s, dict(title="SensitiveRoom", pid="inbox", flow="apply", desc="base desc"))
        self.t["roles"].update(lead="Gemini", plan="Codex", write="Claude", review="Gemini")

    def op(self, op, **kw):
        return e.change(self.s, dict(op=op, id=self.t["id"], token=self.t["token"], **kw))

    # ==================== P0-1: Exact Consent Scope Combinations ====================
    def test_p0_1_consent_combinations_never_or_merge(self):
        # 1) Approve unmasked WITHOUT source
        e.grant_vendor_consent(self.t, ["Claude"], mask=False)
        e.check_vendor_consent(self.t, "Claude", mask=False)
        e.check_vendor_consent(self.t, "Claude", mask=True)  # masked on exact same material is allowed

        # 2) Add source and approve masked WITH source
        self.t["source"] = "SECRET_SOURCE_V1"
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Claude", mask=True)
        e.grant_vendor_consent(self.t, ["Claude"], mask=True)
        e.check_vendor_consent(self.t, "Claude", mask=True)

        # 3) Unmasked WITH source was NEVER explicitly approved -> MUST BE BLOCKED!
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Claude", mask=False)

        # 4) Replacing source MUST invalidate prior consent even with mask=True!
        self.t["source"] = "SECRET_SOURCE_V2"
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Claude", mask=True)

    def test_p0_1_desc_attachment_change_and_normal_chat_no_nag(self):
        # Approve normal masked send
        res1 = self.op("chat_send", mode="single", text="@Claude first question", mask=True, approve_vendors=["Claude"])
        a1 = e.start_next_run_step(self.t, res1["run_id"], state=self.s)
        e.complete_run_step(self.t, res1["run_id"], a1[0], "ok", reply("ans1"))

        # Normal follow-up chat with unchanged room material -> NO repeat consent needed!
        res2 = self.op("chat_send", mode="single", text="@Claude follow-up", mask=True)
        a2 = e.start_next_run_step(self.t, res2["run_id"], state=self.s)
        e.complete_run_step(self.t, res2["run_id"], a2[0], "ok", reply("ans2"))

        # Attaching a file into desc (like web/app.js room-attach-file) MUST invalidate prior consent!
        self.t["desc"] += "\n\n[첨부: resume.txt]\n내 경력 원문"
        self.t["filename"] = "resume.txt"
        with self.assertRaises(ValueError):
            self.op("chat_send", mode="single", text="@Claude read attachment", mask=True)

    def test_p0_1_legacy_bare_approved_vendors_safe_default(self):
        # Legacy data: approved_vendors has Claude, but vendor_consents is empty
        self.t["approved_vendors"] = ["Claude"]
        self.t["vendor_consents"] = {}
        # Safe default allows masked send without source/attachments
        e.check_vendor_consent(self.t, "Claude", mask=True)
        # Blocks unmasked send
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Claude", mask=False)
        # Blocks send once source is present
        self.t["source"] = "LEGACY_SRC"
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Claude", mask=True)

    def test_p0_1_legacy_run_op_enforces_consent(self):
        # Legacy op="run" on sensitive room must enforce vendor consent too
        args = dict(agent="Codex", instruction="분석", mask=False)
        preview = self.op("preview", **args)
        digest = hashlib.sha256(preview.encode()).hexdigest()
        with self.assertRaises(ValueError):
            self.op("run", confirm=digest, **args)
        # With explicit approve_vendors=["Codex"] -> allowed
        res = self.op("run", confirm=digest, approve_vendors=["Codex"], **args)
        self.assertEqual(res[2], "Codex")

    # ==================== P0-2: Steer / Intervention Note Lifecycle ====================
    def test_p0_2_note_preserved_after_invalid_write_response_and_resume(self):
        self.t["sensitive"] = False
        rid = self.op("chat_send", mode="auto", text="go", mask=True)["run_id"]
        # Step 1 (lead) ok
        a1 = e.start_next_run_step(self.t, rid, state=self.s)
        e.complete_run_step(self.t, rid, a1[0], "ok", reply())
        # Step 2 (plan) running -> user queues KEEP_ME_99
        a2 = e.start_next_run_step(self.t, rid, state=self.s)
        self.op("run_intervene", text="KEEP_ME_99", kind="next")
        e.complete_run_step(self.t, rid, a2[0], "ok", reply())
        # Step 3 (write) starts with KEEP_ME_99, then returns summary-only (missing artifact.content)
        a3 = e.start_next_run_step(self.t, rid, state=self.s)
        self.assertIn("KEEP_ME_99", a3[2])
        e.complete_run_step(self.t, rid, a3[0], "ok", reply())  # invalid write!
        run = e.latest_run(self.t)
        self.assertEqual(run["status"], "unknown")
        self.assertEqual(len(run["queued_notes"]), 1)
        self.assertEqual(run["queued_notes"][0]["state"], "uncertain")

        # User explicitly resumes -> KEEP_ME_99 MUST still be in resumed prompt!
        self.op("run_continue")
        a3b = e.start_next_run_step(self.t, rid, state=self.s)
        self.assertIn("KEEP_ME_99", a3b[2])
        e.complete_run_step(self.t, rid, a3b[0], "ok", reply("valid draft"))
        self.assertEqual(run["queued_notes"], [])
        self.assertEqual(run["applied_notes"][0]["state"], "applied")

    def test_p0_2_duplicate_text_notes_tracked_with_distinct_ids_and_preserved_on_quota(self):
        self.t["sensitive"] = False
        rid = self.op("chat_send", mode="fast", text="go", mask=True)["run_id"]
        a1 = e.start_next_run_step(self.t, rid, state=self.s)
        # Same text entered twice -> distinct IDs!
        self.op("run_intervene", text="SAME_LINE", kind="next")
        self.op("run_intervene", text="SAME_LINE", kind="next")
        run = e.latest_run(self.t)
        self.assertEqual(len(run["queued_notes"]), 2)
        self.assertNotEqual(run["queued_notes"][0]["id"], run["queued_notes"][1]["id"])
        # Write completes -> both notes stay untouched for review
        e.complete_run_step(self.t, rid, a1[0], "ok", reply("v1"))
        self.assertEqual(len(run["queued_notes"]), 2)
        # Review hits quota -> notes restored to pending (not dropped!)
        a2 = e.start_next_run_step(self.t, rid, state=self.s)
        self.assertIn("SAME_LINE", a2[2])
        e.complete_run_step(self.t, rid, a2[0], "quota", "quota limit")
        self.assertEqual(len(run["queued_notes"]), 2)
        self.assertTrue(all(n["state"] == "pending" for n in run["queued_notes"]))

    # ==================== P1-2: Window Bounds Across Resolutions & DPI ====================
    def test_p1_2_window_bounds_clamped_for_all_screen_profiles_and_removed_monitor(self):
        profiles = [
            ("1366x768 @ 100%", (0, 0, 1366, 728)),
            ("1920x1080 @ 100%", (0, 0, 1920, 1040)),
            ("1920x1080 @ 125%", (0, 0, 1536, 824)),
            ("1920x1080 @ 150%", (0, 0, 1280, 680)),
            ("small laptop 1024x640", (0, 0, 1024, 600)),
        ]
        for label, area in profiles:
            x, y, w, h = desktop.compute_window_bounds([area], area)
            ax, ay, aw, ah = area
            self.assertGreaterEqual(x, ax, label)
            self.assertGreaterEqual(y, ay, label)
            self.assertLessEqual(x + w, ax + aw, label)
            self.assertLessEqual(y + h, ay + ah, label)

        # Saved window on disconnected secondary monitor -> safely clamped onto primary monitor
        primary = (0, 0, 1280, 680)
        x, y, w, h = desktop.compute_window_bounds([primary], primary, saved_bounds={"x": 2500, "y": 100, "w": 1400, "h": 900})
        self.assertTrue(0 <= x and x + w <= 1280 and 0 <= y and y + h <= 680)

        # Saved window on connected secondary monitor -> stays on secondary monitor
        secondary = (1920, 0, 1920, 1040)
        x2, y2, w2, h2 = desktop.compute_window_bounds([primary, secondary], primary, saved_bounds={"x": 2000, "y": 50, "w": 1200, "h": 800})
        self.assertGreaterEqual(x2, 1920)
        self.assertLessEqual(x2 + w2, 3840)

    # ==================== Official Quota Parsers ====================
    def test_official_quota_parsers_never_fabricate(self):
        future_5h = int(time.time()) + 10860
        future_7d = int(time.time()) + 345600
        codex_q = providers._parse_codex_rate_limits({
            "id": 2,
            "result": {
                "rateLimits": {
                    "planType": "Plus",
                    "primary": {"usedPercent": 70, "windowDurationMins": 300, "resetsAt": future_5h},
                    "secondary": {"usedPercent": 12, "windowDurationMins": 10080, "resetsAt": future_7d},
                    "credits": {"balance": 0},
                }
            },
        })
        self.assertTrue(codex_q["available"])
        self.assertEqual(codex_q["windows"][0]["left_pct"], 30)
        self.assertEqual(codex_q["windows"][1]["left_pct"], 88)
        self.assertEqual(codex_q["credits"], "0 credits")

        agy_q = providers._parse_agy_usage_json(json.dumps({
            "command": {"name": "usage", "data": {"groups": [{"name": "Gemini", "five_hour": {"remaining_percent": 91, "resets_at": future_5h}, "weekly": {"remaining_percent": 96, "resets_at": future_7d}}]}}
        }))
        self.assertTrue(agy_q["available"])
        self.assertEqual(agy_q["windows"][0]["left_pct"], 91)
        self.assertEqual(agy_q["windows"][1]["left_pct"], 96)

        claude_q = providers._parse_claude_statusline({
            "rate_limits": {
                "five_hour": {"used_percentage": 23.5, "resets_at": future_5h},
                "seven_day": {"used_percentage": 41.2, "resets_at": future_7d},
            }
        })
        self.assertTrue(claude_q["available"])
        self.assertAlmostEqual(claude_q["windows"][0]["left_pct"], 76.5, places=4)
        self.assertAlmostEqual(claude_q["windows"][1]["left_pct"], 58.8, places=4)

        # Missing / invalid data NEVER fabricates a percentage
        self.assertFalse(providers._parse_codex_rate_limits({})["available"])
        self.assertFalse(providers._parse_agy_usage_json("{}")["available"])
        self.assertFalse(providers._parse_claude_statusline({})["available"])

    # ==================== Real Fake-CLI Subprocess Tests (stdin, quotes, stderr, timeout, .cmd child kill) ====================
    def _make_fake_wrapper(self, name="fake_cli.cmd"):
        local_py = self.tmp_dir / "fake_cli_copy.py"
        if not local_py.exists():
            local_py.write_text(FAKE_CLI.read_text(encoding="utf-8"), encoding="utf-8")
        if os.name == "nt":
            wrapper = self.tmp_dir / name
            wrapper.write_text(f'@echo off\r\n"{sys.executable}" -B -X utf8 "{local_py}" %*\r\n', encoding="ascii")
            return str(wrapper)
        wrapper = self.tmp_dir / name.replace(".cmd", ".sh")
        wrapper.write_text(f'#!/bin/sh\nexec "{sys.executable}" -B -X utf8 "{local_py}" "$@"\n', encoding="utf-8")
        wrapper.chmod(0o755)
        return str(wrapper)

    def test_fake_cli_subprocess_korean_quotes_long_stdin_and_isolated_cwd(self):
        wrapper = self._make_fake_wrapper("fake_agy.cmd")
        log_file = self.tmp_dir / "fake_log.json"
        tricky_prompt = '한글 테스트 "큰따옴표" \'작은따옴표\' \n둘째 줄 {json: [1, 2]}\n' + ("가나다라 " * 5000)

        with patch.object(providers, "discover", return_value={"Codex": wrapper, "Claude": wrapper, "Gemini": wrapper}), patch.dict(
            os.environ, {"AO_FAKE_MODE": "stderr_noise_ok", "AO_FAKE_LOG": str(log_file)}
        ):
            state, payload, diag = providers.run_orchestration("Gemini", tricky_prompt, cancel_key="k-korean")
            self.assertEqual(state, "ok")
            self.assertIn(f"수신 {len(tricky_prompt)}자", payload["summary"])
            recorded = json.loads(log_file.read_text(encoding="utf-8"))
            self.assertEqual(recorded["stdin"], tricky_prompt)
            # Executed inside an isolated temp directory, NOT the workspace root!
            self.assertNotEqual(Path(recorded["cwd"]).resolve(), Path(__file__).resolve().parents[1])

            # Codex path (--output-last-message) also works with fake subprocess
            state_cx, payload_cx, _ = providers.run_orchestration("Codex", tricky_prompt, cancel_key="k-codex")
            self.assertEqual(state_cx, "ok")
            self.assertIn(f"수신 {len(tricky_prompt)}자", payload_cx["summary"])

    def test_fake_cli_errors_bad_json_timeout_and_quota_rpcs(self):
        wrapper = self._make_fake_wrapper("fake_err.cmd")
        with patch.object(providers, "discover", return_value={"Codex": wrapper, "Claude": wrapper, "Gemini": wrapper}):
            with patch.dict(os.environ, {"AO_FAKE_MODE": "bad_json"}):
                st, msg, _ = providers.run_orchestration("Gemini", "hi")
                self.assertEqual(st, "unknown")
            with patch.dict(os.environ, {"AO_FAKE_MODE": "quota_err"}):
                st, msg, diag = providers.run_orchestration("Gemini", "hi")
                self.assertEqual(st, "quota")
                self.assertNotIn("test@example.com", diag)
            with patch.dict(os.environ, {"AO_FAKE_MODE": "login_err"}):
                st, msg, diag = providers.run_orchestration("Gemini", "hi")
                self.assertEqual(st, "failed")
                self.assertIn("로그인", msg)
                self.assertNotIn("010-1234-5678", diag)
            with patch.dict(os.environ, {"AO_FAKE_MODE": "timeout"}):
                st, _, _ = providers._exec_cli("Gemini", "hi", providers.ORCH_SCHEMA, timeout=1)
                self.assertEqual(st, "unknown")
            with patch.dict(os.environ, {"AO_FAKE_MODE": "codex_quota"}):
                q = providers.check_quota("Codex", path=wrapper)
                self.assertTrue(q["available"])
                self.assertEqual(q["windows"][0]["left_pct"], 30)
            with patch.dict(os.environ, {"AO_FAKE_MODE": "agy_quota"}):
                q2 = providers.check_quota("Gemini", path=wrapper)
                self.assertTrue(q2["available"])
                self.assertEqual(q2["windows"][0]["left_pct"], 91)

    def test_fake_cli_windows_cmd_cancel_kills_grandchild_process_tree(self):
        wrapper = self._make_fake_wrapper("fake_sleep.cmd")
        child_pid_file = self.tmp_dir / "grandchild.pid"
        result_box = {}

        def worker():
            with patch.object(providers, "discover", return_value={"Gemini": wrapper}), patch.dict(
                os.environ, {"AO_FAKE_MODE": "spawn_child_sleep", "AO_FAKE_CHILD_PID": str(child_pid_file)}
            ):
                result_box["out"] = providers._exec_cli("Gemini", "wait", providers.ORCH_SCHEMA, cancel_key="kill-tree-1", timeout=30)

        th = threading.Thread(target=worker, daemon=True)
        th.start()
        deadline = time.time() + 10
        while not child_pid_file.exists() and time.time() < deadline:
            time.sleep(0.1)
        self.assertTrue(child_pid_file.exists(), "Fake CLI grandchild process did not start")
        child_pid = int(child_pid_file.read_text(encoding="utf-8").strip())
        self.assertTrue(_pid_alive(child_pid))

        cancelled_ok = providers.cancel("kill-tree-1")
        self.assertTrue(cancelled_ok)
        th.join(timeout=10)
        self.assertFalse(th.is_alive())
        self.assertEqual(result_box["out"][0], "cancelled")
        # Give OS a brief moment to reap the terminated grandchild PID
        time.sleep(0.3)
        self.assertFalse(_pid_alive(child_pid), f"Grandchild PID {child_pid} leaked after Windows .cmd cancel!")


if __name__ == "__main__":
    unittest.main(verbosity=2)
