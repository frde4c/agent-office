import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import engine as e
import office
import providers


class OfficeTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        db = patch.object(office, "DB", Path(temp.name, "test.db"))
        db.start()
        self.addCleanup(db.stop)
        office.boot()
        self.s = office.read()
        self.t = e.create(self.s, dict(pid="inbox", title="예시", flow="write"))

    def op(self, op, **kwargs):
        return e.change(self.s, dict(id=self.t["id"], op=op, token=self.t["token"], **kwargs))

    def launch(self, agent):
        args = dict(agent=agent, instruction="테스트")
        text = self.op("preview", **args)
        return self.op("run", confirm=hashlib.sha256(text.encode()).hexdigest(), **args)[1]

    def test_manual_hold_done_clean(self):
        self.t = e.create(self.s, dict(pid="job", title="재직증명서 발급", flow="manual"))
        for status in ("doing", "hold", "doing", "done"):
            self.op("status", status=status)
        e.change(self.s, {"op":"clear"})
        office.write(self.s)
        tasks=office.read()["tasks"]
        self.assertEqual(len(tasks), 2)
        self.assertIn(self.t, tasks)
        self.assertFalse(any(t["sample"] for t in tasks))
        self.assertEqual(e.find(self.s["projects"], "job")["name"], "취업 준비")

    def test_input_hash(self):
        with self.assertRaises(ValueError):
            self.op("run", agent="Claude", instruction="modified", confirm="no")

    def test_late_response_cannot_approve(self):
        self.op("save", step=0, text="first")
        a = self.launch("Gemini")
        self.op("save", step=0, text="new")
        e.finish(self.t, a, "ok", "previous version", True)
        self.assertEqual(e.active(self.t)[0]["text"], "new")
        self.assertEqual(self.t["history"][-1]["kind"], "stale")
        with self.assertRaises(ValueError):
            self.op("status", status="done")

    def test_limits_and_rejection(self):
        self.t.update(limit=8, banned="부적절,제외")
        self.op("save", step=0, text="부적절한 문장 길이 초과")
        self.assertEqual(len(e.active(self.t)[0]["errors"]), 2)
        self.op("save", step=0, text="good")
        self.op("save", step=1, text="no", passed=False)
        self.assertEqual(self.t["pos"], 0)
        self.op("save", step=0, text="edited")
        self.op("save", step=1, text="ok", passed=True)
        self.op("status", status="done")
        self.assertEqual(self.t["status"], "done")
        self.op("edit", flow="write", pid="inbox", title="변경")
        self.assertFalse(e.active(self.t))

    def test_quota_and_interruption(self):
        e.finish(self.t,self.launch("Claude"),"ok","test draft",True)
        with self.assertRaises(ValueError):
            self.launch("Claude")
        e.finish(self.t,self.launch("Gemini"),"quota","한도 초과",False)
        self.assertEqual(self.t["status"], "quota")
        self.launch("Gemini")
        office.write(self.s)
        office.boot()
        t=office.read()["tasks"][0]
        self.assertEqual((t["status"], t["pos"]), ("unknown",1))
        self.assertIsNone(e.pending(t))
        self.assertEqual(len(e.active(t)),1)

    def test_restore_and_undo(self):
        before=office.process({"op":"state"})
        self.assertRaises(ValueError,office.process,dict(op="restore", stamp=before["stamp"],data={}))
        office.process(dict(op="restore", stamp=before["stamp"],data=self.s))
        self.assertEqual(len(office.read()["tasks"]), 6)
        office.process(dict(op="restore", stamp=office.process({"op":"stamp"}),undo=True))
        self.assertEqual(len(office.read()["tasks"]), 5)

    def test_code_copy(self):
        self.t=e.create(self.s,dict(pid="inbox", title="코드", flow="code",
                                    filename="a.py", source="a = 1"))
        self.op("save",step=0,text="a =")
        self.assertEqual(self.t["pos"],0)
        self.op("save",step=0,text="a = 2")
        out=e.active(self.t)[0]
        self.assertIn("+a = 2", self.op("diff",output=out["id"]))
        self.assertEqual(self.t["source"],"a = 1")
        self.assertEqual(self.t["pos"],1)

    def test_formats(self):
        val={"text":"결과","passed":True}
        for who in providers.TOOLS:
            data=val if who=="Codex" else {"structured_output":val}
            self.assertEqual(providers.parse(who,json.dumps(data)),("결과",True))
            self.assertRaises((ValueError,KeyError),providers.parse,who,'{}')
        # v2 structured orchestration parser
        orch = {"summary": "초안 작성 완료", "artifact": {"title": "지원동기", "format": "markdown", "content": "본문"}, "review": None, "warnings": []}
        parsed = providers.parse_orchestration("Claude", json.dumps({"structured_output": orch}))
        self.assertEqual(parsed["summary"], "초안 작성 완료")
        self.assertEqual(parsed["artifact"]["content"], "본문")

    def test_mask_and_preview(self):
        self.t["desc"]="010-1234-5678 test@example.com 999999-1234567"
        args=dict(agent="Claude", instruction="요약")
        preview=self.op("preview", **args)
        for s in self.t["desc"].split():
            self.assertNotIn(s,preview)
        digest=hashlib.sha256(preview.encode()).hexdigest()
        self.assertRaises(ValueError,self.op,"run",mask=False,confirm=digest,**args)
        self.assertEqual(self.op("run",confirm=digest,**args)[-1],preview)

    def test_compare_versions(self):
        self.op("save",step=0,text="처음\n앞\n뒤")
        self.op("save",step=0,text="교체\n앞\n마지막")
        diff=self.op("compare",output=e.active(self.t)[0]["id"])
        self.assertEqual("".join(r["new"] for r in diff["chunks"]),"교체\n앞\n마지막")
        self.assertEqual("".join(r["old"] for r in diff["chunks"]),"처음\n앞\n뒤")

    def test_single_writer(self):
        with office.workspace_lock():
            with self.assertRaises(RuntimeError):
                with office.workspace_lock():
                    self.fail("Second writer should not acquire the lock")
        with office.workspace_lock():
            self.assertTrue(office.read())

    def test_star_next_duplicate_archive_restore(self):
        self.op("save", step=0, text="초안 본문")
        self.op("star", star=True)
        self.assertTrue(self.t["star"])
        self.assertEqual(len(e.active(self.t)), 1)
        self.op("next", next="문장 검토 요청")
        self.assertEqual(self.t["next"], "문장 검토 요청")
        self.assertEqual(len(e.active(self.t)), 1)

        clone_id = e.change(self.s, dict(op="duplicate", id=self.t["id"]))
        clone = e.find(self.s["tasks"], clone_id)
        self.assertTrue(clone["title"].endswith("(복사본)"))
        self.assertEqual(clone["pos"], 0)
        self.assertFalse(clone["star"])
        self.assertFalse(clone["archived"])

        self.op("archive", archived=True)
        self.assertTrue(self.t["archived"])
        self.op("archive", archived=False)
        self.assertFalse(self.t["archived"])

        # Bulk archive completed tasks
        manual_task = e.create(self.s, dict(pid="inbox", title="완료 테스트", flow="manual"))
        e.change(self.s, dict(op="status", id=manual_task["id"], token=manual_task["token"], status="done"))
        archived_count = e.change(self.s, dict(op="archive_done"))
        self.assertGreaterEqual(archived_count, 1)
        self.assertTrue(manual_task["archived"])

    def test_project_and_flow_crud(self):
        fid = e.change(self.s, dict(
            op="flow",
            name="커스텀 개발",
            steps=[
                ["요구사항 분석", "Codex", "plan", "핵심 제약과 예외 조건 분리"],
                ["구현", "Codex", "write", "테스트 가능한 단위로 작성"],
                ["코드 리뷰", "Claude", "review", "버그와 보안 위험 점검"],
            ],
        ))
        # Edit existing flow in-place
        e.change(self.s, dict(
            op="flow",
            id=fid,
            name="커스텀 개발 v2",
            steps=[
                ["요구사항 분석", "Gemini", "plan", "변경된 지시사항"],
                ["구현", "Codex", "write"],
            ],
        ))
        flow = e.find(self.s["flows"], fid)
        self.assertEqual(flow["name"], "커스텀 개발 v2")
        self.assertEqual(len(flow["steps"]), 2)
        self.assertEqual(flow["steps"][0][3], "변경된 지시사항")

        # Step instruction included in prompt
        task = e.create(self.s, dict(pid="inbox", title="기능 개발", flow=fid))
        preview = e.change(self.s, dict(op="preview", id=task["id"], token=task["token"], agent="Gemini", instruction="추가"))
        self.assertIn("변경된 지시사항", preview)

        # Cannot delete flow in use
        with self.assertRaises(ValueError):
            e.change(self.s, dict(op="delete_flow", id=fid))
        e.change(self.s, dict(op="delete", id=task["id"], token=task["token"]))
        e.change(self.s, dict(op="delete_flow", id=fid))
        with self.assertRaises(ValueError):
            e.find(self.s["flows"], fid)

        # Cannot delete manual flow
        with self.assertRaises(ValueError):
            e.change(self.s, dict(op="delete_flow", id="manual"))

        # Project delete reassigns tasks safely to inbox
        pid = e.change(self.s, dict(op="project", name="임시 프로젝트", color=2))
        ptask = e.create(self.s, dict(pid=pid, title="이동 대상", flow="manual"))
        e.change(self.s, dict(op="delete_project", id=pid))
        self.assertEqual(ptask["pid"], "inbox")
        with self.assertRaises(ValueError):
            e.change(self.s, dict(op="delete_project", id="inbox"))

    def test_step_agent_reassign(self):
        self.op("step_agent", step=0, agent="Gemini")
        self.assertEqual(self.t["steps"][0][1], "Gemini")
        self.op("save", step=0, text="작성 완료")
        with self.assertRaises(ValueError):
            self.op("step_agent", step=0, agent="Codex")
        self.op("step_agent", step=1, agent="Codex")
        self.assertEqual(self.t["steps"][1][1], "Codex")

    def test_agent_config_and_priority(self):
        agents = e.ensure_agents(self.s)
        self.assertIn("시스템 설계", agents["Codex"]["roles"])
        self.assertIn("자기소개서", agents["Claude"]["roles"])
        self.assertIn("UI/UX 설계", agents["Gemini"]["roles"])
        self.assertFalse(agents["Codex"]["login_checked"])

        e.change(self.s, dict(op="agent_config", agent="Gemini", status="conserve", policy="critical_only", login_checked=True, priority=1, roles=["자료 조사", "교차 검증"], note="저녁 우선"))
        self.assertEqual(self.s["agents"]["Gemini"]["status"], "conserve")
        self.assertEqual(self.s["agents"]["Gemini"]["policy"], "critical_only")
        self.assertTrue(self.s["agents"]["Gemini"]["login_checked"])
        self.assertEqual(self.s["agents"]["Gemini"]["priority"], 1)
        self.assertEqual(self.s["agents"]["Gemini"]["roles"], ["자료 조사", "교차 검증"])

    def test_prefs_persistence_and_legacy_backup_compat(self):
        stamp_before = office.process({"op": "stamp"})
        saved = office.process({"op": "prefs", "prefs": {"theme": "dark", "sidebar_collapsed": True, "last_page": "today"}})
        self.assertEqual(saved["theme"], "dark")
        self.assertTrue(saved["sidebar_collapsed"])
        self.assertEqual(saved["last_page"], "today")
        # Prefs must not alter workspace data stamp
        self.assertEqual(office.process({"op": "stamp"}), stamp_before)

        # Legacy v1 backup without 'agents' or 'archived' must restore cleanly
        legacy = office.read()
        legacy.pop("agents", None)
        for task in legacy["tasks"]:
            task.pop("archived", None)
        office.process({"op": "restore", "stamp": stamp_before, "data": legacy})
        state = office.process({"op": "state"})
        self.assertIn("Codex", state["data"]["agents"])
        self.assertTrue(all(t.get("archived") is False for t in state["data"]["tasks"]))
        self.assertTrue(state["has_undo"])

    def test_provider_error_classification(self):
        self.assertEqual(providers._classify_failure(1, "Error 429 rate limit exceeded")[0], "quota")
        st, msg = providers._classify_failure(1, "401 Unauthorized: please login")
        self.assertEqual(st, "failed")
        self.assertIn("로그인", msg)
        st, msg = providers._classify_failure(1, "ECONNREFUSED network error")
        self.assertEqual(st, "failed")
        self.assertIn("네트워크", msg)

    def test_provider_auth_parsing(self):
        self.assertEqual(providers._parse_codex_auth(0, "Logged in using ChatGPT")["state"], "logged_in")
        self.assertEqual(providers._parse_codex_auth(1, "Not logged in")["state"], "logged_out")
        self.assertEqual(providers._parse_claude_auth(0, '{"loggedIn": true, "authMethod": "claude.ai"}')["state"], "logged_in")
        self.assertEqual(providers._parse_claude_auth(1, '{"loggedIn": false, "authMethod": "none"}')["state"], "logged_out")
        with patch.object(providers, "detect_legacy_gemini", return_value=r"C:\npm\gemini.cmd"):
            st = providers.check_auth("Gemini", path="")
            self.assertEqual(st["state"], "deprecated")
            self.assertIn("agy", st["label"])

    def test_independent_review_preserved_after_human_edit(self):
        # Codex-caught loophole: Claude writes -> human edits -> Claude MUST still be blocked as reviewer!
        e.finish(self.t, self.launch("Claude"), "ok", "클로드 초안 본문", True)
        self.op("save", step=0, text="사용자가 일부 문장만 직접 수정한 본문")
        out = e.active(self.t, 0)[0]
        self.assertEqual(out["who"], "직접")
        self.assertIn("Claude", out["contributors"])
        with self.assertRaises(ValueError):
            self.op("preview", agent="Claude", instruction="검수")
        # Independent AI (Gemini) is allowed
        preview = self.op("preview", agent="Gemini", instruction="검수")
        self.assertIn("사용자가 일부 문장만 직접 수정한 본문", preview)

    def test_v2_chat_orchestration_and_sixth_call_completion(self):
        # Level 3 auto mode: plan(1) -> analysis(2) -> write(3) -> review revise(4) -> revise(5) -> re-review pass(6)
        self.op("room_roles", roles={"lead": "Gemini", "plan": "Codex", "write": "Claude", "review": "Gemini"})
        res = self.op("chat_send", text="지원동기 작성하고 검수해줘", mode="auto", importance="high", mask=True)
        rid = res["run_id"]
        self.assertTrue(rid)

        # Step 1: lead (Gemini)
        aid, ag, _ = e.start_next_run_step(self.t, rid)
        self.assertEqual(ag, "Gemini")
        d = e.complete_run_step(self.t, rid, aid, "ok", {"summary": "계획 수립 완료", "artifact": None, "review": None, "warnings": []})
        self.assertTrue(d["next"])

        # Step 2: plan (Codex)
        aid, ag, _ = e.start_next_run_step(self.t, rid)
        self.assertEqual(ag, "Codex")
        d = e.complete_run_step(self.t, rid, aid, "ok", {"summary": "핵심 역량 3건 분석", "artifact": None, "review": None, "warnings": []})
        self.assertTrue(d["next"])

        # Step 3: write (Claude)
        aid, ag, _ = e.start_next_run_step(self.t, rid)
        self.assertEqual(ag, "Claude")
        d = e.complete_run_step(self.t, rid, aid, "ok", {"summary": "초안 작성", "artifact": {"title": "지원동기", "format": "markdown", "content": "초안 v1"}, "review": None, "warnings": []})
        self.assertTrue(d["next"])
        art1 = self.t["artifacts"][-1]
        self.assertEqual(art1["writers"], ["Claude"])
        self.assertEqual(set(art1["evidence_providers"]), {"Gemini", "Codex"})

        # Step 4: review (Gemini) -> revise -> schedules steps 5 & 6 (call budget 4 + 2 <= 6)
        aid, ag, _ = e.start_next_run_step(self.t, rid)
        self.assertEqual(ag, "Gemini")
        d = e.complete_run_step(self.t, rid, aid, "ok", {"summary": "보완 필요", "artifact": None, "review": {"verdict": "revise", "issues": [{"severity": "major", "reason": "수치 근거 부족", "suggestion": "원문 수치만 사용"}]}, "warnings": []})
        self.assertTrue(d["next"])
        # Evidence overlap note should be visible in Gemini's review message
        self.assertIn("계획/분석에 참여", self.t["messages"][-1]["text"])

        # Step 5: revise write (Claude)
        aid, ag, _ = e.start_next_run_step(self.t, rid)
        self.assertEqual(ag, "Claude")
        d = e.complete_run_step(self.t, rid, aid, "ok", {"summary": "수정본 v2", "artifact": {"title": "지원동기", "format": "markdown", "content": "수정본 v2"}, "review": None, "warnings": []})
        self.assertTrue(d["next"])

        # Step 6 (6th call): re-review pass -> MUST end as 'completed', NOT 'paused'!
        aid, ag, _ = e.start_next_run_step(self.t, rid)
        self.assertEqual(ag, "Gemini")
        d = e.complete_run_step(self.t, rid, aid, "ok", {"summary": "최종 통과", "artifact": None, "review": {"verdict": "pass", "issues": []}, "warnings": []})
        self.assertFalse(d["next"])
        run = e.find(self.t["runs"], rid)
        self.assertEqual(run["calls"], 6)
        self.assertEqual(run["status"], "completed")
        self.assertEqual(self.t["status"], "review")

    def test_v2_intervention_cancel_and_artifact_restore(self):
        res = self.op("chat_send", text="초안 작성해줘", mode="fast", mask=True)
        rid = res["run_id"]
        aid, ag, _ = e.start_next_run_step(self.t, rid)
        # Queue 'next' intervention
        self.op("run_intervene", text="두괄식으로 써줘", kind="next")
        # Immediate intervention cancels WITHOUT auto-restarting
        imm = self.op("run_intervene", text="공정 개선 중심으로 변경", kind="immediate")
        self.assertEqual(imm["action"], "immediate")
        d = e.complete_run_step(self.t, rid, aid, "cancelled", "취소됨")
        self.assertFalse(d["next"])
        self.assertEqual(e.find(self.t["runs"], rid)["status"], "cancelled")

        # Artifact edit preserves writers + artifact restore creates new version
        self.t["artifacts"].append(dict(
            id="art1", at=e.now(), title="문서", format="markdown", content="첫 버전",
            version=1, who="Claude", writers=["Claude"], evidence_providers=[], contributors=["Claude"],
            run_id=rid, step_label="작성", passed=True, errors=[], digest="abc",
        ))
        self.t["version"] = 1
        a2_id = self.op("artifact_edit", artifact="art1", content="사용자 수정본")
        a2 = e.find(self.t["artifacts"], a2_id)
        self.assertEqual(a2["version"], 2)
        self.assertEqual(a2["who"], "직접")
        self.assertIn("Claude", a2["writers"])
        diff = self.op("artifact_compare", artifact=a2_id)
        self.assertEqual((diff["before"], diff["after"]), (1, 2))
        a3_id = self.op("artifact_restore", artifact="art1")
        a3 = e.find(self.t["artifacts"], a3_id)
        self.assertEqual(a3["version"], 3)
        self.assertEqual(a3["content"], "첫 버전")
        self.assertIn("Claude", a3["writers"])

    def test_v2_crash_recovery_and_snapshot(self):
        res = self.op("chat_send", text="테스트", mode="fast")
        rid = res["run_id"]
        e.start_next_run_step(self.t, rid)
        office.write(self.s)
        office.boot()
        recovered = e.find(office.read()["tasks"], self.t["id"])
        self.assertEqual(recovered["status"], "unknown")
        self.assertEqual(e.find(recovered["runs"], rid)["status"], "unknown")
        self.assertIsNone(e.active_run(recovered))

    def test_channel_quota_pool_and_same_family_review_block(self):
        # 4 execution channels defined cleanly with separated quota pools
        self.assertEqual(set(e.CHANNELS.keys()), {"codex_cli", "claude_cli", "antigravity_cli", "gemini_app_manual"})
        self.assertNotEqual(
            e.CHANNELS["antigravity_cli"]["quota_pool"],
            e.CHANNELS["gemini_app_manual"]["quota_pool"],
        )
        # Same model family (google_gemini) cannot bypass independent review across separated quota pools
        with self.assertRaises(ValueError):
            e.check_independent_reviewer("Gemini", ["gemini_app_manual"])
        with self.assertRaises(ValueError):
            e.check_independent_reviewer("antigravity_cli", ["gemini_app_manual"])
        # Cross-family reviewer is allowed
        e.check_independent_reviewer("Claude", ["gemini_app_manual"])
        e.check_independent_reviewer("Codex", ["antigravity_cli"])

    def test_no_art_references_remaining(self):
        root = Path(__file__).resolve().parent.parent
        self.assertFalse((root / "web" / "art.js").exists())
        for rel in ("web/index.html", "web/app.js", "desktop.py", "build-desktop.cmd", "AgentOffice.spec"):
            text = (root / rel).read_text(encoding="utf-8")
            self.assertNotIn("art.js", text, f"Leftover art.js reference in {rel}")
            self.assertNotIn("artwork(", text, f"Leftover artwork() reference in {rel}")


if __name__ == "__main__":
    unittest.main()
