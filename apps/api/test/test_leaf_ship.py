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


class Status(unittest.TestCase):
    # Synthetic consoleJson log windows. The byte limit can cut off the first record.
    writer = br'''
broken line with private text
{"level":"INFO","message":"page_slow","annotations":{"worstGapMs":999}}
{"level":"INFO","message":"page_report","annotations":{"message":"private"}}
{"level":"WARN","message":"page_slow","annotations":{"player":"private","page":"works","browser":"chrome","viewportWidth":360,"viewportHeight":800,"devicePixelRatio":2.5,"refreshHz":120,"worstGapMs":577.25,"slow":{"50":9,"100":4,"250":2,"500":1,"1000":0,"private":99},"frames":3000,"watchedSeconds":59.75,"build":"abcdef0123456789abcdef0123456789abcdef01"}}
{"level":"WARN","message":"page_slow","annotations":{"page":"town","worstGapMs":300}}
{"level":"WARN","message":"http_slow","annotations":{"method":"POST","route":"/v1/game/play/:game/of/abc12345-1234-1234-1234-123456789012?room=private","status":200,"ms":1739,"writerMaxMs":215,"catchupMs":436,"workerMs":0,"sliceMaxMs":3,"codecMs":225,"codecMaxMs":214,"requestMs":{"priorTend":1078,"tick":436,"codec":225,"private":77,"play":"private"},"writerPartsMs":{"map":200,"tick":15,"private":54,"codec":-12}}}
{"level":"WARN","message":"http_slow","annotations":{"method":"GET","route":"/rooms/private","status":404,"ms":1061}}
{"level":"WARN","message":"page_freeze","annotations":{"page":"works","browser":"firefox","version":"abc123","view":"map","press":"build","presses":18}}
{"level":"ERROR","message":"page_error","annotations":{"page":"town","browser":"safari","build":"1234567890abcdef1234567890abcdef12345678","message":"TypeError: Cannot read properties of null 123456789123456789 abc12345-1234-1234-1234-123456789012 in room Private Grove\\nprivate","stack":"private","player":"private"}}
{"level":"WARN","message":"memory_surge","timestamp":"2026-01-02T03:04:05.000Z","annotations":{"rss":1048576,"room":"private"}}
{"level":"WARN","message":"memory_surge","annotations":{"room":"private"}}
'''
    pages = br'''
{"level":"ERROR","message":["A page could not be served",{"path":"private"}]}
{"level":"FATAL","message":"stop_overdue","annotations":{"room":"private","id":"private"}}
'''

    def setUp(self):
        self.incident = runpy.run_path(str(Path(__file__).parents[3] / "leaf"))["incident"]
        self.out = self.enterContext(contextlib.redirect_stdout(io.StringIO()))

    start = "2026-01-02T03:00:00Z"
    history = br'''
{"timestamp":"2026-01-02T03:00:01.000Z","level":"INFO","message":"memory_sample","annotations":{"uptime":0,"peak":104857600,"limit":1073741824}}
{"timestamp":"2026-01-02T03:02:24.200Z","level":"WARN","message":"memory_surge","annotations":{"peak":838860799,"limit":1073741824,"player":"private"}}
{"timestamp":"2026-01-02T03:02:29.200Z","level":"WARN","message":"memory_surge","annotations":{"peak":838860800,"limit":1073741824,"routes":["private"]}}
{"timestamp":"2026-01-02T03:05:01.000Z","level":"WARN","message":"heap_stalled","annotations":{"peak":838860800,"limit":1073741824,"room":"private"}}
'''
    recent = br'''
{"timestamp":"2026-01-02T04:05:01.000Z","level":"INFO","message":"memory_sample","annotations":{"uptime":3900,"intervalMs":60000,"peak":838860800,"limit":1073741824}}
{"timestamp":"2026-01-02T04:05:02.000Z","level":"WARN","message":"A page's copy of the works state was not Leaf's","annotations":{"player":"private","room":"private"}}
'''

    def test_surge_an_hour_ago_leads_status_without_inflating_the_ship_window(self):
        def kube(*args):
            if args[3] == "pages":
                return b'{"timestamp":"2026-01-02T04:05:12.000Z","level":"INFO","message":"memory_sample","annotations":{"peak":999999999}}'
            return self.recent if "--since=15m" in args else self.history + self.recent

        writer = ("writer-pod", {"restartCount": 0, "podStart": self.start})
        with patch.dict(self.incident.__globals__, kube=kube):
            self.incident(writer, ("pages-pod", {"restartCount": 0}), "ready")
        headline, rest = self.out.getvalue().split("\n", 1)
        self.assertEqual(headline, "writer memory since pod start peak=800 MiB first seen=2026-01-02T03:02:29.200Z "
                         "limit=1024 MiB memory_surge=2 last=2026-01-02T03:02:29.200Z "
                         "heap_stalled=1 last=2026-01-02T03:05:01.000Z")
        self.assertIn("errors=0 freezes=0 warnings=1", rest)
        self.assertIn("writer WARN A page's copy of the works state was not Leaf's x1", rest)
        self.assertNotRegex(rest, "memory_surge|heap_stalled|private")

    def test_rotated_boot_and_live_tail_overlap_without_double_counting(self):
        writer = ("writer-pod", {"restartCount": 1, "podStart": self.start})
        restart = self.recent.replace(b'"uptime":3900,"intervalMs":60000', b'"uptime":0')
        tail = self.history.splitlines()[-1]
        globals_ = self.incident.__globals__
        with patch.dict(globals_, kube=lambda *args: tail, archived_memory=lambda *args: self.history.splitlines()):
            line = globals_["memory_headline"](writer, [tail, restart])
        self.assertIn("memory_surge=2", line)
        self.assertIn("heap_stalled=1", line)
        self.assertNotRegex(line, "partial|private")

        def offline(*args):
            raise subprocess.TimeoutExpired("logs", 5)

        with patch.dict(globals_, kube=offline, archived_memory=offline):
            self.assertIn("(partial)", globals_["memory_headline"](writer, [restart]))
            self.assertIn("unavailable", globals_["memory_headline"](writer, []))

    def test_byte_cap_can_cut_off_the_end_even_when_startup_is_visible(self):
        writer = ("writer-pod", {"restartCount": 0, "podStart": self.start})
        prefix = self.history.splitlines()[1]
        globals_ = self.incident.__globals__
        with patch.dict(globals_, LOG_BYTES=len(prefix), archived_memory=lambda *args: []):
            self.assertIn("(partial)", globals_["memory_headline"](writer, [prefix]))
        with patch.dict(globals_, LOG_BYTES=len(prefix), archived_memory=lambda *args: self.history.splitlines()):
            line = globals_["memory_headline"](writer, [prefix])
        self.assertIn("memory_surge=2", line)
        self.assertNotIn("partial", line)

    def test_only_fixed_server_sentences_survive_unmasked(self):
        logs = br'''
{"level":"ERROR","message":["A yard's land was not made in its worker",{"cause":"private"}]}
{"level":"WARN","message":"A page's copy of the private state was not Leaf's"}
{"level":"WARN","message":"A page's copy of the works state was not Leaf's in room Hidden Grove"}
{"level":"WARN","message":"A player with Leaf of their own was not taken into another","annotations":{"player":"private"}}
{"level":"WARN","message":"Tending the works state of abcd1234 failed"}
{"level":"WARN","message":"deadbeef"}
{"level":"WARN","message":"page_error","annotations":{"message":"A yard's land was not made in its worker","room":"private"}}
'''
        _, _, rows = self.incident.__globals__["summary"](("writer", line) for line in logs.splitlines())
        self.assertIn("writer ERROR A yard's land was not made in its worker x1", rows)
        self.assertIn("writer WARN A player with Leaf of their own was not taken into another x1", rows)
        self.assertNotRegex(" ".join(rows), "private|Hidden|Grove|abcd1234|deadbeef|page's copy")
        self.assertEqual(" ".join(rows).count("A yard's land"), 1)

    def test_worst_examples_and_totals_in_the_ship_window(self):
        def kube(*args):
            self.assertEqual(args[4:], ("--since=15m", "--limit-bytes=2097152", "--previous=false"))
            return {("writer-pod", "leaf"): self.writer, ("pages-pod", "pages"): self.pages}[args[1], args[3]]

        with patch.dict(self.incident.__globals__, kube=kube):
            self.incident(("writer-pod", {"restartCount": 0}), ("pages-pod", {"restartCount": 0}))
        text = self.out.getvalue()
        self.assertIn("errors=3 freezes=1 warnings=7", text)
        self.assertIn("pages FATAL stop_overdue x1", text)
        self.assertIn("pages ERROR A page could not be served x1", text)
        self.assertIn("writer ERROR page_error x1 town/safari build=123456789 TypeError: Cannot read properties of null", text)
        self.assertIn("writer WARN page_freeze x1 works/firefox version=abc123 no answer for 5 s view=map last=build presses=18", text)
        self.assertIn("writer WARN http_slow worst of 2 POST /v1/game/play/:game/of/:id 200 1739ms "
                      "writerMaxMs=215 catchupMs=436 workerMs=0 sliceMaxMs=3 codecMs=225 codecMaxMs=214 "
                      "requestMs[priorTend=1078 tick=436 codec=225] writerPartsMs[map=200 tick=15]", text)
        self.assertIn("writer WARN page_slow x1 works/chrome build=abcdef012 360x800 dpr=2.5 120Hz "
                      "gap=577.25ms slow[50/100/250/500/1000]=9/4/2/1/0 3000 frames/59.75s", text)
        self.assertIn("writer WARN page_slow x1 town/? build=? ?x? dpr=? ?Hz gap=300ms", text)
        self.assertIn("writer WARN memory_surge x2\n", text)
        self.assertIn("memory_surge rss=1 MiB", text)
        self.assertEqual(text.count("page_slow"), 2)
        self.assertLess(text.index("page_error"), text.index("http_slow"))
        self.assertLess(text.index("http_slow"), text.index("page_slow"))
        self.assertNotRegex(text, "private|Private|Grove|123456789123|abc12345-|page_report")

    def test_each_screen_reports_its_own_worst_window(self):
        logs = br'''
{"level":"WARN","message":"page_slow","annotations":{"page":"works","browser":"chrome","viewportWidth":411,"viewportHeight":751,"devicePixelRatio":2.625,"refreshHz":60,"worstGapMs":377,"slow":{"50":11,"100":6,"250":2,"500":0,"1000":0},"frames":3100,"watchedSeconds":60,"works":{"renderer":"hardware","id":"private"}}}
{"level":"WARN","message":"page_slow","annotations":{"page":"works","browser":"firefox","viewportWidth":1680,"viewportHeight":917,"devicePixelRatio":1,"refreshHz":60,"worstGapMs":1067.1,"slow":{"50":8,"100":6,"250":3,"500":2,"1000":1},"frames":3000,"watchedSeconds":58,"player":"private"}}
{"level":"WARN","message":"page_slow","annotations":{"page":"works","browser":"chrome","viewportWidth":1920,"viewportHeight":953,"devicePixelRatio":1,"refreshHz":60,"worstGapMs":762,"slow":{"50":31,"100":8,"250":5,"500":1,"1000":0},"frames":2900,"watchedSeconds":59,"works":{"renderer":"swiftshader"}}}
{"level":"WARN","message":"page_slow","annotations":{"page":"works","browser":"chrome","viewportWidth":411,"viewportHeight":751,"devicePixelRatio":2.625,"refreshHz":60,"worstGapMs":312,"slow":{"50":77},"works":{"renderer":"hardware"},"version":"abc123","room":"private"}}
'''
        _, levels, rows = self.incident.__globals__["summary"](("writer", line) for line in logs.splitlines())
        self.assertEqual(levels["WARN"], 4)
        self.assertEqual(rows, [
            "writer WARN page_slow x1 works/firefox build=? 1680x917 dpr=1 60Hz "
            "gap=1067.1ms slow[50/100/250/500/1000]=8/6/3/2/1 3000 frames/58s",
            "writer WARN page_slow x1 works/chrome build=? 1920x953 dpr=1 60Hz renderer=swiftshader "
            "gap=762ms slow[50/100/250/500/1000]=31/8/5/1/0 2900 frames/59s",
            "writer WARN page_slow worst of 2 works/chrome build=? 411x751 dpr=2.625 60Hz renderer=hardware "
            "gap=377ms slow[50/100/250/500/1000]=11/6/2/0/0 3100 frames/60s",
        ])

    def test_shape_limit_counts_distinct_screens_and_keeps_other_warnings(self):
        base = dict(browser="chrome", viewportWidth=412, viewportHeight=915, devicePixelRatio=2,
                    refreshHz=60, works={"renderer": "hardware"})
        changes = [{}, {}, {"browser": "firefox"}, {"viewportWidth": 413}, {"viewportHeight": 916},
                   {"devicePixelRatio": 2.5}, {"refreshHz": 120}, {"works": {"renderer": "software"}},
                   {"works": {"renderer": "private"}}]
        lines = [("writer", json.dumps({"level": "WARN", "message": "page_slow",
                                        "annotations": {**base, **change, "worstGapMs": 300 + i}}))
                 for i, change in enumerate(changes)]
        lines.append(("pages", '{"level":"WARN","message":"memory_surge"}'))
        _, levels, rows = self.incident.__globals__["summary"](lines)
        self.assertEqual(levels["WARN"], 10)
        self.assertEqual(len(rows), 7)
        for i, row in enumerate(rows[:5]):
            self.assertIn(f"gap={308 - i}ms", row)
        self.assertIn("renderer=software", rows[1])
        self.assertIn("and 3 more shapes", rows[5])
        self.assertIn("pages WARN memory_surge x1", rows[6])
        self.assertNotIn("private", " ".join(rows))

    def test_a_fault_tie_uses_time_across_pods_and_cannot_copy_arbitrary_labels(self):
        events = [
            ("writer", {"timestamp": "2026-01-02T03:04:06Z", "level": "WARN", "message": "page_error",
                        "annotations": {"page": "works", "browser": "private", "version": "private",
                                        "message": "Error: WebGL context lost in 'private'\nprivate"}}),
            ("pages", {"timestamp": "2026-01-02T03:04:05Z", "level": "WARN", "message": "page_error",
                       "annotations": {"message": "Script error"}}),
            ("writer", {"level": "WARN", "message": "page_slow",
                        "annotations": {"slow": {"50": "private"}, "frames": True, "worstGapMs": 123456789}}),
        ]
        _, _, rows = self.incident.__globals__["summary"]((role, json.dumps(row)) for role, row in events)
        self.assertIn("writer WARN page_error worst of 2 works/? build=? Error: WebGL context lost", rows[0])
        self.assertNotRegex(" ".join(rows), "private|Script|123456789|True")

    def test_the_previous_boot_is_separate_and_partial_logs_cannot_clear_ship(self):
        def kube(*args):
            if args[3] == "pages":
                raise subprocess.TimeoutExpired("logs", 20)
            if args[-1] == "--previous=true":
                return self.writer
            return b'{"level":"WARN","message":"http_slow","annotations":{"route":"/rooms/town/1234"}}'

        last = {"terminated": {"finishedAt": "-", "reason": "OOMKilled", "exitCode": 137}}
        with patch.dict(self.incident.__globals__, kube=kube):
            self.incident(("writer-pod", {"restartCount": 1, "lastState": last}), ("pages-pod", {"restartCount": 0}))
        before, current = self.out.getvalue().split("current logs unavailable for pages")
        self.assertIn("previous, last 15 min", before)
        self.assertIn("page_error x1", before)
        self.assertNotIn("page_error", current)
        self.assertNotIn("current, ", current)
        self.assertIn("http_slow x1 ? /rooms/:id/:id", current)
        self.assertNotIn("town", current)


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

    def test_queue_time_excludes_ci_reads_and_the_final_rollout_preflight(self):
        ops = self.ship.__globals__
        read = ops["read"]
        now = 0

        def advance(seconds):
            nonlocal now
            now += seconds

        def delayed(*args, **kwargs):
            advance(2)
            return read(*args, **kwargs)

        self.checks = ["PENDING"]
        self.releases = [[{"id": 5, "status": "in_progress"}]]
        with patch.dict(ops, read=delayed, before_merge=lambda: advance(25)), \
                patch("time.monotonic", lambda: now), patch("time.sleep", advance):
            self.ship(1, self.head)
        row = json.loads(ops["history"](self.common, 1).read_text())
        self.assertEqual((row["ci"], row["queued"]), (14, 12))

    def test_a_failure_under_the_lock_stops_the_merge(self):
        self.checks = ["SUCCESS", "FAILURE"]
        with self.assertRaises(SystemExit):
            self.ship(1, self.head)
        self.assertFalse(self.merges)

    def test_a_closed_pr_with_no_remaining_diff_still_reads_without_a_commit(self):
        self.request.update(state="CLOSED", commits={"nodes": []})
        data = json.dumps({"data": {"repository": {"pullRequest": self.request}}})
        with patch.dict(self.ship.__globals__, run=lambda *a: data):
            pr, checks = self.ship.__globals__["read"](1)
        self.assertEqual((pr["state"], checks), ("CLOSED", "MISSING"))
        with self.assertRaisesRegex(SystemExit, "closed"):
            self.ship.__globals__["validate"](pr, self.head)

    def test_reads_the_checked_tree_on_the_last_page_of_the_same_commit(self):
        def page(jobs, cursor):
            return {"state": "SUCCESS", "contexts": {"nodes": jobs, "pageInfo": {
                "endCursor": cursor, "hasNextPage": cursor is not None,
            }}}

        def reply(*cmd):
            if "after=last" in cmd:
                self.assertIn("oid=" + self.head, cmd)
                ci = {"name": "ci", "conclusion": "SUCCESS", "steps": {"nodes": [
                    {"name": "Check all jobs including journeys on " + self.tree},
                ]}}
                return json.dumps({"data": {"repository": {"object": {"statusCheckRollup": page([ci], None)}}}})
            self.request["commits"]["nodes"][0]["commit"]["statusCheckRollup"] = page(
                [{"name": "journeys", "conclusion": "SUCCESS"}] * 100, "last")
            return json.dumps({"data": {"repository": {"pullRequest": self.request}}})

        with patch.dict(self.ship.__globals__, run=reply):
            data, state = self.ship.__globals__["read"](1)
            self.assertEqual(state, "SUCCESS")
            self.assertTrue(self.ship.__globals__["tested"](data, data["potentialMergeCommit"]))
            self.tree = "b" * 40
            data["potentialMergeCommit"]["tree"]["oid"] = self.tree
            self.assertFalse(self.ship.__globals__["tested"](data, data["potentialMergeCommit"]))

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
        url = "actions/runs/42/attempts/2/jobs?per_page=25&page="
        for page in range(1, 5):
            self.actions[url + str(page)] = {"total_count": 101, "jobs": [{"name": "visit"}] * 25}
        self.actions[url + "5"] = {"total_count": 101, "jobs": [job]}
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


class Group(unittest.TestCase):
    """Run the real queue and Git transport. Only GitHub and thasus are stand-ins."""

    def git(self, *args, data="", local=False):
        return subprocess.check_output(["git", "-C", self.local if local else self.remote, *args],
                                       input=data, text=True).strip()

    def change(self, branch, name, contents, parent):
        blob = self.git("hash-object", "-w", "--stdin", data=contents)
        tree = self.git("mktree", data=f"100644 blob {blob}\t{name}\n")
        sha = self.git("commit-tree", tree, "-p", parent, "-m", contents)
        self.git("update-ref", "refs/heads/" + branch, sha)
        return sha

    def setUp(self):
        tmp = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.remote, self.local = tmp / "remote", tmp / "local"
        for local in (True, False):
            (self.local if local else self.remote).mkdir()
            self.git("init", "--quiet", "--bare", local=local)
            self.git("config", "user.name", "Ship test", local=local)
            self.git("config", "user.email", "test@example.org", local=local)
        self.git("remote", "add", "origin", str(self.remote), local=True)
        self.base = self.git("commit-tree", self.git("mktree"), "-m", "root")
        self.git("update-ref", "refs/heads/main", self.base)
        self.heads = {n: self.change(f"pr-{n}", f"file-{n}", str(n), self.base) for n in (1, 2, 3)}
        self.ship = runpy.run_path(str(Path(__file__).parents[1] / "scripts/leaf-ship.py"))["ship"]
        self.ops = self.ship.__globals__
        self.output = self.enterContext(contextlib.redirect_stdout(io.StringIO()))
        self.enterContext(patch.dict(self.ops, ROOT=self.local, read=self.read, api=self.api,
                                     before_merge=lambda: None, rollout=self.rollout))
        self.others = {}
        self.bases = dict.fromkeys(self.heads, "main")
        self.seen = set()
        self.closed = None
        self.runs, self.rollouts, self.solo = [], [], []
        self.bad = self.finding = None
        self.during = lambda: None
        self.missing_stamp = self.held = False

    def read(self, n, *, reviews=True):
        head = self.git("rev-parse", f"pr-{n}")
        tree = self.git("rev-parse", head + "^{tree}")
        # A simultaneous ref update closes the PR before GitHub records
        # its new tip. Only a previously observed head counts as merged.
        if head in self.git("rev-list", "main").splitlines():
            merged = (n, head) in self.seen and self.closed != n
            return dict(state="MERGED" if merged else "CLOSED", headRefOid=head,
                        mergeCommit=dict(oid=head) if merged else None), "MISSING"
        if self.bases[n] == "main":
            self.seen.add((n, head))
        ci = dict(name="ci", conclusion="SUCCESS", steps=dict(nodes=[dict(name=self.ops["STAMP"] + tree)]))
        commit = dict(oid=head, statusCheckRollup=dict(contexts=dict(nodes=[ci])))
        author = dict(name=f"Builder {n}", email=f"builder{n}@example.org")
        threads = [dict(isResolved=False, isOutdated=False)] if n == self.finding else []
        return dict(state="OPEN", headRefOid=head, headRefName=f"pr-{n}", baseRefName=self.bases[n],
                    isDraft=False, isCrossRepository=False, reviewDecision=None, title=f"Change {n}",
                    commits=dict(nodes=[dict(commit=commit)]), first=dict(nodes=[dict(commit=dict(author=author))]),
                    baseRef=dict(target=dict(oid=self.base)), baseRefOid=self.base, mergeable="MERGEABLE",
                    potentialMergeCommit=dict(tree=dict(oid=tree), parents=dict(nodes=[dict(oid=self.base), dict(oid=head)])),
                    reviewThreads=dict(nodes=threads, pageInfo=dict(hasNextPage=False))), "SUCCESS"

    def api(self, path, *args):
        if path.startswith("actions/workflows/release.yml"):
            # Two more green callers enter while the first checks Release.
            if not self.others:
                for n in (2, 3):
                    entry = dict(number=n, head=self.heads[n], started=self.ops["time"].monotonic() - 12 * n,
                                 ci=0, until=None)
                    self.others[n] = self.enterContext(self.ops["ticket"](self.local, n, entry))
            return {"workflow_runs": []}
        if path == "pulls/1/merge":
            self.solo.append(path)
            return dict(merged=True, sha=self.heads[1])
        if path.startswith("pulls/"):
            n = int(path.split("/")[1])
            self.bases[n] = args[-1].removeprefix("base=")
            return dict(state="open", base=dict(ref=self.bases[n]), head=dict(ref=f"pr-{n}"))
        if path.startswith("actions/workflows/note.yml/runs?"):
            return dict(workflow_runs=[dict(display_title=base, head_sha=self.git("rev-parse", f"pr-{n}"))
                                       for n, base in self.bases.items() if base.startswith("leaf-ship/prepare-")])
        if path == "actions/workflows/ship.yml/dispatches":
            with (self.local / "leaf-ship.lock").open("a") as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fields = dict(arg.split("=", 1) for arg in args if "=" in arg)
            self.run_head = self.git("rev-parse", fields["ref"])
            self.jobs = []
            trees = []
            for sha in json.loads(fields["inputs[candidates]"]):
                self.assertEqual(self.git("rev-parse", sha + "^1"), fields["inputs[base]"])
                tree = self.git("rev-parse", sha + "^{tree}")
                files = self.git("ls-tree", "--name-only", tree).splitlines()
                trees.append(tree)
                conclusion = "failure" if f"file-{self.bad}" in files else "success"
                stamp = self.ops["STAMP"] + ("0" * 40 if self.missing_stamp else tree)
                self.jobs.append(dict(name=f"check ({sha}) / ci", head_sha=self.run_head, conclusion=conclusion,
                                      steps=[dict(name=stamp, conclusion=conclusion)]))
            self.runs.append(trees)
            if len(self.runs) == 1:
                self.during()
            return dict(workflow_run_id=len(self.runs))
        if path == f"actions/runs/{len(self.runs)}":
            failed = any(job["conclusion"] == "failure" for job in self.jobs)
            return dict(head_sha=self.run_head, event="workflow_dispatch", path=".github/workflows/ship.yml",
                        status="completed", conclusion="failure" if failed else "success", run_attempt=1)
        self.assertIn("/attempts/1/jobs?", path)
        return dict(jobs=self.jobs, total_count=len(self.jobs))

    def rollout(self, tip):
        self.rollouts.append(tip)
        if self.held:
            sys.exit("Release held")
        return "Release verified " + tip

    def result(self, number):
        return json.loads(self.ops["reply"](self.others[number]).read_text())

    def shipped(self, *numbers, base=None):
        self.ship(1, self.heads[1])
        tip = self.git("rev-parse", "main")
        self.assertEqual(self.solo, [])
        self.assertEqual(self.rollouts, [tip])
        self.assertIn(self.git("rev-parse", "main^{tree}"), self.runs[-1])
        commits = self.git("rev-list", "--reverse", (base or self.base) + "..main").splitlines()
        self.assertEqual(len(commits), len(numbers))
        for sha, n in zip(commits, numbers):
            self.assertEqual(self.git("rev-parse", f"pr-{n}"), sha)
            self.assertEqual(self.git("show", "-s", "--format=%an %s", sha), f"Builder {n} Change {n} (#{n})")
            original = f"refs/leaf-ship/original/{n}/{self.heads[n]}"
            self.assertEqual(self.git("rev-parse", original, local=True), self.heads[n])
            if n != 1:
                self.assertIn(sha, self.result(n)["done"])
                self.assertIn(tip, self.result(n)["done"])
        self.assertEqual(self.git("for-each-ref", "refs/heads/leaf-ship/"), "")
        self.assertEqual(set(self.bases.values()), {"main"})

    def test_one_ci_tree_one_push_and_one_verified_release_for_three_squashes(self):
        self.shipped(1, 2, 3)
        self.assertEqual(len(self.runs), 1)
        self.assertEqual(self.git("ls-tree", "--name-only", "main").splitlines(), ["file-1", "file-2", "file-3"])
        self.ops["stats"]()
        self.assertIn("3 verified PRs", self.output.getvalue())

    def test_callers_turning_green_during_final_status_join_before_a_solo_merge(self):
        def join():
            self.api("actions/workflows/release.yml/runs")

        with patch.dict(self.ops, busy_release=lambda: None, before_merge=join):
            self.shipped(1, 2, 3)
        self.assertEqual(len(self.runs), 1)

    def test_waits_for_each_synchronize_on_the_temporary_base_before_restoring_main(self):
        observed = []

        def delayed(path, *args):
            result = self.api(path, *args)
            if path.startswith("actions/workflows/note.yml/runs?"):
                observed.append(self.bases.copy())
                if len(observed) == 1:
                    result["workflow_runs"][1]["display_title"] = "leaf-ship/prepare-previous"
            return result

        with patch.dict(self.ops, api=delayed), patch("time.sleep"):
            self.shipped(1, 2, 3)
        self.assertEqual(len(observed), 2)
        self.assertEqual(observed[0], observed[1])
        self.assertNotIn("main", observed[1].values())

    def test_missing_synchronize_restores_branches_and_falls_back_to_solo(self):
        def missing(path, *args):
            if path.startswith("actions/workflows/note.yml/runs?"):
                return dict(workflow_runs=[])
            return self.api(path, *args)

        with patch.dict(self.ops, api=missing), patch("time.sleep"):
            self.ship(1, self.heads[1])
        self.assertEqual(self.solo, ["pulls/1/merge"])
        self.assertEqual(self.git("rev-parse", "main"), self.base)
        self.assertEqual(set(self.bases.values()), {"main"})
        for n, head in self.heads.items():
            self.assertEqual(self.git("rev-parse", f"pr-{n}"), head)
        self.assertIn("did not acknowledge", self.result(2)["fallback"])
        self.assertIn("one PR at a time", self.result(3)["fallback"])

    def test_red_middle_rider_costs_one_more_run_and_stays_open(self):
        self.bad = 2
        self.shipped(1, 3)
        self.assertEqual([len(run) for run in self.runs], [1, 3])
        self.assertEqual(self.git("rev-parse", "pr-2"), self.heads[2])
        self.assertNotIn("file-2", self.git("ls-tree", "--name-only", "main"))
        self.assertIn("actions/runs/1", self.result(2)["error"])

    def test_red_queue_owner_finishes_the_other_ships_before_exiting(self):
        self.bad = 1
        with self.assertRaisesRegex(SystemExit, "passed without #1"):
            self.ship(1, self.heads[1])
        self.assertEqual(self.git("ls-tree", "--name-only", "main").splitlines(), ["file-2", "file-3"])
        self.assertIn("done", self.result(2))
        self.assertIn("done", self.result(3))

    def test_conflicting_second_rider_leaves_before_ci(self):
        self.heads[2] = self.change("pr-2", "file-1", "other", self.base)
        self.shipped(1, 3)
        self.assertEqual(len(self.runs), 1)
        self.assertIn("Conflict", self.result(2)["error"])
        self.assertEqual(self.git("show", "main:file-1"), "1")

    def test_main_moving_mid_run_requires_a_new_proof_on_the_new_base(self):
        def advance():
            self.new = self.change("main", "new", "new", self.base)
        self.during = advance
        self.ship(1, self.heads[1])
        self.assertEqual(len(self.runs), 2)
        self.assertEqual(self.git("rev-parse", "main~3"), self.new)
        self.assertEqual(self.git("show", "main:new"), "new")
        self.assertEqual([self.git("rev-parse", "main^{tree}")], self.runs[-1])

    def test_head_moving_mid_run_removes_only_that_rider_and_rechecks(self):
        self.during = lambda: self.change("pr-2", "new", "new", self.heads[2])
        self.shipped(1, 3)
        self.assertEqual(len(self.runs), 2)
        self.assertIn("head moved", self.result(2)["error"])
        self.assertEqual(self.git("show", "pr-2:new"), "new")

    def test_findings_arriving_in_shared_ci_go_back_to_the_builder(self):
        self.during = lambda: setattr(self, "finding", 2)
        self.shipped(1, 3)
        self.assertIn("findings", self.result(2)["error"])

    def test_a_completed_run_can_precede_its_final_job_without_restarting_ci(self):
        jobs = self.ops["jobs_for"]
        calls = []

        def arriving(run_id, attempt):
            calls.append((run_id, attempt))
            return [] if len(calls) == 1 else jobs(run_id, attempt)

        with patch.dict(self.ops, jobs_for=arriving), patch("time.sleep"):
            self.shipped(1, 2, 3)
        self.assertEqual(len(self.runs), 1)
        self.assertEqual(calls, [(1, 1), (1, 1)])

    def test_a_green_run_with_the_wrong_tree_falls_back_for_every_caller(self):
        self.missing_stamp = True
        self.ship(1, self.heads[1])
        self.assertEqual(self.solo, ["pulls/1/merge"])
        self.assertEqual(self.git("rev-parse", "main"), self.base)
        for n in (2, 3):
            self.assertIn("one PR at a time", self.result(n)["fallback"])

    def test_a_push_in_the_last_gap_rejects_all_ref_updates(self):
        publish = self.ops["publish"]

        def race(main, candidate):
            self.change("pr-3", "last", "push", self.heads[3])
            publish(main, candidate)

        with patch.dict(self.ops, publish=race):
            self.ship(1, self.heads[1])
        self.assertEqual(self.git("rev-parse", "main"), self.base)
        self.assertEqual(self.git("rev-parse", "pr-2"), self.heads[2])
        self.assertEqual(self.git("show", "pr-3:last"), "push")
        self.assertEqual(self.solo, ["pulls/1/merge"])

    def test_a_late_push_after_preparation_restores_other_heads_and_preserves_the_new_push(self):
        push = self.ops["push_refs"]

        def race(changes):
            if changes[0][0] == "main":
                self.change("pr-3", "last", "push", self.heads[3])
            push(changes)

        with patch.dict(self.ops, push_refs=race):
            self.ship(1, self.heads[1])
        self.assertEqual(self.git("rev-parse", "main"), self.base)
        self.assertEqual(self.git("rev-parse", "pr-1"), self.heads[1])
        self.assertEqual(self.git("rev-parse", "pr-2"), self.heads[2])
        self.assertEqual(self.git("show", "pr-3:last"), "push")
        self.assertEqual(set(self.bases.values()), {"main"})
        self.assertEqual(self.solo, ["pulls/1/merge"])

    def test_an_unconfirmed_merge_is_reported_only_to_that_caller_and_never_merged_again(self):
        self.closed = 2
        self.ship(1, self.heads[1])
        self.assertIn("did not confirm", self.result(2)["error"])
        self.assertIn("done", self.result(3))
        self.assertEqual(self.rollouts, [self.git("rev-parse", "main")])
        self.assertFalse(self.solo)

    def test_a_held_release_can_resume_at_the_shared_tip_from_an_earlier_squash(self):
        self.held = True
        with self.assertRaisesRegex(SystemExit, "Rollout unverified"):
            self.ship(1, self.heads[1])
        tip = self.git("rev-parse", "main")
        self.assertIn(tip, self.result(2)["error"])
        self.held = False
        merge = self.git("rev-parse", "main~2")
        data = dict(state="MERGED", headRefOid=merge, mergeCommit=dict(oid=merge), baseRefName="main")
        with patch.dict(self.ops, read=lambda *args, **kw: (data, "SUCCESS")):
            self.ops["resume"](self.local, 1, self.heads[1], data)
        self.assertEqual(self.rollouts, [tip, tip])
        self.assertEqual(len(self.runs), 1)

    def test_the_daily_report_counts_each_verified_pr_once_and_excludes_old_or_pending_rows(self):
        for number, age in enumerate([1, 3, 5, 90000]):
            row = dict(number=number, queued=age, ci=2 * age, rollout=age + 4, verified=self.ops["time"].time() - age)
            self.ops["save"](self.local, row)
            self.ops["save"](self.local, row)
        self.ops["save"](self.local, dict(number=5, merged=9))
        self.ops["stats"]()
        output = self.output.getvalue()
        self.assertIn("3 verified PRs", output)
        self.assertIn("median queued=3 ci=6 rollout=7", output)
        self.assertIn("worst queued=5 ci=10 rollout=9", output)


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
