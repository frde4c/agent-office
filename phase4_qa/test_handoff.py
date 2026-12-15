"""Isolated behavioral checks. Run from repository root. No model requests."""
from pathlib import Path
import sys, tempfile, unittest, json
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine as e
import office, providers

def reply(content=None, verdict=None):
    return dict(summary="report", warnings=[],
                artifact=dict(title="essay", content=content, format="text") if content else None,
                review=dict(verdict=verdict,issues=[]) if verdict else None)

class Handoff(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for m in (patch.object(office,'DB',Path(tmp.name)/'temp.db'),
                  patch.object(providers,'run_orchestration',side_effect=AssertionError('Unexpected provider call')),
                  patch.object(providers,'run',side_effect=AssertionError('Unexpected legacy call'))):
            m.start()
            self.addCleanup(m.stop)
        office.boot()
        self.s=office.read()
        self.t=e.create(self.s,dict(title="Room",pid="inbox",flow="apply",
                     desc="STYLE_SHORT FACT_A 010-1234-5678",banned="BLOCKED"))
        self.t['sensitive']=False
        self.t['roles'].update(lead="Gemini",plan="Codex",write="Claude",review="Gemini")

    def op(self,op,**kw):
        return e.change(self.s,dict(op=op,id=self.t['id'],token=self.t['token'],**kw))

    def send(self,mode="fast",text="write",**kw):
        self.rid=self.op("chat_send",mode=mode,text=text,mask=True,**kw)["run_id"]
        self.r=e.latest_run(self.t)

    def start(self):
        return e.start_next_run_step(self.t,self.rid)

    def finish(self,attempt,payload,state="ok"):
        return e.complete_run_step(self.t,self.rid,attempt[0],state,payload)

    def test_role_payload(self):
        self.send("auto")
        for out in [reply(),reply(),reply("first"),reply(verdict="pass")]:
            a=self.start()
            self.assertIn("STYLE_SHORT FACT_A",a[2])
            self.assertNotIn("010-1234-5678",a[2])
            self.finish(a,out)
        self.assertEqual(self.r["status"],"completed")

    def test_queued_change(self):
        self.send()
        a=self.start()
        self.op("run_intervene",text="KEEP_ME_9401",kind="next")
        self.finish(a,reply("first"))
        self.assertIn("KEEP_ME_9401",self.start()[2])

    def test_cancel_before_spawn(self):
        self.send()
        self.op("run_cancel")
        self.assertIsNone(self.start())
        self.assertIsNone(e.active_run(self.t))

    def test_cancel_late_response(self):
        self.send()
        a=self.start()
        self.op("run_cancel")
        self.finish(a,reply("late"))
        self.assertIsNone(e.latest_artifact(self.t))
        self.assertEqual(self.r['status'],'cancelled')

    def test_review_version(self):
        self.send()
        self.finish(self.start(),reply("v1"))
        a=self.start()
        try:
            self.op("artifact_edit",artifact=e.latest_artifact(self.t)["id"],content="v2")
        except ValueError:
            return
        self.finish(a,reply(verdict="pass"))
        self.assertFalse(self.r["status"]=="completed" and e.latest_artifact(self.t)["content"]=="v2" and e.latest_artifact(self.t)["passed"])

    def test_review_absent(self):
        self.send()
        self.finish(self.start(),reply("v1"))
        self.finish(self.start(),reply())
        self.assertNotEqual(self.r["status"],"completed")

    def test_invalid_draft(self):
        self.send()
        self.finish(self.start(),reply("BLOCKED"))
        a=self.start()
        if a:self.finish(a,reply(verdict="pass"))
        self.assertNotEqual(self.r["status"],"completed")

    def test_empty_draft(self):
        self.send()
        self.finish(self.start(),reply())
        a=self.start()
        self.assertFalse(a and a[1]=="Gemini")

    def test_quota_waits(self):
        self.send()
        a=self.start()
        self.finish(a,"quota","quota")
        self.assertIsNone(self.start())
        self.assertEqual(self.r["status"],"quota")
        self.op("run_continue")
        self.assertEqual(self.start()[1],a[1])

    def test_single_resume(self):
        self.send("single")
        self.finish(self.start(),"quota","quota")
        try:
            self.op("run_continue")
        except ValueError:
            return
        self.assertTrue(self.start() or self.r["status"]!="paused","Continue exposed but no attempt can start")

    def test_manual_vendor_gate_worker(self):
        self.t["sensitive"]=True
        self.check_worker_blocked()

    def test_paused_agent_worker(self):
        self.s["agents"]["Claude"]["policy"]="paused"
        self.check_worker_blocked()

    def check_worker_blocked(self):
        office.write(self.s)
        params=dict(op="chat_send",id=self.t["id"],token=self.t["token"],mode="fast",text="write",mask=True)
        with patch.object(office,"Thread"), patch.object(providers,"run_orchestration",return_value=("failed","mock","")) as send:
            try:
                result=office.process(params)
                if result and result.get("run_id"):
                    office.execute_run(self.t["id"],result["run_id"])
            except ValueError:
                pass
            self.assertEqual(send.call_count,0)

    def test_reject_foreign_export(self):
        office.write(self.s)
        before=office.read()
        with self.assertRaises(ValueError):
            office.process(dict(op="restore",stamp=office.process(dict(op="stamp")),data=[{"messages":[]}]))
        self.assertEqual(before,office.read())

    def test_round_trip(self):
        self.send()
        self.finish(self.start(),reply("draft"))
        self.finish(self.start(),reply(verdict="pass"))
        office.write(self.s)
        snapshot=office.read()
        other=e.initial()
        office.process(dict(op="restore",stamp=office.process(dict(op="stamp")),data=other))
        office.process(dict(op="restore",stamp=office.process(dict(op="stamp")),undo=True))
        restored=e.find(office.read()["tasks"],self.t["id"])
        for key in ("messages","runs","artifacts","desc"):
            self.assertEqual(restored[key],e.find(snapshot["tasks"],self.t["id"])[key])

    def test_summary_only_default_pass(self):
        try:
            p=providers.parse_orchestration('Codex',json.dumps({"text":"no verdict"}))
        except ValueError:
            return
        self.assertNotEqual((p.get("review") or {}).get("verdict"),"pass")

    def test_rejected_submission_cannot_be_approved_silently(self):
        self.send()
        for out in (reply("v1"),reply(verdict="revise"),reply("v2"),reply(verdict="revise")):
            self.finish(self.start(),out)
        self.assertEqual(self.r["status"],"needs_review")
        with self.assertRaises(ValueError):
            self.op("status",status="done")

    def test_reference_scope(self):
        e.create(self.s,dict(title="Other",pid="inbox",flow="apply",desc="UNRELATED_SOURCE_901"))
        self.send("single")
        a=self.start()
        self.assertIn("FACT_A",a[2])
        self.assertNotIn("UNRELATED_SOURCE_901",a[2])

    def test_previous_draft_is_retained(self):
        self.send("single")
        self.finish(self.start(),reply("OLD_DRAFT_902"))
        self.send("single","revise existing draft")
        self.assertIn("OLD_DRAFT_902",self.start()[2])

    def test_direct_is_local(self):
        self.send("direct","@Gemini personal notes only")
        self.assertIsNone(self.rid)
        self.assertFalse(self.t["runs"])
        self.assertTrue(any("personal notes only" in m["text"] for m in self.t["messages"]))

    def test_imported_consent_is_not_trusted(self):
        self.t.update(sensitive=True,approved_vendors=["Claude","Gemini"])
        office.write(e.initial())
        office.process(dict(op="restore",data=self.s,stamp=office.process(dict(op="stamp"))))
        restored=e.find(office.read()["tasks"],self.t["id"])
        self.assertFalse(restored.get("approved_vendors"))

if __name__=="__main__":
    unittest.main(verbosity=2)
