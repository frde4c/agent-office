"""Phase 4 regression tests (tracked in tests/). Includes Codex QA scenarios + positive mock-CLI & manual Gemini checks."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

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
            "legacy_path": "",
            "channel": e.AGENT_DEFAULT_CHANNEL[ag],
            "channel_label": e.CHANNELS[e.AGENT_DEFAULT_CHANNEL[ag]]["label"],
            "model_family": e.model_family_of(ag),
            "quota_pool": e.CHANNELS[e.AGENT_DEFAULT_CHANNEL[ag]]["quota_pool"],
            "model_selection": "cli_default",
        }
        for ag in e.AI_AGENTS
    }


class Phase4RegressionTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for m in (
            patch.object(office, "DB", Path(tmp.name) / "temp.db"),
            patch.object(providers, "run_orchestration", side_effect=AssertionError("Unexpected provider call")),
            patch.object(providers, "run", side_effect=AssertionError("Unexpected legacy call")),
        ):
            m.start()
            self.addCleanup(m.stop)
        office.boot()
        self.s = office.read()
        self.t = e.create(
            self.s,
            dict(title="Room", pid="inbox", flow="apply", desc="STYLE_SHORT FACT_A 010-1234-5678", banned="BLOCKED"),
        )
        self.t["sensitive"] = False
        self.t["roles"].update(lead="Gemini", plan="Codex", write="Claude", review="Gemini")

    def op(self, op, **kw):
        return e.change(self.s, dict(op=op, id=self.t["id"], token=self.t["token"], **kw))

    def send(self, mode="fast", text="write", **kw):
        self.rid = self.op("chat_send", mode=mode, text=text, mask=True, **kw)["run_id"]
        self.r = e.latest_run(self.t)

    def start(self):
        return e.start_next_run_step(self.t, self.rid, state=self.s)

    def finish(self, attempt, payload, state="ok"):
        return e.complete_run_step(self.t, self.rid, attempt[0], state, payload)

    # --- Codex QA 20 behavioral scenarios ---
    def test_role_payload(self):
        self.send("auto")
        for out in [reply(), reply(), reply("first"), reply(verdict="pass")]:
            a = self.start()
            self.assertIn("STYLE_SHORT FACT_A", a[2])
            self.assertNotIn("010-1234-5678", a[2])
            self.finish(a, out)
        self.assertEqual(self.r["status"], "completed")

    def test_queued_change_preserved_and_undelivered_reported(self):
        self.send()
        a = self.start()
        self.op("run_intervene", text="KEEP_ME_9401", kind="next")
        self.finish(a, reply("first"))
        nxt = self.start()
        self.assertIn("KEEP_ME_9401", nxt[2])
        # Another note arriving during the final review step must be reported as undelivered when run completes
        self.op("run_intervene", text="LATE_NOTE_9402", kind="next")
        self.finish(nxt, reply(verdict="pass"))
        self.assertEqual(self.r["status"], "completed")
        self.assertTrue(any("LATE_NOTE_9402" in m["text"] and m.get("badge") == "미전달 지시" for m in self.t["messages"]))

    def test_cancel_before_spawn(self):
        self.send()
        self.op("run_cancel")
        self.assertIsNone(self.start())
        self.assertIsNone(e.active_run(self.t))
        self.assertEqual(self.r["status"], "cancelled")

    def test_cancel_late_response(self):
        self.send()
        a = self.start()
        self.op("run_cancel")
        self.finish(a, reply("late"))
        self.assertIsNone(e.latest_artifact(self.t))
        self.assertEqual(self.r["status"], "cancelled")

    def test_review_version_conflict_on_edit_and_restore(self):
        self.send()
        self.finish(self.start(), reply("v1"))
        a = self.start()
        v1_id = e.latest_artifact(self.t)["id"]
        self.op("artifact_edit", artifact=v1_id, content="v2")
        self.finish(a, reply(verdict="pass"))
        v1 = e.find(self.t["artifacts"], v1_id)
        v2 = e.latest_artifact(self.t)
        self.assertEqual(v1["review_status"], "passed")
        self.assertEqual(v2["content"], "v2")
        self.assertEqual(v2["review_status"], "unreviewed")
        self.assertFalse(v2["passed"])
        self.assertEqual(self.r["status"], "needs_review")

        # Restoring v1 creates v3 which starts unreviewed too
        v3_id = self.op("artifact_restore", artifact=v1_id)
        v3 = e.find(self.t["artifacts"], v3_id)
        self.assertEqual(v3["review_status"], "unreviewed")
        self.assertFalse(v3["passed"])

    def test_review_absent_does_not_pass(self):
        self.send()
        self.finish(self.start(), reply("v1"))
        self.finish(self.start(), reply())
        self.assertEqual(self.r["status"], "unknown")

    def test_invalid_draft_cannot_pass_even_if_ai_passes(self):
        self.send()
        self.finish(self.start(), reply("BLOCKED"))
        a = self.start()
        if a:
            self.finish(a, reply(verdict="pass"))
        self.assertNotEqual(self.r["status"], "completed")
        self.assertFalse(e.latest_artifact(self.t)["passed"])

    def test_empty_draft_does_not_invoke_reviewer(self):
        self.send()
        self.finish(self.start(), reply())
        a = self.start()
        self.assertIsNone(a)
        self.assertEqual(self.r["status"], "unknown")

    def test_quota_waits_and_resumes_same_step(self):
        self.send()
        a = self.start()
        self.finish(a, "quota", "quota")
        self.assertIsNone(self.start())
        self.assertEqual(self.r["status"], "quota")
        self.op("run_continue")
        self.assertEqual(self.start()[1], a[1])

    def test_single_budget_exhausted_blocks_resume(self):
        # Single mode (max_calls=1): once 1 call used, run_continue MUST raise ValueError
        self.send("single")
        self.finish(self.start(), "quota", "quota")
        with self.assertRaises(ValueError):
            self.op("run_continue")

    def test_summary_only_default_pass_blocked(self):
        p = providers.parse_orchestration("Codex", json.dumps({"text": "no verdict"}))
        self.assertIsNone(p.get("review"))
        with self.assertRaises(ValueError):
            providers.parse_orchestration("Codex", json.dumps({"summary": "ok", "artifact": None, "review": {"verdict": "maybe"}, "warnings": []}))

    def test_rejected_submission_blocks_silent_done_and_allows_explicit_skip(self):
        self.send()
        for out in (reply("v1"), reply(verdict="revise"), reply("v2"), reply(verdict="revise")):
            self.finish(self.start(), out)
        self.assertEqual(self.r["status"], "needs_review")
        with self.assertRaises(ValueError):
            self.op("status", status="done")
        # Explicit skip_review requires non-empty reason and NEVER marks artifact as review-passed
        self.op("status", status="done", skip_review=True, skip_review_reason="사용자 직접 최종 확인 완료")
        self.assertEqual(self.t["status"], "done")
        self.assertEqual(e.latest_artifact(self.t)["review_status"], "rejected")
        self.assertFalse(e.latest_artifact(self.t)["passed"])

    def test_imported_consent_is_not_trusted(self):
        self.t.update(sensitive=True, approved_vendors=["Claude", "Gemini"], vendor_consents={"Claude": {"allow_unmasked": True}})
        office.write(e.initial())
        office.process(dict(op="restore", data=self.s, stamp=office.process(dict(op="stamp"))))
        restored = e.find(office.read()["tasks"], self.t["id"])
        self.assertFalse(restored.get("approved_vendors"))
        self.assertFalse(restored.get("vendor_consents"))

    # --- Server-side gates: both BLOCKING and POSITIVE mock-CLI execution ---
    def test_sensitive_consent_scope_and_positive_mock_worker_execution(self):
        self.t["sensitive"] = True
        office.write(self.s)

        # 1) Unapproved sensitive room is blocked BEFORE any provider call or attempt count
        with patch.object(office, "Thread"), patch.object(providers, "details", return_value=ready_providers()), patch.object(
            providers, "run_orchestration", side_effect=[("ok", reply("draft v1"), ""), ("ok", reply(verdict="pass"), "")]
        ) as mock_run:
            with self.assertRaises(ValueError):
                office.process(dict(op="chat_send", id=self.t["id"], token=self.t["token"], mode="fast", text="write", mask=True))
            self.assertEqual(mock_run.call_count, 0)

            # 2) Explicitly approving vendors (masked scope) allows normal E2E mock execution!
            cur = e.find(office.read()["tasks"], self.t["id"])
            res = office.process(dict(op="chat_send", id=cur["id"], token=cur["token"], mode="fast", text="write", mask=True, approve_vendors=["Claude", "Gemini"]))
            office.execute_run(cur["id"], res["run_id"])
            self.assertEqual(mock_run.call_count, 2)
            done_room = e.find(office.read()["tasks"], cur["id"])
            self.assertEqual(e.latest_run(done_room)["status"], "completed")
            self.assertTrue(e.latest_artifact(done_room)["passed"])
            self.assertEqual(e.latest_artifact(done_room)["review_status"], "passed")

            # 3) Scope escalation: previously approved mask=True -> mask=False must require re-approval!
            with self.assertRaises(ValueError):
                office.process(dict(op="chat_send", id=done_room["id"], token=done_room["token"], mode="single", text="@Claude raw", mask=False))

    def test_agent_policy_critical_only_paused_and_missing_cli_preflight(self):
        # Paused agent blocked with 0 CLI calls & 0 attempts
        self.s["agents"]["Claude"]["policy"] = "paused"
        office.write(self.s)
        with patch.object(office, "Thread"), patch.object(providers, "details", return_value=ready_providers()), patch.object(
            providers, "run_orchestration"
        ) as mock_run:
            with self.assertRaises(ValueError):
                office.process(dict(op="chat_send", id=self.t["id"], token=self.t["token"], mode="fast", text="write", mask=True))
            self.assertEqual(mock_run.call_count, 0)
            self.assertFalse([h for h in e.find(office.read()["tasks"], self.t["id"])["history"] if h["kind"] == "attempt"])

        # critical_only blocks medium importance, allows high importance
        self.s["agents"]["Claude"]["policy"] = "critical_only"
        office.write(self.s)
        with patch.object(office, "Thread"), patch.object(providers, "details", return_value=ready_providers()):
            with self.assertRaises(ValueError):
                office.process(dict(op="chat_send", id=self.t["id"], token=self.t["token"], mode="single", text="@Claude draft", importance="medium", mask=True))
            cur = e.find(office.read()["tasks"], self.t["id"])
            res = office.process(dict(op="chat_send", id=cur["id"], token=cur["token"], mode="single", text="@Claude draft", importance="high", mask=True))
            self.assertTrue(res["run_id"])

        # Missing Gemini agy CLI blocks fast(Claude -> Gemini) upfront so Claude isn't wasted!
        prov_no_agy = ready_providers()
        prov_no_agy["Gemini"]["detected"] = False
        prov_no_agy["Gemini"]["legacy_path"] = r"C:\npm\gemini.cmd"
        self.s["agents"]["Claude"]["policy"] = "normal"
        self.t["runs"] = []
        office.write(self.s)
        with patch.object(office, "Thread"), patch.object(providers, "details", return_value=prov_no_agy), patch.object(
            providers, "run_orchestration"
        ) as mock_run:
            with self.assertRaises(ValueError) as ctx:
                office.process(dict(op="chat_send", id=self.t["id"], token=self.t["token"], mode="fast", text="write", mask=True))
            self.assertIn("agy", str(ctx.exception))
            self.assertEqual(mock_run.call_count, 0)

    def test_manual_gemini_app_handoff_provenance_quota_isolation_and_review_gate(self):
        # 1) Reference save does NOT add writers or Antigravity attempt counts
        ref = self.op(
            "manual_external_save",
            channel="gemini_app_manual",
            usage_kind="reference",
            title="기업 공고 조사",
            content="공고 핵심 요구사항 정리",
            confirmed_user_report=True,
        )
        self.assertEqual(ref["kind"], "reference")
        self.assertEqual(len(self.t["artifacts"]), 0)
        self.assertEqual(len([h for h in self.t["history"] if h["kind"] == "attempt"]), 0)

        # 2) Artifact save records channel=gemini_app_manual, user_reported, 0 Antigravity attempts
        res = self.op(
            "manual_external_save",
            channel="gemini_app_manual",
            usage_kind="artifact",
            title="지원동기 초안",
            content="Gemini 일반 앱에서 작성한 지원동기 본문",
            confirmed_user_report=True,
        )
        art = e.find(self.t["artifacts"], res["artifact_id"])
        self.assertEqual(art["channel"], "gemini_app_manual")
        self.assertEqual(art["model_family"], "google_gemini")
        self.assertEqual(art["quota_pool"], "google_ai_pro_gemini_app")
        self.assertEqual(art["source_claim"], "user_reported")
        self.assertIn("gemini_app_manual", art["writers"])
        self.assertEqual(art["review_status"], "unreviewed")
        self.assertFalse(art["passed"])
        self.assertEqual(len([h for h in self.t["history"] if h["kind"] == "attempt"]), 0)

        # 3) Same Gemini family (Antigravity CLI) CANNOT review manual Gemini draft!
        self.t["roles"].update(write="직접", review="Gemini")
        with self.assertRaises(ValueError):
            self.op("chat_send", mode="fast", text="검수해줘", mask=True)

        # 4) Cross-family reviewer (Claude or Codex) CAN review manual Gemini draft!
        self.t["roles"].update(write="직접", review="Claude")
        run_res = self.op("chat_send", mode="fast", text="검수해줘", mask=True)
        self.assertTrue(run_res["run_id"])

    def test_rename_room_preserves_artifacts_and_runs(self):
        self.send("single")
        self.finish(self.start(), reply("보존될 본문"))
        self.op("rename", title="새 방 이름")
        self.assertEqual(self.t["title"], "새 방 이름")
        self.assertEqual(e.latest_artifact(self.t)["content"], "보존될 본문")
        self.assertEqual(len(self.t["runs"]), 1)

    def test_providers_cancel_before_spawn_race(self):
        key = "race-cancel-key-1"
        providers.cancel(key)
        with patch.object(providers, "discover", return_value={"Codex": "C:\\mock\\codex.exe"}), patch.object(
            providers.subprocess, "Popen", side_effect=AssertionError("Should not spawn already-cancelled key")
        ):
            st, msg, _ = providers._exec_cli("Codex", "hello", providers.ORCH_SCHEMA, cancel_key=key)
            self.assertEqual(st, "cancelled")


if __name__ == "__main__":
    unittest.main(verbosity=2)
