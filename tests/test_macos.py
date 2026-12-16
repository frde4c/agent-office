"""실제 로그인이나 GUI 없이 macOS 시작 경로와 CLI 연동을 확인합니다."""
from http.client import HTTPConnection
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.parse import urlsplit

import desktop
import office
import providers


@patch.object(sys, "platform", "darwin")
class MacDesktopTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.enterContext(patch.object(Path, "home", return_value=self.home))
        self.enterContext(patch.dict(os.environ))
        os.environ.pop("AGENT_OFFICE_HOME", None)

    def test_workspace_outside_bundle_and_explicit_override(self):
        with patch.object(sys, "frozen", True, create=True):
            self.assertEqual(office.workspace_dir(), self.home / "Library/Application Support/Agent Office")
            os.environ["AGENT_OFFICE_HOME"] = str(self.home / "custom")
            self.assertEqual(office.workspace_dir(), self.home / "custom")

    def test_desktop_session_and_minimize(self):
        minimize = Mock()

        def show(url, requested):
            self.assertIsNone(requested)
            address = urlsplit(url)
            office.on_minimize = minimize
            self.assertTrue(office.process({"op": "state"})["desktop"])
            conn = HTTPConnection(address.netloc, timeout=3)
            try:
                conn.request("GET", "/")
                self.assertEqual(conn.getresponse().status, 404)
                conn.request("GET", address.path)
                self.assertIn(office.NONCE.encode(), conn.getresponse().read())
                headers = {"Origin": "http://" + address.netloc}
                conn.request("POST", "/action", '{"op":"minimize"}', headers)
                self.assertEqual(conn.getresponse().status, 403)
                minimize.assert_not_called()
                headers["X-Office"] = office.NONCE
                conn.request("POST", "/action", '{"op":"minimize"}', headers)
                self.assertEqual(conn.getresponse().status, 200)
                minimize.assert_called_once_with()
            finally:
                conn.close()

        with (patch.object(office, "DB", self.home / "test.db"),
              patch.object(providers, "refresh_auth_async"),
              patch.object(providers, "refresh_quota_async"),
              patch.object(desktop, "show", show)):
            desktop.run()
            self.assertFalse(office.process({"op": "state"})["desktop"])
            with self.assertRaises(ValueError):
                office.process({"op": "minimize"})

    @unittest.skipUnless(os.name == "posix", "POSIX 실행 파일 필요")
    def test_finder_path_and_terminal_login(self):
        local = self.home / ".local/bin"
        local.mkdir(parents=True)
        cli = local / "claude"
        cli.write_text('#!/bin/sh\nprintf "%s\\n" "$@" "$TEST_API_KEY"\n')
        cli.chmod(0o700)
        os.environ.update(PATH="/usr/bin:/bin", TEST_API_KEY="hidden")
        self.assertEqual(providers.discover()["Claude"], str(cli))
        custom = self.home / "사용자 '설치' 경로"
        custom.mkdir()
        cli = cli.rename(custom / "claude")
        os.environ["PATH"] += os.pathsep + str(custom)
        with patch.object(subprocess, "run") as launch:
            providers.launch_login("Claude")
        args = launch.call_args.args[0]
        self.assertEqual(args[:3], ["/usr/bin/open", "-a", "Terminal"])
        script = Path(args[3])
        self.addCleanup(script.unlink, missing_ok=True)
        self.assertNotIn("hidden", script.read_text())
        output = subprocess.check_output([str(script)], text=True)
        self.assertEqual(output, "auth\nlogin\n\n")
        self.assertFalse(script.exists())
