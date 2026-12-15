"""Phase 5.2 pre-real-use stabilization regression tests (reproducing all 6 Codex findings)."""
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

import engine as e
import office
import providers


def reply(content=None, verdict=None, summary="ok"):
    return dict(
        summary=summary,
        warnings=[],
        artifact=dict(title="doc", content=content, format="text") if content else None,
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


def iso_at(epoch_sec):
    return datetime.fromtimestamp(epoch_sec, tz=timezone.utc).isoformat(timespec="seconds")


class Phase52RegressionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp_dir = Path(tmp.name)
        db_patch = patch.object(office, "DB", self.tmp_dir / "temp.db")
        db_patch.start()
        self.addCleanup(db_patch.stop)
        office.boot()
        self.s = office.read()
        self.t = e.create(self.s, dict(title="Room52", pid="inbox", flow="apply", desc="base"))
        self.t["roles"].update(lead="Gemini", plan="Codex", write="Claude", review="Gemini")

    def op(self, op, **kw):
        return e.change(self.s, dict(op=op, id=self.t["id"], token=self.t["token"], **kw))

    # ==================== 1. P0: Reject approve_vendors=True everywhere ====================
    def test_p0_approve_vendors_true_rejected_in_chat_run_continue_and_legacy_run(self):
        # 1) chat_send must reject approve_vendors=True and invalid types
        for bad in (True, False, "Claude", 123, ["GPT4"], [True], {"Claude": True}):
            with self.assertRaises(ValueError, msg=f"chat_send should reject {bad!r}"):
                self.op("chat_send", mode="fast", text="write", mask=True, approve_vendors=bad)

        # Explicit list succeeds for chat_send
        rid = self.op("chat_send", mode="fast", text="write", mask=True, approve_vendors=["Claude", "Gemini"])["run_id"]
        a1 = e.start_next_run_step(self.t, rid, state=self.s)
        e.complete_run_step(self.t, rid, a1[0], "failed", "err")

        # Attach new sensitive material so re-approval is needed
        self.t["desc"] += "\n\n[첨부: new.txt]\n민감 데이터"
        self.t["filename"] = "new.txt"

        # 2) run_continue must reject approve_vendors=True and invalid types
        for bad in (True, False, "Claude", 1, ["InvalidAI"]):
            with self.assertRaises(ValueError, msg=f"run_continue should reject {bad!r}"):
                self.op("run_continue", approve_vendors=bad)
        # Neither Claude nor Gemini should have been silently granted consent
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Claude", mask=True)
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Gemini", mask=True)

        # Explicit vendor list succeeds for run_continue
        self.op("run_continue", approve_vendors=["Claude", "Gemini"])
        run = e.latest_run(self.t)
        self.assertEqual(run["status"], "running")
        # Cancel run cleanly so we can test legacy op="run"
        self.op("run_cancel")

        # 3) Legacy op="run" must reject approve_vendors=True and invalid types
        args = dict(agent="Codex", instruction="분석", mask=True)
        preview = self.op("preview", **args)
        digest = hashlib.sha256(preview.encode()).hexdigest()
        for bad in (True, False, "Codex", ["GPT4"]):
            with self.assertRaises(ValueError, msg=f"legacy run should reject {bad!r}"):
                self.op("run", confirm=digest, approve_vendors=bad, **args)
        with self.assertRaises(ValueError):
            e.check_vendor_consent(self.t, "Codex", mask=True)
        # Explicit list succeeds for legacy run
        res = self.op("run", confirm=digest, approve_vendors=["Codex"], **args)
        self.assertEqual(res[2], "Codex")

    # ==================== 2. P1: Stale >24h Claude snapshot & cached quota ====================
    def test_p1_stale_claude_snapshot_over_24h_inactive_even_with_future_reset(self):
        now_ts = 1_800_000_000.0
        obs_25h_ago = iso_at(now_ts - 25 * 3600)
        reset_1h_later = int(now_ts + 3600)

        # Snapshot observed 25h ago, reset 1h in future, 0% left -> MUST be stale & NOT block!
        q = providers._parse_claude_statusline(
            {
                "observed_at": obs_25h_ago,
                "rate_limits": {
                    "five_hour": {"used_percentage": 100, "resets_at": reset_1h_later},
                },
            },
            observed_at=iso_at(now_ts - 60),  # fresh file mtime MUST NOT override valid older observed_at!
            now_ts=now_ts,
        )
        self.assertFalse(q["available"])
        self.assertTrue(q.get("stale"))
        self.assertEqual(q.get("observed_at"), obs_25h_ago)
        self.assertIsNone(providers.quota_exhausted_reason(q, now_ts=now_ts))

        # Invalid observed_at in JSON falls back to valid mtime observed_at
        q_fallback = providers._parse_claude_statusline(
            {
                "observed_at": "not-a-timestamp",
                "rate_limits": {"five_hour": {"used_percentage": 100, "resets_at": reset_1h_later}},
            },
            observed_at=obs_25h_ago,
            now_ts=now_ts,
        )
        self.assertFalse(q_fallback["available"])
        self.assertTrue(q_fallback.get("stale"))

        # Partial expiration: 5h expired (0%), weekly active (80% left) -> available=True, 5h expired, NO block!
        q_partial = providers._parse_claude_statusline(
            {
                "observed_at": iso_at(now_ts - 300),
                "rate_limits": {
                    "five_hour": {"used_percentage": 100, "resets_at": int(now_ts - 60)},
                    "seven_day": {"used_percentage": 20, "resets_at": int(now_ts + 86400)},
                },
            },
            now_ts=now_ts,
        )
        self.assertTrue(q_partial["available"])
        w5 = next(w for w in q_partial["windows"] if w["id"] == "five_hour")
        w7 = next(w for w in q_partial["windows"] if w["id"] == "weekly")
        self.assertTrue(w5["expired"])
        self.assertFalse(w7["expired"])
        self.assertIsNone(providers.quota_exhausted_reason(q_partial, now_ts=now_ts))

        # Cached snapshot that becomes >24h old MUST be deactivated by normalize_quota_freshness & quota_exhausted_reason!
        cached_old = {
            "available": True,
            "expired": False,
            "stale": False,
            "source": "codex_app_server",
            "observed_at": obs_25h_ago,
            "checked_at": obs_25h_ago,
            "windows": [{"id": "five_hour", "label": "5시간 한도", "kind": "percent", "left_pct": 0, "used_pct": 100, "resets_at": reset_1h_later, "expired": False}],
        }
        norm = providers.normalize_quota_freshness(cached_old, now_ts=now_ts)
        self.assertFalse(norm["available"])
        self.assertTrue(norm.get("stale"))
        self.assertIsNone(providers.quota_exhausted_reason(cached_old, now_ts=now_ts))

    # ==================== 3. P1: Sub-1% remaining MUST NOT round down to 0% and block ====================
    def test_p1_fractional_remaining_percentage_boundaries_do_not_block(self):
        now_ts = 1_800_000_000.0
        fut = int(now_ts + 3600)

        # Boundary checks: 0 / 0.01 / 0.4 / 0.5 / 0.99 / 1 / 100 (remaining) and 99.6 / 100 (used)
        non_zero_rem = [0.01, 0.4, 0.5, 0.99, 1, 100]
        for rem in non_zero_rem:
            # Codex remainingPercent
            qc = providers._parse_codex_rate_limits(
                {"id": 2, "result": {"rateLimits": {"primary": {"remainingPercent": rem, "resetsAt": fut}}}},
                now_ts=now_ts,
            )
            self.assertTrue(qc["available"], f"Codex rem={rem}")
            self.assertGreater(qc["windows"][0]["left_pct"], 0, f"Codex rem={rem}")
            self.assertIsNone(providers.quota_exhausted_reason(qc, now_ts=now_ts), f"Codex rem={rem} must not block")

            # Antigravity remaining_percent
            qa = providers._parse_agy_usage_json(
                json.dumps({"groups": [{"name": "Gemini", "five_hour": {"remaining_percent": rem, "resets_at": fut}}]}),
                now_ts=now_ts,
            )
            self.assertTrue(qa["available"], f"Agy rem={rem}")
            self.assertGreater(qa["windows"][0]["left_pct"], 0, f"Agy rem={rem}")
            self.assertIsNone(providers.quota_exhausted_reason(qa, now_ts=now_ts), f"Agy rem={rem} must not block")

        # Claude used_percentage = 99.6 -> 0.4% left -> MUST NOT block!
        q_cl_996 = providers._parse_claude_statusline(
            {"observed_at": iso_at(now_ts - 10), "rate_limits": {"five_hour": {"used_percentage": 99.6, "resets_at": fut}}},
            now_ts=now_ts,
        )
        self.assertTrue(q_cl_996["available"])
        self.assertAlmostEqual(q_cl_996["windows"][0]["left_pct"], 0.4, places=4)
        self.assertIsNone(providers.quota_exhausted_reason(q_cl_996, now_ts=now_ts))

        # Codex usedPercent = 99.6 -> 0.4% left -> MUST NOT block!
        q_cx_996 = providers._parse_codex_rate_limits(
            {"id": 2, "result": {"rateLimits": {"primary": {"usedPercent": 99.6, "resetsAt": fut}}}},
            now_ts=now_ts,
        )
        self.assertAlmostEqual(q_cx_996["windows"][0]["left_pct"], 0.4, places=4)
        self.assertIsNone(providers.quota_exhausted_reason(q_cx_996, now_ts=now_ts))

        # Exact 0 remaining / 100 used MUST block with "0% 남음"
        q_zero_rem = providers._parse_agy_usage_json(
            json.dumps({"groups": [{"name": "Gemini", "five_hour": {"remaining_percent": 0, "resets_at": fut}}]}),
            now_ts=now_ts,
        )
        reason_pct = providers.quota_exhausted_reason(q_zero_rem, now_ts=now_ts)
        self.assertIsNotNone(reason_pct)
        self.assertIn("0% 남음", reason_pct)

        q_zero_used = providers._parse_claude_statusline(
            {"observed_at": iso_at(now_ts - 10), "rate_limits": {"five_hour": {"used_percentage": 100, "resets_at": fut}}},
            now_ts=now_ts,
        )
        self.assertIsNotNone(providers.quota_exhausted_reason(q_zero_used, now_ts=now_ts))

        # Real agy v1.5.31 buckets + remaining_fraction format (5h sorted before weekly, 0.004 -> 0.4% NOT blocked)
        q_agy_buckets = providers._parse_agy_usage_json(
            json.dumps({
                "command": {
                    "name": "usage",
                    "data": {
                        "groups": [
                            {
                                "name": "Gemini Models",
                                "buckets": [
                                    {"id": "gemini-weekly", "name": "Weekly Limit Remaining", "window": "weekly", "remaining_fraction": 0.7253, "reset_time": iso_at(fut + 86400)},
                                    {"id": "gemini-5h", "name": "Five Hour Limit Remaining", "window": "5h", "remaining_fraction": 0.004, "reset_time": iso_at(fut)},
                                ],
                            },
                            {
                                "name": "Claude and GPT models",
                                "buckets": [{"id": "cg-5h", "window": "5h", "remaining_fraction": 1.0}],
                            },
                        ]
                    },
                }
            }),
            now_ts=now_ts,
        )
        self.assertTrue(q_agy_buckets["available"])
        self.assertEqual(q_agy_buckets["windows"][0]["id"], "five_hour")
        self.assertAlmostEqual(q_agy_buckets["windows"][0]["left_pct"], 0.4, places=4)
        self.assertEqual(q_agy_buckets["windows"][1]["id"], "weekly")
        self.assertAlmostEqual(q_agy_buckets["windows"][1]["left_pct"], 72.53, places=2)
        self.assertIsNone(providers.quota_exhausted_reason(q_agy_buckets, now_ts=now_ts))

        # Official Claude `claude -p /usage --output-format stream-json --verbose` parser
        claude_stream = "\n".join([
            json.dumps({"type": "system", "subtype": "init"}),
            json.dumps({
                "type": "assistant",
                "timestamp": iso_at(now_ts - 5),
                "usage_report": {
                    "rate_limits": {
                        "limits": [
                            {"kind": "weekly_all", "percent": 71, "resets_at": iso_at(fut + 86400), "is_active": True},
                            {"kind": "session", "percent": 99.6, "resets_at": iso_at(fut), "is_active": True},
                        ]
                    }
                },
            }),
            json.dumps({"type": "result", "num_turns": 0, "total_cost_usd": 0}),
        ])
        q_cl_cmd = providers._parse_claude_usage_report(claude_stream, now_ts=now_ts)
        self.assertTrue(q_cl_cmd["available"])
        self.assertEqual(q_cl_cmd["windows"][0]["id"], "five_hour")
        self.assertAlmostEqual(q_cl_cmd["windows"][0]["left_pct"], 0.4, places=4)
        self.assertEqual(q_cl_cmd["windows"][1]["id"], "weekly")
        self.assertEqual(q_cl_cmd["windows"][1]["left_pct"], 29)
        self.assertIsNone(providers.quota_exhausted_reason(q_cl_cmd, now_ts=now_ts))

        # Endpoint rate-limited response sets endpoint_limited=True without fabricating %
        q_cl_lim = providers._parse_claude_usage_report(
            json.dumps({"type": "result", "result": "Usage endpoint rate limited until 3:14am"}),
            now_ts=now_ts,
        )
        self.assertFalse(q_cl_lim["available"])
        self.assertTrue(q_cl_lim.get("endpoint_limited"))

        # Count 0 MUST block with "0회 남음" (never "0%")
        q_zero_cnt = providers._parse_agy_usage_json(
            json.dumps({"groups": [{"name": "Gemini", "five_hour": {"remaining_requests": 0, "limit_requests": 50, "resets_at": fut}}]}),
            now_ts=now_ts,
        )
        reason_cnt = providers.quota_exhausted_reason(q_zero_cnt, now_ts=now_ts)
        self.assertIsNotNone(reason_cnt)
        self.assertIn("0회 남음", reason_cnt)
        self.assertNotIn("%", reason_cnt)

    # ==================== 6. P3: Special prototype-key mentions rejected in Python too ====================
    def test_p3_special_prototype_mentions_rejected_consistently(self):
        for bad in ("@constructor", "@__proto__", "@prototype", "@toString", "@GPT4", "@CodexPro", "@Codex와 @Claude"):
            with self.assertRaises(ValueError, msg=f"Python parse_ai_mentions must reject {bad}"):
                e.parse_ai_mentions(bad)
        self.assertEqual(e.parse_ai_mentions("@Codex에게"), "Codex")
        self.assertEqual(e.parse_ai_mentions("@Claude가"), "Claude")
        self.assertEqual(e.parse_ai_mentions("@Gemini한테"), "Gemini")
        self.assertIsNone(e.parse_ai_mentions("문의 user@codex.com"))


if __name__ == "__main__":
    unittest.main(verbosity=2)
