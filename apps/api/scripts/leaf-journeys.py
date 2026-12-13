"""Run a Works visit on the play server, using the current tree or a named revision."""
import argparse
import os
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[3]
PLAN = ROOT / "apps/works/review/works.journey.ts"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ref", help="build the game at this revision and use today's journey")
    parser.add_argument("--browser", choices=["chromium", "firefox", "both"], default="both")
    parser.add_argument("--home", action="store_true", help="just enter and leave through the Town door")
    parser.add_argument("--phone", choices=["360", "412"], help="play by touch in a portrait window of this width")
    args = parser.parse_args()
    if args.phone:
        os.environ["LEAF_JOURNEY_PHONE"] = args.phone
    if args.home:
        os.environ["LEAF_JOURNEY_HOME"] = "1"
    if not os.environ.get("GITHUB_ACTIONS") and not os.environ.get("LEAF_JOURNEY_BATCH"):
        # One browser at a time. Stay within the short batch slot even for both visits.
        os.execvpe("sequoia-heavy", ["sequoia-heavy", "--memory", "3G", "--seconds", "300", "--",
                                     sys.executable, __file__, *sys.argv[1:]], {**os.environ, "LEAF_JOURNEY_BATCH": "1"})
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
        # CI gives each software-rendered visit its own five-minute job. This bound includes
        # starting the play server. Journey still gives each input two seconds for a frame.
        timeout = 240 if os.environ.get("GITHUB_ACTIONS") else 180
        results = [subprocess.run(["bun", PLAN, tree, public, engine], cwd=ROOT, timeout=timeout).returncode
                   for engine in engines]
        return int(any(results))


if __name__ == "__main__":
    sys.exit(main())
