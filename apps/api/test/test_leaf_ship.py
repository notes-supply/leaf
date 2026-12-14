"""Exercise the ship lock and exact head with an in-memory GitHub host."""
import contextlib
import fcntl
import io
import json
from pathlib import Path
import runpy
import subprocess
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
            "baseRefOid": self.main, "headRefName": "splitter", "isCrossRepository": False, "mergeable": "MERGEABLE",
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
        self.pushes = []
        self.bases = []
        self.cached = None
        self.status_target = None
        self.actions = {}

        def api(path, *args):
            if path in self.actions:
                return self.actions[path]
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
                return (self.bases.pop(0) if self.bases else self.main) + " refs/heads/main"
            if cmd[:2] == ("git", "fetch"):
                return ""
            if cmd[:2] == ("git", "merge-base"):
                return self.request["baseRefOid"]
            if cmd[:2] == ("git", "merge-tree"):
                return "8" * 40
            if cmd[:2] == ("git", "commit-tree"):
                return "2" * 40
            if cmd[:2] == ("git", "push"):
                self.pushes.append(cmd)
                self.cached = json.dumps({"data": {"repository": {"pullRequest": self.request}}})
                self.head = self.request["headRefOid"] = "2" * 40
                self.request["commits"]["nodes"][0]["commit"]["oid"] = self.head
                self.request["baseRefOid"] = self.request["baseRef"]["target"]["oid"] = self.main
                merge = self.request["potentialMergeCommit"]
                merge["parents"]["nodes"] = [{"oid": self.main}, {"oid": self.head}]
                self.tree = merge["tree"]["oid"] = "8" * 40
                return ""
            if cmd[:3] == ("gh", "workflow", "run"):
                self.dispatches.append(cmd)
                return ""
            self.assertEqual(cmd[:3], ("gh", "api", "graphql"))
            if self.cached:
                cached, self.cached = self.cached, None
                return cached
            state = self.checks.pop(0) if self.checks else "SUCCESS"
            if state == "MOVED":
                self.request["headRefOid"] = "e" * 40
                state = "SUCCESS"
            ci = {"name": "ci", "conclusion": state}
            jobs = [] if state == "AWAITING_CI" else [ci]
            if "reviews=true" in cmd:
                if self.played:
                    jobs.append({"name": "journeys (firefox, yard)", "conclusion": "SUCCESS"})
                stamp = "Check all jobs including journeys on " + (self.played.pop(0) if self.played else self.tree)
                ci["steps"] = {"nodes": [{"name": stamp}]}
            if self.status_target:
                jobs = [{"context": "ci", "state": state, "targetUrl": self.status_target}]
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

    def test_old_proposal_refreshes_once_even_with_a_cached_read_and_pending_ci(self):
        self.main = self.request["baseRef"]["target"]["oid"] = "9" * 40
        self.checks = ["SUCCESS", "SUCCESS", "PENDING"]
        self.played = [self.tree, "8" * 40]
        self.ship(1, self.head)
        self.assertEqual((len(self.pushes), self.delays, len(self.merges)), (1, 3, 1))
        self.assertFalse(self.dispatches)

    def test_red_refresh_loses_its_place_without_merging(self):
        self.main = "9" * 40
        self.checks = ["SUCCESS", "SUCCESS", "FAILURE"]
        with self.assertRaisesRegex(SystemExit, "FAILURE"):
            self.ship(1, self.head)
        self.assertEqual(len(self.pushes), 1)
        self.assertFalse(self.merges)
        self.assertFalse(list((self.common / "leaf-ship-queue").glob("*-1")))

    def test_an_unrelated_push_during_refresh_stops_the_ship(self):
        self.main = "9" * 40
        self.checks = ["SUCCESS", "SUCCESS", "MOVED"]
        with self.assertRaisesRegex(SystemExit, "head moved"):
            self.ship(1, self.head)
        self.assertFalse(self.merges)

    def test_wait_zero_never_publishes_an_update(self):
        self.main = "9" * 40
        with self.assertRaisesRegex(SystemExit, "Still waiting"):
            self.ship(1, self.head, wait=0)
        self.assertFalse(self.pushes)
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
        self.assertFalse(self.pushes)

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

    def reported_ci(self):
        self.status_target = "https://github.com/notes-supply/leaf/actions/runs/42"
        workflow = {"head_sha": self.head, "event": "workflow_dispatch", "path": ".github/workflows/ci.yml",
                    "status": "completed", "conclusion": "success", "run_attempt": 2}
        step = {"name": "Check all jobs including journeys on " + self.tree, "conclusion": "success"}
        job = {"name": "ci", "head_sha": self.head, "conclusion": "success", "steps": [step]}
        self.actions["actions/runs/42"] = workflow
        url = "actions/runs/42/attempts/2/jobs?per_page=100&page="
        self.actions[url + "1"] = {"total_count": 101, "jobs": [{"name": "visit"}] * 100}
        self.actions[url + "2"] = {"total_count": 101, "jobs": [job]}
        return workflow, job, step

    def test_dispatch_visible_only_as_a_status_ships_the_proven_tree_once(self):
        self.reported_ci()
        self.ship(1, self.head, wait=0)
        self.assertEqual(len(self.merges), 1)
        self.assertFalse(self.dispatches or self.pushes)

    def test_status_arriving_before_the_job_finishes_does_not_restart_ci(self):
        workflow, _, _ = self.reported_ci()
        workflow.update(status="in_progress", conclusion=None)

        def finish(_):
            self.assertEqual(workflow["status"], "in_progress")
            workflow.update(status="completed", conclusion="success")

        with patch("time.sleep", finish):
            self.ship(1, self.head)
        self.assertEqual(len(self.merges), 1)
        self.assertFalse(self.dispatches or self.pushes)

    def test_a_green_status_cannot_stand_in_for_the_tested_merge(self):
        workflow, job, step = self.reported_ci()
        for obj, change in (
            (workflow, {"head_sha": self.main}), (workflow, {"event": "push"}),
            (workflow, {"path": ".github/workflows/note.yml"}), (workflow, {"conclusion": "failure"}),
            (job, {"head_sha": self.main}), (job, {"name": "other"}), (job, {"conclusion": "failure"}),
            (step, {"name": step["name"][:-1] + "0"}), (step, {"conclusion": "skipped"}),
        ):
            with self.subTest(change=change), patch.dict(obj, change):
                with self.assertRaisesRegex(SystemExit, "Still waiting"):
                    self.ship(1, self.head, wait=0)
        self.status_target = "https://github.com/another/repo/actions/runs/42"
        with self.assertRaisesRegex(SystemExit, "Still waiting"):
            self.ship(1, self.head, wait=0)
        self.assertFalse(self.merges)

    def test_stale_parents_or_conflicts_cannot_ship(self):
        self.request["potentialMergeCommit"]["parents"]["nodes"][0]["oid"] = "0" * 40
        with self.assertRaisesRegex(SystemExit, "Still waiting"):
            self.ship(1, self.head, wait=0)
        self.request["mergeable"] = "CONFLICTING"
        with self.assertRaisesRegex(SystemExit, "conflict"):
            self.ship(1, self.head)
        self.assertFalse(self.merges)
        self.assertFalse(self.dispatches)

    def test_main_moves_during_status_even_on_a_pr_without_journeys(self):
        self.bases = [self.main]
        self.main = "9" * 40
        self.ship(1, self.head)
        self.assertEqual((len(self.pushes), len(self.merges)), (1, 1))

    def test_fifo_skips_a_dead_owner_and_advances_on_exit(self):
        ticket = self.ship.__globals__["ticket"]
        ahead = self.ship.__globals__["ahead"]
        with contextlib.ExitStack() as line:
            with ticket(self.common, 7) as first:
                dead = first.parent / "00000000000000000000-99"
                dead.touch()
                second = line.enter_context(ticket(self.common, 2))
                third = line.enter_context(ticket(self.common, 1))
                self.assertIsNone(ahead(first))
                self.assertEqual((ahead(second), ahead(third)), ("7", "7"))
            self.assertIsNone(ahead(second))
            self.assertEqual(ahead(third), "2")


class Refresh(unittest.TestCase):
    def test_only_the_expected_remote_head_can_gain_main(self):
        # Two bare repositories, so updating a branch cannot depend on a checkout.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            remote, local = root / "remote", root / "local"

            def git(repo, *args, data=""):
                return subprocess.check_output(["git", "-C", repo, *args], input=data, text=True).strip()

            for repo in [local, remote]:
                repo.mkdir()
                git(repo, "init", "--quiet", "--bare")
                git(repo, "config", "user.name", "Ship test")
                git(repo, "config", "user.email", "test@example.org")
            git(local, "remote", "add", "origin", str(remote))
            root_tree = git(remote, "mktree")
            start = git(remote, "commit-tree", root_tree, "-m", "root")
            blob = git(remote, "hash-object", "-w", "--stdin", data="test")

            def branch(name):
                tree = git(remote, "mktree", data=f"100644 blob {blob}\t{name}\n")
                sha = git(remote, "commit-tree", tree, "-p", start, "-m", name)
                git(remote, "update-ref", "refs/heads/" + name, sha)
                return sha

            main, head = branch("main"), branch("yard")
            data = {"headRefOid": head, "headRefName": "yard", "isCrossRepository": False}
            refresh = runpy.run_path(str(Path(__file__).parents[1] / "scripts/leaf-ship.py"))["refresh"]
            refresh.__globals__["ROOT"] = local
            updated = refresh(data, main)
            self.assertEqual(git(remote, "rev-parse", "yard"), updated)
            self.assertEqual(git(remote, "show", "-s", "--format=%P", updated), head + " " + main)
            self.assertEqual(git(remote, "ls-tree", "--name-only", updated).splitlines(), ["main", "yard"])
            # A reset to a shared ancestor would allow a normal fast-forward.
            git(remote, "update-ref", "refs/heads/yard", start)
            with self.assertRaisesRegex(SystemExit, "current head"):
                refresh(data, main)
            self.assertEqual(git(remote, "rev-parse", "yard"), start)


if __name__ == "__main__":
    unittest.main()
