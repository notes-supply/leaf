"""Exercise the ship lock and exact head with an in-memory GitHub host."""
import contextlib
import fcntl
import io
import json
from pathlib import Path
import runpy
import tempfile
import unittest
from unittest.mock import patch


class Ship(unittest.TestCase):
    def setUp(self):
        self.head = "a" * 40
        self.request = {
            "baseRefName": "main", "headRefOid": self.head, "state": "OPEN", "isDraft": False,
            "reviewDecision": None, "commits": {"nodes": [{"commit": {"oid": self.head, "statusCheckRollup": None}}]},
            "reviewThreads": {"nodes": [], "pageInfo": {"hasNextPage": False}},
        }
        self.common = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(contextlib.redirect_stdout(io.StringIO()))
        self.ship = runpy.run_path(str(Path(__file__).parents[1] / "scripts/leaf-ship.py"))["ship"]
        self.checks = []
        self.releases = []
        self.merges = []
        self.delays = 0

        def api(path, *args):
            if path.startswith("actions/"):
                return {"workflow_runs": self.releases.pop(0) if self.releases else []}
            self.assertEqual(path, "pulls/1/merge")
            self.assertIn("sha=" + self.head, args)
            self.merges.append(path)
            return {"merged": True, "sha": "b" * 40}

        def run(*cmd):
            if cmd[:2] == ("git", "rev-parse"):
                return str(self.common)
            if cmd[:2] == ("git", "ls-remote"):
                return "d" * 40 + " refs/heads/main"
            self.assertEqual(cmd[:3], ("gh", "api", "graphql"))
            state = self.checks.pop(0) if self.checks else "SUCCESS"
            if state == "MOVED":
                self.request["headRefOid"] = "e" * 40
                state = "SUCCESS"
            ci = {"name": "ci", "conclusion": state}
            commit = self.request["commits"]["nodes"][0]["commit"]
            commit["statusCheckRollup"] = {
                "state": "SUCCESS" if state == "AWAITING_CI" else state,
                "contexts": {"nodes": [] if state == "AWAITING_CI" else [ci]},
            }
            response = self.request.copy()
            if "reviews=false" in cmd:
                del response["reviewThreads"]
            return json.dumps({"data": {"repository": {"pullRequest": response}}})

        def delay(_):
            with (self.common / "leaf-ship.lock").open("a") as f:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.delays += 1
            self.assertLess(self.delays, 5)

        self.enterContext(patch.dict(self.ship.__globals__, {
            "run": run, "notice": lambda: "",
            "api": api, "rollout": lambda sha: None,
        }))
        self.enterContext(patch("time.sleep", delay))
        self.enterContext(patch("subprocess.run"))

    def test_waits_outside_the_lock_for_ci_and_a_manual_release_then_merges_once(self):
        self.checks = ["PENDING", "AWAITING_CI"]
        self.releases = [[{"status": "completed"}, {"id": 5, "status": "in_progress"}]]
        self.ship(1, self.head)
        self.assertEqual((self.delays, len(self.merges)), (3, 1))

    def test_a_failure_under_the_lock_stops_the_merge(self):
        self.checks = ["SUCCESS", "FAILURE"]
        with self.assertRaises(SystemExit):
            self.ship(1, self.head)
        self.assertFalse(self.merges)

    def test_a_finding_after_waiting_needs_judgment(self):
        self.checks = ["PENDING"]
        self.request["reviewThreads"]["nodes"].append({
            "isResolved": False, "isOutdated": False, "path": "a", "line": 2,
            "comments": {"nodes": [{"author": None, "bodyText": "Check the change"}]},
        })
        with self.assertRaises(SystemExit):
            self.ship(1, self.head)
        self.assertFalse(self.merges)

    def test_a_new_head_under_the_lock_stops_the_merge(self):
        self.checks = ["SUCCESS", "MOVED"]
        with self.assertRaises(SystemExit):
            self.ship(1, self.head)
        self.assertFalse(self.merges)

    def test_a_rollback_stops_when_main_moved(self):
        with self.assertRaises(SystemExit):
            self.ship(1, self.head, base="c" * 40)
        self.assertFalse(self.merges)


if __name__ == "__main__":
    unittest.main()
