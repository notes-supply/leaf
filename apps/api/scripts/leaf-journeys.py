"""Run a Works visit on the play server, using the current tree or a named revision."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import runpy
import signal
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[3]
PLAN = ROOT / "apps/works/review/works.journey.ts"


def run_visit(command, engine, part, row, timeout, deadline, startup=60):
    # A wedged browser cannot report its own deadline. Keep the last row outside
    # the browser and stop the private server and driver along with the plan.
    env = {**os.environ, "LEAF_JOURNEY_ROW": str(row)}
    stages = {Path(f"{row}.serving"): "loading the journey", Path(f"{row}.starting"): "launching the browser"}
    started = time.monotonic()
    with subprocess.Popen(command, cwd=ROOT, env=env, start_new_session=True) as visit:
        # The driver creates this file at the first row. A cold browser can
        # spend 53 seconds opening Town before the first press on a hosted runner.
        until = min(started + startup, deadline)
        while not row.exists() and time.monotonic() < until:
            for path, stage in stages.items():
                current = path.read_text() if path.exists() else ""
                if current and current != stage:
                    stages[path] = current
                    print(f"{engine} startup +{time.monotonic() - started:.1f}s {current}", flush=True)
            try:
                return visit.wait(0.1)
            except subprocess.TimeoutExpired:
                pass
        now = time.monotonic()
        playing = row.exists()
        if playing:
            print(f"{engine} ready in {now - started:.1f}s", flush=True)
            until = min(now + timeout, deadline)
        try:
            return visit.wait(max(0, until - now))
        except subprocess.TimeoutExpired:
            os.killpg(visit.pid, signal.SIGKILL)
            where = f"on row: {row.read_text()}" if playing else "during startup (" + ", ".join(stages.values()) + ")"
            elapsed = time.monotonic() - (now if playing else started)
            print(f"{engine} Works journey ({part}) timed out after {elapsed:.0f}s {where}",
                  file=sys.stderr, flush=True)
            return 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", help="build the game at this revision and use today's journey")
    parser.add_argument("--browser", choices=["chromium", "firefox", "both"], default="both")
    select = parser.add_mutually_exclusive_group()
    select.add_argument("--list", action="store_true", help="list the visits CI runs side by side")
    select.add_argument("--part", help="play one visit from --list or the local Sky tour (--part tour)")
    select.add_argument("--home", action="store_true", help="just enter and leave through the Town door")
    parser.add_argument("--phone", choices=["360", "412"], help="play by touch in a portrait window of this width")
    args = parser.parse_args()
    if args.phone and args.part:
        parser.error("--phone plays the full touch visit. Use --part phone for the first touch alone.")
    if args.list or args.part is not None:
        names = json.loads(subprocess.check_output(["bun", PLAN, "--list"], cwd=ROOT))
        if args.list:
            # Keep the telescope visit local until we know why the leading
            # yard's card sometimes fails to open on hosted browsers (#1057).
            print(json.dumps([name for name in names if name != "tour"]))
            return 0
        if args.part not in names:
            parser.error("choose a visit: " + ", ".join(names))
        os.environ["LEAF_JOURNEY_PART"] = args.part
    if args.phone:
        os.environ["LEAF_JOURNEY_PHONE"] = args.phone
    if args.home:
        os.environ["LEAF_JOURNEY_HOME"] = "1"
    part = args.part or ("home" if args.home else args.phone or "full")
    together = part == "full" and args.browser == "both" and not os.getenv("LEAF_JOURNEY_PICTURES")
    if not os.environ.get("GITHUB_ACTIONS") and not os.environ.get("LEAF_JOURNEY_BATCH"):
        # A combined visit still holds a single short batch slot.
        os.execvpe("sequoia-heavy", ["sequoia-heavy", "--memory", "4G" if together else "3G", "--seconds", "300", "--",
                                     sys.executable, __file__, *sys.argv[1:]], {**os.environ, "LEAF_JOURNEY_BATCH": "1"})
    deadline = time.monotonic() + 290
    with tempfile.TemporaryDirectory() as tmp:
        tree = ROOT
        if args.ref:
            pictures = runpy.run_path(str(Path(__file__).with_name("leaf-pictures.py")))
            bun = pictures["read"]("bun", "-e", "console.log(process.execPath)")
            os.environ["PATH"] = str(Path(bun).parent) + ":" + os.environ["PATH"]
            tree = Path(tmp) / "tree"
            sha = pictures["read"]("git", "rev-parse", "--verify", "--end-of-options", args.ref + "^{commit}")
            print(f"Playing {sha}", flush=True)
            pictures["prepare"](sha, tree)
        public = Path(tmp) / "public"
        subprocess.run(["bun", "packages/kit/tools/build-pages.ts", public], cwd=tree, check=True)
        engines = ["chromium", "firefox"] if args.browser == "both" else [args.browser]

        def play(engine):
            if deadline - time.monotonic() < 1:
                sys.exit(f"No time left in the batch to start {engine} ({part}).")
            return run_visit(["bun", PLAN, tree, public, engine], engine, part, Path(tmp) / engine,
                             240 if part == "full" else 120, deadline)

        with ThreadPoolExecutor(max_workers=2 if together else 1) as pool:
            results = list(pool.map(play, engines))
        return int(any(results))


if __name__ == "__main__":
    sys.exit(main())
