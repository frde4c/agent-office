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


if __name__ == "__main__":
    unittest.main()
