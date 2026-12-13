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
        self.main = "d" * 40
        self.tree = "f" * 40
        self.request = {
            "baseRefName": "main", "headRefOid": self.head, "state": "OPEN", "isDraft": False,
            "baseRefOid": self.main, "headRefName": "splitter", "isCrossRepository": False,
            "baseRef": {"target": {"oid": self.main}},
            "potentialMergeCommit": {"oid": "1" * 40, "tree": {"oid": self.tree},
                                     "parents": {"nodes": [{"oid": self.main}, {"oid": self.head}]}},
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
        self.dispatches = []
        self.played = []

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
                return self.main + " refs/heads/main"
            if cmd[:3] == ("gh", "workflow", "run"):
                self.dispatches.append(cmd)
                return ""
            self.assertEqual(cmd[:3], ("gh", "api", "graphql"))
            state = self.checks.pop(0) if self.checks else "SUCCESS"
            if state == "MOVED":
                self.request["headRefOid"] = "e" * 40
                state = "SUCCESS"
            ci = {"name": "ci", "conclusion": state}
            jobs = [] if state == "AWAITING_CI" else [ci]
            if self.played and "reviews=true" in cmd:
                stamp = "Check all jobs including journeys on " + self.played.pop(0)
                ci["steps"] = {"nodes": [{"name": stamp}]}
                jobs.append({"name": "journeys (firefox, yard)", "conclusion": "SUCCESS"})
            commit = self.request["commits"]["nodes"][0]["commit"]
            commit["statusCheckRollup"] = {
                "state": "SUCCESS" if state == "AWAITING_CI" else state,
                "contexts": {"nodes": jobs},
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

    def test_only_a_replaced_note_cancellation_can_be_dropped(self):
        state = self.ship.__globals__["check_state"]
        jobs = [{"name": "ci", "conclusion": "SUCCESS"}, {"name": "write", "conclusion": "CANCELLED"}]
        contexts = {"nodes": jobs, "pageInfo": {"hasNextPage": False}}
        rollup = {"state": "FAILURE", "contexts": contexts}
        self.assertEqual(state(rollup), "FAILURE")
        jobs.append({"name": "write", "conclusion": "SKIPPED"})
        self.assertEqual(state(rollup), "SUCCESS")
        contexts["pageInfo"]["hasNextPage"] = True
        self.assertEqual(state(rollup), "FAILURE")
        contexts["pageInfo"]["hasNextPage"] = False
        jobs.append({"name": "journeys (firefox, phone)", "conclusion": None})
        self.assertEqual(state(rollup), "PENDING")
        for result in ("CANCELLED", "FAILURE", "TIMED_OUT"):
            jobs[-1]["conclusion"] = result
            self.assertEqual(state(rollup), "FAILURE")

    def test_host_can_call_a_merge_clean_while_main_has_already_moved(self):
        self.played = [self.tree]
        self.request["baseRef"]["target"]["oid"] = "9" * 40
        with self.assertRaisesRegex(SystemExit, "Update the branch"):
            self.ship(1, self.head)
        self.assertFalse(self.merges)
        self.assertFalse(self.dispatches)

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

    def test_a_green_head_on_an_old_tree_needs_a_new_green_merge(self):
        self.played = ["0" * 40, "0" * 40, self.tree]
        self.checks = ["SUCCESS", "SUCCESS", "SUCCESS", "SUCCESS", "PENDING"]
        self.ship(1, self.head)
        self.assertEqual((self.delays, len(self.merges)), (3, 1))
        self.assertEqual(len(self.dispatches), 1)
        self.assertEqual(self.dispatches[0][-4:], ("--ref", "splitter", "-f", "merge=" + "1" * 40))

    def test_a_failed_visit_on_the_new_merge_blocks_the_old_green_head(self):
        self.played = ["0" * 40]
        self.checks = ["SUCCESS", "SUCCESS", "FAILURE"]
        with self.assertRaisesRegex(SystemExit, "FAILURE"):
            self.ship(1, self.head)
        self.assertEqual(len(self.dispatches), 1)
        self.assertFalse(self.merges)

    def test_current_tree_does_not_repeat_the_visit(self):
        self.played = [self.tree]
        self.ship(1, self.head, wait=0)
        self.assertFalse(self.dispatches)
        self.assertEqual(len(self.merges), 1)

    def test_stale_merge_parents_or_an_external_merge_cannot_ship(self):
        self.played = [self.tree, self.tree]
        self.request["baseRefOid"] = "0" * 40
        self.request["baseRef"]["target"]["oid"] = "0" * 40
        with self.assertRaisesRegex(SystemExit, "no merge"):
            self.ship(1, self.head)
        self.request["potentialMergeCommit"]["parents"]["nodes"][0]["oid"] = "0" * 40
        with self.assertRaisesRegex(SystemExit, "Main moved"):
            self.ship(1, self.head)
        self.assertFalse(self.merges)
        self.assertFalse(self.dispatches)


if __name__ == "__main__":
    unittest.main()
