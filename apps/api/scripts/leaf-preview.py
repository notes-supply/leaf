"""Rehearse a Works yard against a committed tree using a disposable test account."""
import argparse
import base64
from contextlib import contextmanager
from io import BytesIO
import json
import os
from pathlib import Path
import runpy
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.parse import quote

gate = runpy.run_path(str(Path(__file__).with_name("leaf-gate.py")))
git, kube = gate["git"], gate["kube"]

# The published image includes the API dependencies, but excludes all tests. Install just
# the requested sources, using the local rehearsal's entry point on older revisions.
INSTALL = """
import { mkdirSync, readdirSync, rmSync, symlinkSync } from "node:fs";
const bytes = Buffer.from(await Bun.stdin.arrayBuffer());
rmSync("src", { recursive: true, force: true });
await new Bun.Archive(bytes).extract("src");
mkdirSync("src/node_modules/@sequoia-leaf", { recursive: true });
for (const name of readdirSync("src/packages")) {
  symlinkSync("../../packages/" + name, "src/node_modules/@sequoia-leaf/" + name);
}
for (const name of ["effect","@effect"]) {
  symlinkSync("/app/apps/api/node_modules/" + name, "src/node_modules/" + name);
}
"""

SERVE = """
import { readdirSync } from "node:fs";
const [port, advance, outposts] = process.argv.slice(1);
const path = "/work/yards/yard.json";
const regions = readdirSync("/work/regions").length;
const F = await import("./src/packages/factory/src/index.ts");
const R = await import("./src/packages/factory/review/exact.ts");
const yard = F.FACTORY.decode(R.forgetting(R.yardText(path)), R.landsBeside(path));
if (!yard) process.exit(2);
const next = advance === "hour" ? R.anHour(yard).y : yard;
if (!next) process.exit(2);
next.at = Date.now();
// A second revision must see the same input, even after an hour's rehearsal.
const staged = "/work/yards/current.preview";
await Bun.write(staged,F.FACTORY.encode(next));
const claim = {home: await Bun.file("/work/yards/home").json(), outposts: next.outposts.map(o => o.site)};
await Bun.write("/work/yards/claims", JSON.stringify(claim));
const server = Bun.spawn(["bun","apps/api/test/play.ts",port,"public",
  "--world","0","--regions","/work/regions:"+regions], {
  cwd: "/work/src", env: {...process.env, LEAF_PREVIEW_YARD:staged, WORLD_OUTPOSTS:outposts},
  stdin:"ignore", stdout:"ignore", stderr:"ignore"
});
// End this server before the next extraction into the same disposable Job.
void Bun.stdin.text().then(() => server.kill());
process.exit(await server.exited);
"""


# The page embeds the first region. Build it and the API against the same public
# files from the signed image, even if a revision changes the map.
MAP_FILES = ("world.json", "ground.png", "sites.png", "height.png")
PUBLIC_MAP = """
import { readFileSync } from "node:fs";
const files = process.argv.slice(1).map(name => readFileSync("/app/packages/world/data/" + name, "base64"));
console.log(JSON.stringify(files));
"""


def bundle(pod, sha):
    # No player data here. Only source and public assets cross the wire.
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        source = git("archive", sha, "apps", "packages", "package.json", "tsconfig.base.json")
        with tarfile.open(fileobj=BytesIO(source)) as archive:
            archive.extractall(root, filter="data")
        files = kube("exec", pod, "-c", "gate", "--", "bun", "-e", PUBLIC_MAP, *MAP_FILES)
        for name, body in zip(MAP_FILES, json.loads(files), strict=True):
            (root / "packages/world/data" / name).write_bytes(base64.b64decode(body, validate=True))
        modules = root / "node_modules"
        (modules / "@sequoia-leaf").mkdir(parents=True)
        for package in (root / "packages").iterdir():
            if package.is_dir():
                (modules / "@sequoia-leaf" / package.name).symlink_to(package)
        (modules / "@discord").symlink_to(gate["ROOT"] / "packages/kit/node_modules/@discord")
        bun = subprocess.check_output(["bun", "-e", "console.log(process.execPath)"], cwd=gate["ROOT"], text=True).strip()
        subprocess.run([bun, "packages/kit/tools/build-pages.ts", "public"], cwd=root,
                       check=True, stdout=subprocess.DEVNULL, env={**os.environ, "LEAF_PAGE_BUILD": sha})
        for name in ("apps/api/test/play.ts", gate["EXACT"]):
            (root / name).write_bytes((gate["ROOT"] / name).read_bytes())
        payload = BytesIO()
        with tarfile.open(fileobj=payload, mode="w:gz") as archive:
            for name in ("apps/api", "packages", "public", "package.json", "tsconfig.base.json"):
                archive.add(root / name, arcname=name)
        return payload.getvalue()


@contextmanager
def opened(pod, sha, hour=False, outposts=False):
    """Serve one revision inside the caller's snapshot until the caller closes stdin."""
    payload = bundle(pod, sha)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    kube("exec", "-i", pod, "-c", "gate", "--", "bun", "-e", INSTALL, data=payload)
    base = [*gate["KUBE"], "--request-timeout=905s"]
    cmd = [*base, "exec", "-i", pod, "-c", "gate", "--", "bun", "-e", SERVE,
           port, "hour" if hour else "now", "1" if outposts else "0"]
    server = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    forward = None
    try:
        for _ in range(40):
            if server.poll() is not None:
                sys.exit("Could not start the preview. Check the revision and yard number.")
            probe = 'try { const r=await fetch("http://127.0.0.1:'+port+'/play/works/"); if(r.ok) console.log(1) } catch {}'
            if kube("exec", pod, "-c", "gate", "--", "bun", "-e", probe) == "1":
                break
            time.sleep(1)
        else:
            sys.exit("Preview did not become ready.")
        forward = subprocess.Popen([*base, "port-forward", "--address=127.0.0.1", "pod/" + pod,
                                    port + ":" + port], stdout=subprocess.DEVNULL)
        url = "http://127.0.0.1:" + port
        for _ in range(100):
            if forward.poll() is not None:
                raise RuntimeError("The preview port closed")
            try:
                with socket.create_connection(("127.0.0.1", int(port)), timeout=1):
                    break
            except OSError:
                time.sleep(0.1)
        else:
            raise RuntimeError("The preview port did not open")
        yield url + "/sign-in?return_to=" + quote(url + "/play/works/", safe=""), server, forward
    finally:
        server.stdin.close()
        if forward is not None:
            forward.terminate()
            forward.wait(timeout=5)
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            server.terminate()
            server.wait(timeout=5)
            raise


def serve(args):
    git("fetch", "--quiet", "origin", "main")
    sha = gate["revision"](args.revision)
    ordinal = args.yard if args.yard is not None else (0 if args.outposts else 1)
    with gate["session"](seconds=900, cores=2, preview=ordinal) as pod:
        with opened(pod, sha, args.hour, args.outposts) as (url, server, forward):
            print(f"{sha[:10]} {url}  (private, 15 min maximum)", flush=True)
            while server.poll() is None and forward.poll() is None:
                time.sleep(1)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision")
    parser.add_argument("--yard", type=int, help="exact gate ordinal, default 1 or a settled eligible yard with --outposts")
    parser.add_argument("--hour", action="store_true")
    parser.add_argument("--outposts", action="store_true", help="open gates and fund the test purse")
    try:
        args = parser.parse_args()
        if args.yard is not None and args.yard < 1:
            parser.error("yard ordinals start at 1")
        serve(args)
    except KeyboardInterrupt:
        pass
    except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
        sys.exit("Could not run a preview. Check dependencies, thasus access and the shared gate slot.")
