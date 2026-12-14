"""Keep review pictures out of Git. The three country rasters are world inputs."""
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[3]
WORLD = {f"packages/world/data/{name}.png" for name in ("ground", "height", "sites")}
IMAGES = set("png apng jpg jpeg jpe jfif gif webp avif heic heif bmp svg svgz ico tif tiff jxl".split())


def image(name):
    if name in WORLD:
        return False
    if name.rsplit("/", 1)[-1].rsplit(".", 1)[-1].lower() in IMAGES and "." in Path(name).name:
        return True
    # A renamed screenshot is still a screenshot. Never follow links out of the checkout.
    path = ROOT / name
    if path.is_symlink() or not path.is_file():
        return False
    with path.open("rb") as file:
        header = file.read(16)
    return (header.startswith((b"\x89PNG\r\n\x1a\n", b"\xff\xd8\xff", b"GIF87a", b"GIF89a"))
            or header[8:12] == b"WEBP" and header[:4] == b"RIFF"
            or header[4:12] in (b"ftypavif", b"ftypheic"))


# Check the merge tree in CI. Locally include what git add -A would pick up next.
names = subprocess.check_output(["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=ROOT)
bad = [name for raw in names.split(b"\0") if raw and image(name := os.fsdecode(raw))]
if bad:
    print("Keep pictures outside the checkout. Only the ground, height and sites PNGs in packages/world/data belong in Git.", file=sys.stderr)
    for name in bad:
        print(f"  {name!r}", file=sys.stderr)
    sys.exit(1)
