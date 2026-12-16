import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export function freePort(): number {
  const probe = Bun.listen({ hostname: "127.0.0.1", port: 0, socket: { data: () => undefined } });
  const port = probe.port;
  probe.stop(true);
  return port;
}

type Options = {
  /** Omit to pick a free port, null for no debugger, 0 to let the browser bind one. */
  port?: number | null;
  root?: string;
  env?: Record<string, string | undefined>;
  args?: readonly string[];
  pipeErrors?: boolean;
} & (
  { engine: "chromium" } | { engine: "firefox"; kiosk?: boolean; prefs?: Record<string, string | number | boolean> }
);

const NVIDIA_ICD = "/usr/share/vulkan/icd.d/nvidia_icd.json";

/** Each render node, and whether it is the rig's Radeon 610M. None off Linux. */
function renderNodes(): { node: string; weak: boolean }[] {
  try {
    return readdirSync("/sys/class/drm")
      .filter((name) => /^renderD\d+$/.test(name))
      .sort()
      .map((name) => ({
        node: join("/dev/dri", name),
        weak: /^PCI_ID=1002:13c0$/im.test(readFileSync(join("/sys/class/drm", name, "device/uevent"), "utf8")),
      }));
  } catch {
    return [];
  }
}

/**
 * The rig's Radeon 610M is off limits. On 16 Dec 2026 the machine hard-froze as runs on it began,
 * twice to the second, with nothing in the kernel log. No tool picks it, by name or by default.
 */
export function refuse610m(): void {
  if (process.env.LEAF_GPU === "610m")
    throw new Error(
      "LEAF_GPU=610m is refused: runs on the Radeon 610M hard-froze the rig on 16 Dec. " +
        "Drop it to draw on the other card, or set DRIVE_ANGLE=swiftshader to time a slow one.",
    );
}

/** The card Sway draws on: `RENDER` if given, else the first that is not the 610M. Node numbers swap across boots. */
export function renderNode(): string {
  refuse610m();
  const nodes = renderNodes();
  const node = process.env.RENDER ?? nodes.find((n) => !n.weak)?.node;
  if (!node) throw new Error("No card to draw on but the Radeon 610M: set DRIVE_ANGLE=swiftshader");
  const real = existsSync(node) ? realpathSync(node) : node;
  if (nodes.some((n) => n.weak && n.node === real))
    throw new Error(`RENDER=${node} is the Radeon 610M, which is refused: it hard-froze the rig on 16 Dec`);
  return node;
}

/** A fresh profile per launch. The driver owns the process and removes home after the browser exits. */
export function testBrowser(options: Options) {
  const env = { ...(options.env ?? process.env) };
  const root = options.root ?? env.TMPDIR ?? join(homedir(), ".cache");
  const home = mkdtempSync(join(root, "leaf-"));
  const profile = join(home, "profile");
  try {
    mkdirSync(profile);
    // A real press on Save picture belongs with the journey's other pictures,
    // or in the disposable profile. Never leave a test postcard in Downloads.
    const downloads = env.LEAF_JOURNEY ? env.LEAF_JOURNEY_OUTPUT || home : null;
    const port = options.port === undefined ? freePort() : options.port;
    const args: string[] = [options.engine];
    const flags = options.args ?? [];
    refuse610m();
    // An explicit software or canvas test keeps its own renderer. On the rig, Vulkan would load the
    // 610M's driver beside the discrete card's: give Chromium the discrete card's alone.
    const hardware = !flags.includes("--disable-gpu") && !flags.includes("--use-angle=swiftshader");
    if (hardware && options.engine === "chromium" && existsSync(NVIDIA_ICD) && renderNodes().some((n) => n.weak))
      env.VK_DRIVER_FILES = NVIDIA_ICD;
    // Run the game's actual audio code, keeping sound off the shared desktop.
    if (options.engine === "chromium") {
      env.XDG_CONFIG_HOME = join(home, "config");
      mkdirSync(env.XDG_CONFIG_HOME);
      if (downloads) {
        const first = join(profile, "Default");
        mkdirSync(first);
        writeFileSync(join(first, "Preferences"), JSON.stringify({ download: { default_directory: downloads } }));
      }
      args.push("--headless=new", "--mute-audio", `--user-data-dir=${profile}`);
    } else {
      const prefs = {
        ...options.prefs,
        ...(downloads ? { "browser.download.folderList": 2, "browser.download.dir": downloads } : {}),
        "ui.textScaleFactor": 100,
        "browser.shell.checkDefaultBrowser": false,
        "media.volume_scale": "0.0",
      };
      writeFileSync(
        join(profile, "user.js"),
        Object.entries(prefs)
          .map(([k, v]) => `user_pref(${JSON.stringify(k)}, ${JSON.stringify(v)});`)
          .join("\n"),
      );
      args.push(options.kiosk ? "--kiosk" : "--headless", "--no-remote", "--profile", profile);
    }
    if (port !== null) args.push(`--remote-debugging-port=${port}`);
    const browser = Bun.spawn([...args, ...flags], {
      stdout: "ignore",
      stderr: options.pipeErrors ? "pipe" : "ignore",
      env,
    });
    // leaf-journeys.py owns startup through the first row. Both engines have
    // taken over 50 s on cold runners. Only standalone launches need a local clock.
    const startupDeadline = env.LEAF_JOURNEY && env.LEAF_JOURNEY_ROW ? Infinity : performance.now() + 30_000;
    return { browser, home, profile, port, startupDeadline };
  } catch (error) {
    rmSync(home, { recursive: true, force: true });
    throw error;
  }
}
