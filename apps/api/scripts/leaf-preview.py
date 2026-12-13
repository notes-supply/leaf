"""Rehearse a Works yard against a committed tree using a disposable test account."""
import argparse
from io import BytesIO
import os
from pathlib import Path
import runpy
import socket
import subprocess
import sys
import tarfile
import tempfile
import time

gate = runpy.run_path(str(Path(__file__).with_name("leaf-gate.py")))
git, kube = gate["git"], gate["kube"]

# The published image includes the API dependencies, but excludes all tests. Install just
# the requested sources, using the local rehearsal's entry point on older revisions.
INSTALL = """
import { mkdirSync, readdirSync, symlinkSync } from "node:fs";
const bytes = Buffer.from(await Bun.stdin.arrayBuffer());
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
const [number, port, advance, outposts] = process.argv.slice(1);
const files = readdirSync("yards").filter(f => f.endsWith(".json")).sort();
const name = files[Number(number)-1];
if (!name) process.exit(2);
const path = "/work/yards/" + name;
const F = await import("./src/packages/factory/src/index.ts");
const R = await import("./src/packages/factory/review/exact.ts");
const yard = F.FACTORY.decode(R.forgetting(R.yardText(path)), R.landsBeside(path));
if (!yard) process.exit(2);
const next = advance === "hour" ? R.anHour(yard).y : yard;
if (!next) process.exit(2);
next.at = Date.now();
await Bun.write(path,F.FACTORY.encode(next));
const server = Bun.spawn(["bun","apps/api/test/play.ts",port,"public"], {
  cwd: "/work/src", env: {...process.env, LEAF_PREVIEW_YARD:path, WORLD_OUTPOSTS:outposts, WORLD_OPEN:outposts},
  stdin:"ignore", stdout:"ignore", stderr:"ignore"
});
process.exit(await server.exited);
"""


def bundle(sha):
    # No player data here. Only source and public assets cross the wire.
    with tempfile.TemporaryDirectory() as work:
        root = Path(work)
        source = git("archive", sha, "apps", "packages", "package.json", "tsconfig.base.json")
        with tarfile.open(fileobj=BytesIO(source)) as archive:
            archive.extractall(root, filter="data")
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


def serve(args):
    git("fetch", "--quiet", "origin", "main")
    sha = gate["revision"](args.revision)
    payload = bundle(sha)
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    with gate["session"](seconds=900, cores=2) as pod:
        kube("exec", "-i", pod, "-c", "gate", "--", "bun", "-e", INSTALL, data=payload)
        base = [*gate["KUBE"], "--request-timeout=905s"]
        cmd = [*base, "exec", pod, "-c", "gate", "--", "bun", "-e", SERVE, str(args.yard),
               port, "hour" if args.hour else "now", "1" if args.outposts else "0"]
        server = subprocess.Popen(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
            print(f"{sha[:10]} {url}/sign-in?return_to=/play/works/  (private, 15 min maximum)", flush=True)
            while server.poll() is None and forward.poll() is None:
                time.sleep(1)
        finally:
            for child in (forward, server):
                if child is not None:
                    child.terminate()
                    child.wait(timeout=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("revision")
    parser.add_argument("--yard", type=int, default=1)
    parser.add_argument("--hour", action="store_true")
    parser.add_argument("--outposts", action="store_true")
    try:
        args = parser.parse_args()
        if args.yard < 1:
            parser.error("yard ordinals start at 1")
        serve(args)
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Could not run a preview. Check dependencies, thasus access and the shared gate slot.")
