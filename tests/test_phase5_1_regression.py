"""Phase 5.1 stabilization regression tests (written before fixes to reproduce each Codex finding)."""
import hashlib
import json
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import desktop
import engine as e
import office
import providers


def reply(content=None, verdict=None, summary="report"):
    return dict(
        summary=summary,
        warnings=[],
        artifact=dict(title="essay", content=content, format="text") if content else None,
        review=dict(verdict=verdict, issues=[]) if verdict else None,
    )


def ready_providers():
    return {
        ag: {
            "detected": True,
            "path": f"C:\\mock\\{ag.lower()}.exe",
            "command": ag.lower(),
            "auth": {"state": "logged_in", "label": "로그인됨", "detail": "mock", "auto": True},
            "quota": {"available": False, "source": "unqueried", "reason": "미조회"},
            "legacy_path": "",
            "channel": e.AGENT_DEFAULT_CHANNEL[ag],
            "channel_label": e.CHANNELS[e.AGENT_DEFAULT_CHANNEL[ag]]["label"],
            "model_family": e.model_family_of(ag),
            "quota_pool": e.CHANNELS[e.AGENT_DEFAULT_CHANNEL[ag]]["quota_pool"],
            "model_selection": "cli_default",
        }
        for ag in e.AI_AGENTS
    }


class Phase51RegressionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp_dir = Path(tmp.name)
        db_patch = patch.object(office, "DB", self.tmp_dir / "temp.db")
        db_patch.start()
        self.addCleanup(db_patch.stop)
        office.boot()
        self.s = office.read()
        self.t = e.create(self.s, dict(title="Room51", pid="inbox", flow="apply", desc="base"))
        self.t["roles"].update(lead="Gemini", plan="Codex", write="Claude", review="Gemini")

    def op(self, op, **kw):
        return e.change(self.s, dict(op=op, id=self.t["id"], token=self.t["token"], **kw))

    # ==================== 1. P0: run_continue & legacy run vendor approval leak ====================
    def test_p0_run_continue_approves_only_listed_vendors(self):
        # Claude write -> Gemini review, approved on initial material
        rid = self.op("chat_send", mode="fast", text="write", mask=True, approve_vendors=["Claude", "Gemini"])["run_id"]
        a1 = e.start_next_run_step(self.t, rid, state=self.s)
        e.complete_run_step(self.t, rid, a1[0], "failed", "network error")

        # Attach new sensitive material -> both Claude & Gemini need fresh consent
        self.t["desc"] += "\n\n[첨부: secret.txt]\n민감 자료 추가"
        self.t["filename"] = "secret.txt"

        # Passing approve_vendors=["Claude"] MUST NOT silently approve Gemini!
        with self.assertRaises(ValueError):
            self.op("run_continue", approve_vendors=["Claude"])
        # Confirm Gemini still has NO grant for the new material
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Gemini", mask=True)

        # Explicitly approving both Claude and Gemini succeeds
        self.op("run_continue", approve_vendors=["Claude", "Gemini"])
        self.assertEqual(e.latest_run(self.t)["status"], "running")

    def test_p0_legacy_run_approves_only_listed_vendor(self):
        args = dict(agent="Codex", instruction="분석", mask=True)
        preview = self.op("preview", **args)
        digest = hashlib.sha256(preview.encode()).hexdigest()
        # Approving ["Claude"] MUST NOT allow running Codex!
        with self.assertRaises(ValueError):
            self.op("run", confirm=digest, approve_vendors=["Claude"], **args)
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Codex", mask=True)
        # Approving ["Codex"] succeeds
        res = self.op("run", confirm=digest, approve_vendors=["Codex"], **args)
        self.assertEqual(res[2], "Codex")

    # ==================== 2. P1: Korean @mention parsing parity ====================
    def test_p1_korean_ai_mentions_single_multi_and_invalid(self):
        self.t["sensitive"] = False
        valid_cases = [
            ("@Codex", "Codex"),
            ("@Codex에게 검토 요청", "Codex"),
            ("@Claude가 작성해줘", "Claude"),
            ("@Gemini한테 맡겨", "Gemini"),
            ("@codex 분석해줘", "Codex"),
            ("@Claude, 검토해줘", "Claude"),
            ("@Codex 다시 봐줘 @codex", "Codex"),  # same AI repeated -> still single Codex
        ]
        for prompt, expected_agent in valid_cases:
            steps, max_calls, _ = e._plan_run_steps(self.t, "fast", prompt)
            self.assertEqual(steps, [("단일 응답", expected_agent, "single")], prompt)
            self.assertEqual(max_calls, 1, prompt)

        # Emails must NOT trigger @mention parsing
        steps_email, _, _ = e._plan_run_steps(self.t, "fast", "연락처 user@codex.com 으로 보내줘")
        self.assertEqual(len(steps_email), 2)

        # Multiple distinct AIs -> explicit error (do not silently run one!)
        with self.assertRaises(ValueError):
            e._plan_run_steps(self.t, "fast", "@Codex와 @Claude 둘 다 검토해줘")

        # Unknown / invalid AI name -> explicit error (do not silently run default pipeline!)
        for bad in ("@GPT4 해줘", "@CodexPro 분석", "@UnknownAI 도와줘"):
            with self.assertRaises(ValueError, msg=bad):
                e._plan_run_steps(self.t, "fast", bad)

    # ==================== 3. P1: Crash recovery -> resume -> no duplicate note delivery ====================
    def test_p1_crash_recovery_prevents_duplicate_note_delivery_to_review(self):
        self.t["sensitive"] = False
        rid = self.op("chat_send", mode="fast", text="go", mask=True)["run_id"]
        # Queue KEEP_ME_99 before write step starts
        self.op("run_intervene", text="KEEP_ME_99", kind="next")
        a1 = e.start_next_run_step(self.t, rid, state=self.s)
        self.assertIn("KEEP_ME_99", a1[2])

        # Persist running state to temp SQLite and simulate app crash + restart recovery!
        office.write(self.s)
        office.boot()

        self.s = office.read()
        self.t = e.find(self.s["tasks"], self.t["id"])
        run = e.find(self.t["runs"], rid)
        self.assertEqual(run["status"], "unknown")
        # Interrupted 'sent' note MUST be transitioned to 'uncertain' by recover()
        self.assertEqual(run["queued_notes"][0]["state"], "uncertain")

        # User explicitly resumes write step -> KEEP_ME_99 included once
        self.op("run_continue")
        a1_resumed = e.start_next_run_step(self.t, rid, state=self.s)
        self.assertIn("KEEP_ME_99", a1_resumed[2])
        e.complete_run_step(self.t, rid, a1_resumed[0], "ok", reply("clean draft v1"))
        self.assertEqual(run["queued_notes"], [])

        # Subsequent review step MUST NOT receive KEEP_ME_99 again!
        a2 = e.start_next_run_step(self.t, rid, state=self.s)
        self.assertNotIn("KEEP_ME_99", a2[2])

    # ==================== 4. P1: Official quota edge cases & 0% preflight block ====================
    def test_p1_quota_parsing_no_cross_family_no_count_as_pct_no_expired_active(self):
        future_ts = int(time.time()) + 7200
        past_ts = int(time.time()) - 3600

        # ① Claude-only group at 77% MUST NOT be attributed to Gemini!
        q_claude_only = providers._parse_agy_usage_json(json.dumps({
            "command": {"name": "usage", "data": {"groups": [
                {"name": "Claude", "five_hour": {"remaining_percent": 77, "resets_at": future_ts}}
            ]}}
        }))
        self.assertFalse(q_claude_only["available"])

        # ② Remaining request count (27) MUST NOT be labeled as 27%!
        q_count_ambig = providers._parse_agy_usage_json(json.dumps({
            "groups": [{"name": "Gemini", "five_hour": {"remaining": 27, "resets_at": future_ts}}]
        }))
        self.assertFalse(q_count_ambig["available"])

        q_count_explicit = providers._parse_agy_usage_json(json.dumps({
            "groups": [{"name": "Gemini", "five_hour": {"remaining_requests": 27, "limit_requests": 100, "resets_at": future_ts}}]
        }))
        self.assertTrue(q_count_explicit["available"])
        self.assertEqual(q_count_explicit["windows"][0]["kind"], "count")
        self.assertEqual(q_count_explicit["windows"][0]["remaining_count"], 27)
        self.assertIsNone(q_count_explicit["windows"][0].get("left_pct"))

        # Out-of-range percentage must be rejected, not silently clamped to 0/100
        q_oob = providers._parse_codex_rate_limits({
            "id": 2, "result": {"rateLimits": {"primary": {"usedPercent": 180, "resetsAt": future_ts}}}
        })
        self.assertFalse(q_oob["available"])

        # ③ Already expired Claude statusLine snapshot MUST NOT display as active current quota!
        q_expired = providers._parse_claude_statusline({
            "rate_limits": {
                "five_hour": {"used_percentage": 25, "resets_at": past_ts},
                "seven_day": {"used_percentage": 40, "resets_at": past_ts},
            }
        })
        self.assertFalse(q_expired["available"])
        self.assertTrue(q_expired.get("expired"))

        # ④ Valid non-expired 0% quota MUST block execution server-side!
        prov = ready_providers()
        prov["Claude"]["quota"] = {
            "available": True,
            "source": "claude_statusline",
            "source_label": "Claude Code 공식 statusLine",
            "observed_at": e.now(),
            "checked_at": e.now(),
            "windows": [{"id": "five_hour", "label": "5시간 한도", "kind": "percent", "left_pct": 0, "used_pct": 100, "resets_at": future_ts}],
        }
        self.t["sensitive"] = False
        office.write(self.s)
        with patch.object(office, "Thread"), patch.object(providers, "details", return_value=prov), patch.object(
            providers, "run_orchestration"
        ) as mock_run:
            with self.assertRaises(ValueError) as ctx:
                office.process(dict(op="chat_send", id=self.t["id"], token=self.t["token"], mode="fast", text="write", mask=True))
            self.assertIn("0%", str(ctx.exception))
            self.assertEqual(mock_run.call_count, 0)

        # Once reset time has passed, 0% is expired (needs re-check), not an active permanent lock
        prov["Claude"]["quota"]["windows"][0]["resets_at"] = past_ts
        self.assertIsNone(providers.quota_exhausted_reason(prov["Claude"]["quota"]))

    # ==================== 7h. P2: Tiny monitor min_size clamping ====================
    def test_p2_desktop_min_size_clamped_for_tiny_work_area(self):
        tiny_area = (0, 0, 760, 460)
        x, y, w, h = desktop.compute_window_bounds([tiny_area], tiny_area)
        self.assertLessEqual(w, 760)
        self.assertLessEqual(h, 460)
        mw, mh = desktop.compute_min_size((w, h))
        self.assertLessEqual(mw, w)
        self.assertLessEqual(mh, h)


if __name__ == "__main__":
    unittest.main(verbosity=2)
