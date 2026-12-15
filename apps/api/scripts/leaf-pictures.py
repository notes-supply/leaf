"""Take native before and after pictures with the Works review tools."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import runpy
import shutil
import struct
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[3]
REVIEW = ROOT / "apps/works/review"
PLAN = REVIEW / "pictures.ts"
CACHE = Path(os.environ.get("XDG_CACHE_HOME", Path.home() / ".cache")) / "leaf-pictures"
SIZES = {360: (800, 2), 412: (915, 2), 1440: (900, 1), 1920: (1080, 1), 2000: (749, 1),
         2048: (1006, 2), 3440: (1305, 1)}
ENGINES = ("chromium", "firefox")
gate = runpy.run_path(str(Path(__file__).with_name("leaf-gate.py")))


def read(*cmd):
    return subprocess.check_output(cmd, cwd=ROOT, text=True).strip()


def dimensions(path):
    with path.open("rb") as f:
        header = f.read(24)
    if len(header) != 24 or not header.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError(f"No PNG from {path.name}")
    return struct.unpack(">II", header[16:])


def frames(where, engines, widths):
    for engine in engines:
        for w in widths:
            h, scale = SIZES[w]
            yield engine, w, (w * scale, h * scale), where / engine / f"ui-{w}.png"


def complete(where, engines, widths):
    try:
        return all(dimensions(path) == size for _, _, size, path in frames(where, engines, widths))
    except (OSError, ValueError):
        return False


def driver_key(engines, cards=False):
    # Both sides use this checkout's fixtures. Include their transitive imports as
    # well as the separate browser processes, so editing a stage retires its pictures.
    h = hashlib.sha256()
    for part in (str(engines), str(cards), read("bun", "--revision"), os.getenv("RENDER", ""), os.getenv("DRIVE_ANGLE", ""),
                 *(read(browser, "--version") for browser in engines)):
        h.update(part.encode() + b"\0")
    for src in (Path(__file__), REVIEW / "real-firefox.ts", ROOT / "packages/kit/tools/drive.ts",
                ROOT / "packages/kit/tools/browser.ts"):
        h.update(src.read_bytes())
    h.update(subprocess.check_output(["bun", "build", "--target=bun", PLAN], cwd=ROOT))
    return h


def picture_key(driver, sha, view, widths):
    h = driver.copy()
    h.update(f"{sha}/{view}/{sizes(widths)}".encode())
    return CACHE / "frames" / h.hexdigest()


def prepare(sha, tree):
    tree.mkdir()
    with subprocess.Popen(["git", "archive", sha], cwd=ROOT, stdout=subprocess.PIPE) as archive:
        subprocess.run(["tar", "-xf", "-", "-C", tree], stdin=archive.stdout, check=True)
    if archive.returncode:
        raise RuntimeError("Could not export the requested revision")
    subprocess.run(["bun", "install", "--frozen-lockfile"], cwd=tree, check=True, stdout=subprocess.DEVNULL)


def sizes(widths):
    return ",".join(f"{w}x{SIZES[w][0]}x{SIZES[w][1]}" for w in widths)


def shoot(sha, view, engines, widths, dest, cards=False):
    started = time.monotonic()
    with tempfile.TemporaryDirectory() as tmp:
        tree = Path(tmp) / "tree"
        prepare(sha, tree)
        subprocess.run(["bun", PLAN, view, tree, tmp, sizes(widths), ",".join(engines)], cwd=ROOT, check=True,
                       env={**os.environ, "LEAF_PAGE_BUILD": sha, "BUN_RUNTIME_TRANSPILER_CACHE_PATH": "0",
                            "LEAF_PICTURE_CARDS": "1" if cards else ""})
        if not complete(Path(tmp), engines, widths):
            raise RuntimeError("Missing picture or wrong size. No pair made.")
        for engine, _, _, path in frames(Path(tmp), engines, widths):
            target = dest / engine / path.name
            target.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.TemporaryDirectory(dir=target.parent) as staging:
                temp = Path(staging) / path.name
                shutil.copyfile(path, temp)
                os.replace(temp, target)
        for engine in engines:
            results = (Path(tmp) / engine / "results.ndjson").read_text().splitlines()
            measured = [json.loads(line) for line in results if line.startswith('{"textFit":')]
            if [r["textFit"] for r in measured] != widths:
                raise RuntimeError(f"Missing {engine} text measurements")
            if cards:
                bounds = [json.loads(line) for line in results if line.startswith('{"cardFit":')]
                if [r["cardFit"] for r in bounds] != widths:
                    raise RuntimeError(f"Missing {engine} card measurements")
                for w, box in zip(widths, bounds, strict=True):
                    path = Path(tmp) / engine / f"end-{w}.png"
                    if dimensions(path) != dimensions(path.with_name(f"ui-{w}.png")):
                        raise RuntimeError(f"Wrong size for {path.name}")
                    shutil.copyfile(path, dest / engine / path.name)
                    (dest / engine / f"card-{w}.json").write_text(json.dumps(box))
            (dest / engine / "text-fit.json").write_text(json.dumps(measured, indent=2))
    print(f"{sha[:10]} captured in {time.monotonic()-started:.1f}s", flush=True)


def private_pair(args, commits, engines, widths):
    # Both sides run in the same disposable Job. Never put real pictures into the
    # reusable synthetic frames or the directory a builder might publish.
    preview = runpy.run_path(str(Path(__file__).with_name("leaf-preview.py")))
    runtime = Path(os.environ["XDG_RUNTIME_DIR"])
    with tempfile.TemporaryDirectory() as tmp:
        sides = [(sha, Path(tmp) / sha) for sha in commits]
        with gate["session"](seconds=300, cores=2, preview=args.preview) as pod:
            for sha, dest in sides:
                with preview["opened"](pod, sha, args.hour) as (url, _, _):
                    # Only one browser may own the test account's live connection.
                    for engine in engines:
                        result = subprocess.run(["bun", PLAN, "yard", ROOT, dest, sizes(widths), engine, url],
                                                cwd=ROOT, capture_output=True)
                        if result.returncode:
                            raise RuntimeError(f"Private {engine} capture failed on {sha[:10]}")
                if not complete(dest, engines, widths):
                    raise RuntimeError("Missing or incorrectly sized private picture")
                print(f"{sha[:10]} captured privately", flush=True)
        sheets("yard", engines, widths, sides, private=runtime)


def card_crop(measurements, size, ratio):
    # The card may move as well as grow. Keep both positions, including any
    # subpixel at the outer edge, in one rectangle in screenshot pixels.
    boxes = [m[key] for m in measurements for key in ("before", "end")]
    x, y = size
    left = max(0, math.floor((min(b["left"] for b in boxes) - 6) * ratio))
    top = max(0, math.floor((min(b["top"] for b in boxes) - 6) * ratio))
    right = min(x, math.ceil((max(b["right"] for b in boxes) + 6) * ratio))
    bottom = min(y, math.ceil((max(b["bottom"] for b in boxes) + 6) * ratio))
    return right - left, bottom - top, left, top


def card_pair(file, sides, engine, w, size, ratio, font):
    frames = [directory / engine for _, directory in sides]
    boxes = [json.loads((d / f"card-{w}.json").read_text()) for d in frames]
    if boxes[0].get("land") != boxes[1].get("land"):
        raise RuntimeError(f"Different land on the two sides of {engine} at {w}px")
    width, height, left, top = card_crop(boxes, size, ratio)
    bottom = any(b["moved"] for b in boxes)
    args = ["magick", "-limit", "thread", "2", "-font", font, "-pointsize", "18",
            "-gravity", "west", "-fill", "#f7f5eb"]
    for title, (sha, _), source, box in zip(("Before", "After"), sides, frames, boxes, strict=True):
        args.append("(")
        for part in ("ui", "end") if bottom else ("ui",):
            label = f"{title}  {sha[:10]}   {engine}  {w} px"
            if part == "end":
                label = "Scrolled to the bottom" if box["moved"] else "Same view"
            args.extend(["(", "-size", f"{width}x52", "xc:#171920", "-gravity", "west", "-annotate", "+16+0", label, ")",
                         "(", source / f"{part}-{w}.png", "-gravity", "northwest",
                         "-crop", f"{width}x{height}+{left}+{top}", "+repage", ")"])
        args.extend(["-append", ")"])
    file.parent.mkdir(exist_ok=True)
    subprocess.run([*args, "+append", "-strip", file], check=True)
    if dimensions(file) != (width * 2, (height + 52) * (2 if bottom else 1)):
        raise RuntimeError("Card pair changed the size of the pictures")


def sheets(view, engines, widths, sides, private=None, cards=False):
    out = Path(tempfile.mkdtemp(prefix="leaf-private-" if private else view + "-", dir=private or CACHE))
    font = read("fc-match", "-f", "%{file}", "monospace")
    for engine, w, (x, y), _ in frames(out, engines, widths):
        h, ratio = SIZES[w]
        args = ["magick", "-limit", "thread", "2", "-font", font, "-pointsize", "18",
                "-background", "#171920", "-fill", "#f7f5eb", "-gravity", "west"]
        for title, (sha, directory) in zip(("Before", "After"), sides, strict=True):
            label = f"{title}  {sha[:12]}   {engine}  {w}x{h} @{ratio}x   {view}"
            if private:
                label = "PRIVATE  " + label
            args.extend(["(", "-size", f"{x}x52", "xc:#171920", "-annotate", "+16+0", label,
                         directory / engine / f"ui-{w}.png", "-append", ")"])
        file = out / f"{view}-{engine}-{w}.png"
        subprocess.run([*args, "+append", "-strip", file], check=True)
        if dimensions(file) != (x * 2, y + 52):
            raise RuntimeError("Sheet changed the size of the pictures")
        if cards:
            card_pair(out / "cards" / file.name, sides, engine, w, (x, y), ratio, font)
    print(f"{len(widths)*len(engines)} native pairs in {out}")
    if cards:
        print(f"Whole cards and last rows in {out / 'cards'}")
    if private:
        print("PRIVATE. Inspect at 100% on this machine. Never publish. Remove when done.")
        return
    print("Inspect at 100% before sharing. Only synthetic pictures belong in a secret gist.")
    for label, (sha, directory) in zip(("Before", "After"), sides, strict=True):
        issues = 0
        for engine in engines:
            report = directory / engine / "text-fit.json"
            shutil.copyfile(report, out / f"{label.lower()}-{engine}.json")
            for r in json.loads(report.read_text()):
                count = len(r["findings"])
                issues += count
                print(f"{sha[:10]} {engine} {r['textFit']}: {count} layout faults over {r['lines']} lines, {r['links']} links, "
                      f"{r['steps']} studies and {r['details']} detail cards")
        print(f"{label}: {issues} layout faults")
    if issues:
        raise RuntimeError(f"Text or links cross a box or overlap. See after-*.json in {out}")


def main():
    os.umask(0o077)
    os.environ.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
    parser = argparse.ArgumentParser(prog="./leaf pictures", description=__doc__)
    parser.add_argument("view", choices=read("bun", PLAN, "--list").split())
    parser.add_argument("--base", default="origin/main", help="left commit (default origin/main)")
    parser.add_argument("--head", default="HEAD", help="right commit (default HEAD)")
    parser.add_argument("--widths", default="360,412,1440,1920")
    parser.add_argument("--browser", choices=ENGINES)
    parser.add_argument("--cards", action="store_true", help="also pair the complete pinned cards and their last rows")
    parser.add_argument("--refresh", action="store_true", help="reshoot even cached sides")
    parser.add_argument("--preview", type=int, metavar="N", help="yard only, private ./leaf preview snapshot number N")
    parser.add_argument("--hour", action="store_true", help="replay an hour on each private side")
    parser.add_argument("--batch", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.preview is not None:
        if args.cards:
            parser.error("--cards is only for synthetic pictures")
        if args.preview < 1 or args.view != "yard" or os.getenv("CI") or not Path(os.environ["XDG_RUNTIME_DIR"]).is_dir():
            parser.error("--preview needs yard, a positive number and a local desktop session outside CI")
    elif args.hour:
        parser.error("--hour needs --preview")
    widths = list(dict.fromkeys(int(n) for n in args.widths.split(",")))
    if not widths or not all(n in SIZES for n in widths):
        parser.error("use widths from " + ",".join(map(str, SIZES)))
    engines = (args.browser,) if args.browser else ENGINES
    os.environ["PATH"] = str(Path(read("bun", "-e", "console.log(process.execPath)")).parent) + ":" + os.environ["PATH"]
    commits = [gate["revision"](ref) for ref in (args.base, args.head)]
    if commits[0] == commits[1]:
        parser.error("both commits are identical. Give --base HEAD^ or another revision.")
    sides = []
    if not args.preview:
        driver = driver_key(engines, args.cards)
        sides = [(sha, picture_key(driver, sha, args.view, widths)) for sha in commits]
    def cached(d):
        if args.cards and not all((d / e / f"card-{w}.json").is_file() and (d / e / f"end-{w}.png").is_file()
                                  for e in engines for w in widths):
            return False
        return complete(d, engines, widths) and all((d / engine / "text-fit.json").is_file() for engine in engines)
    if not args.batch and (args.preview or args.refresh or any(not cached(d) for _, d in sides)):
        # Pin the two revisions before entering the shared queue, even when main advances.
        # Synthetic pairs fit the short batch slot. Keep the larger allowance for a private replay.
        memory = "7G" if args.preview else "4G"
        os.execvp("sequoia-heavy", ["sequoia-heavy", "--memory", memory, "--seconds", "300", "--",
                  sys.executable, __file__, *sys.argv[1:], "--batch", "--base", commits[0], "--head", commits[1]])
    if args.preview:
        return private_pair(args, commits, engines, widths)
    for sha, dest in sides:
        if not args.refresh and cached(dest):
            print(f"{sha[:10]} reused", flush=True)
        else:
            shoot(sha, args.view, engines, widths, dest, args.cards)
    sheets(args.view, engines, widths, sides, cards=args.cards)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as e:
        sys.exit(f"Could not finish pictures: {e}")
