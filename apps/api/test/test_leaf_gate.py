"""Run the fixed reader and result filter with synthetic data, without Kubernetes."""
import json
from pathlib import Path
import runpy
import sqlite3
import subprocess
import tempfile
import unittest
from unittest.mock import patch


GATE = runpy.run_path(str(Path(__file__).parents[1] / "scripts/leaf-gate.py"))


class Job(unittest.TestCase):
    def test_only_the_tool_collector_setting_reaches_snapshot_and_runner(self):
        for options in ({}, {"tables": ["ledger"]}, {"preview": 1}):
            job = GATE["job"]("image", "node", "ticket", **options)
            pod = job["spec"]["template"]["spec"]
            for container in pod["initContainers"] + pod["containers"]:
                self.assertEqual(container["env"], [
                    {"name": "BUN_JSC_useStochasticMutatorScheduler", "value": "0"},
                ])


class DryRun(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.bun = subprocess.check_output(["bun", "-e", "console.log(process.execPath)"], text=True).strip()
        self.source = self.root / "source.db"
        db = sqlite3.connect(self.source)
        self.addCleanup(db.close)
        db.executescript("""
            PRAGMA journal_mode=WAL;
            CREATE TABLE ledger (amount INTEGER);
            INSERT INTO ledger VALUES (25);
            CREATE TABLE regions (picture BLOB);
            INSERT INTO regions VALUES (x'00FF');
            CREATE TABLE unrelated (detail TEXT);
        """)
        (self.root / "src").mkdir()

    def snapshot(self, *tables):
        args = {"tables": tables, "source": self.source.as_uri() + "?mode=ro"}
        program = "const {tables, source} = " + json.dumps(args) + ";\n" + GATE["DRY_SNAPSHOT"]
        return subprocess.run([self.bun, "-e", program], cwd=self.root, capture_output=True)

    def report(self, body):
        (self.root / "src/check.ts").write_text(body)
        return subprocess.run([self.bun, "-e", GATE["DRY_RUN"], "check.ts", "entries", "coins"],
                              cwd=self.root, capture_output=True, text=True)

    def test_selected_tables_wal_and_blobs(self):
        self.assertEqual(self.snapshot("ledger", "regions", "pending?").returncode, 0)
        db = sqlite3.connect(self.root / "snapshot.db")
        self.addCleanup(db.close)
        self.assertEqual(db.execute("SELECT picture FROM regions").fetchone(), (b"\x00\xff",))
        self.assertEqual(db.execute("SELECT count(*) FROM sqlite_schema WHERE type='table'").fetchone(), (2,))
        result = self.report("""
            import { Database } from "bun:sqlite";
            const db = new Database(process.argv[2], { readonly: true });
            console.error("fixture detail");
            console.log(JSON.stringify(db.query("SELECT sum(amount) AS coins, count(*) AS entries FROM ledger").get()));
        """)
        self.assertEqual((result.returncode, result.stdout, result.stderr), (0, "[1,25]\n", ""))

    def test_missing_required_table_fails(self):
        self.assertNotEqual(self.snapshot("ledger", "pending").returncode, 0)

    def test_failed_check_keeps_numeric_totals_and_failure_status(self):
        result = self.report('console.log(JSON.stringify({coins:2, entries:1})); process.exitCode = 1;')
        self.assertEqual((result.returncode, result.stdout), (1, "[1,2]\n"))

    def test_crash_reports_source_locations_without_runtime_text(self):
        body = """console.error("fixture detail".repeat(10000));
function decode(){throw new Error("Cannot read yard");}
decode();"""
        result = self.report(body)
        self.assertEqual((result.returncode, result.stderr), (3, ""))
        self.assertNotIn("fixture detail", result.stdout)
        with patch.dict(GATE["exception_tail"].__globals__, git=lambda *args: body.encode()):
            report = GATE["exception_tail"]("HEAD", result.stdout)
        self.assertIn("Cannot read yard", report)
        self.assertIn("at check.ts:2:", report)
        self.assertIn("at check.ts:3:", report)

    def test_crash_after_counts_withholds_dynamic_message_and_rows(self):
        body = """console.log(JSON.stringify({coins:2, entries:1}));
const row = "fixture detail";
throw Error(row);"""
        result = self.report(body)
        self.assertEqual((result.returncode, result.stderr), (3, ""))
        self.assertNotIn("fixture detail", result.stdout)
        with patch.dict(GATE["exception_tail"].__globals__, git=lambda *args: body.encode()):
            report = GATE["exception_tail"]("HEAD", result.stdout)
        self.assertIn("dynamic message withheld", report)
        self.assertIn("at check.ts:3:", report)

    def test_bad_output_never_crosses_the_boundary(self):
        for body in [
            'console.error("fixture detail"); process.exit(1);',
            'console.log("fixture detail")',
            'console.log(JSON.stringify({entries:1,coins:2,other:3}))',
            'console.log(JSON.stringify({entries:1,coins:"fixture detail"}))',
            'console.log(JSON.stringify({entries:1,coins:[2]}))',
            'console.log(JSON.stringify({entries:1,coins:-1}))',
            'console.log(JSON.stringify({entries:1,coins:1.5}))',
            'console.log(JSON.stringify({entries:1,coins:2**53}))',
            'console.log(JSON.stringify({entries:1,coins:2})); console.log("fixture detail")',
        ]:
            with self.subTest(body=body):
                result = self.report(body)
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual((result.stdout, result.stderr), ("", ""))
