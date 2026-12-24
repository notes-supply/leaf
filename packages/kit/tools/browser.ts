import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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

/** The rig's integrated card. Render node numbers can swap across boots. */
export function radeon610m(): string | undefined {
  if (process.env.LEAF_GPU !== "610m") return;
  const node = readdirSync("/sys/class/drm").find(
    (name) =>
      /^renderD\d+$/.test(name) &&
      /^PCI_ID=1002:13c0$/im.test(readFileSync(join("/sys/class/drm", name, "device/uevent"), "utf8")),
  );
  if (!node) throw new Error("LEAF_GPU=610m needs the Radeon 610M on the Linux rig");
  return join("/dev/dri", node);
}

export function renderNode(): string {
  const asked = radeon610m() ?? process.env.RENDER;
  if (asked) return asked;
  const node = readdirSync("/sys/class/drm")
    .filter((name) => /^renderD\d+$/.test(name))
    .toSorted()
    .find((name) => !/^PCI_ID=1002:13c0$/im.test(readFileSync(join("/sys/class/drm", name, "device/uevent"), "utf8")));
  if (!node) throw new Error("No graphics card but the Radeon 610M. Set RENDER to a render node to use one anyway");
  return join("/dev/dri", node);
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
    let flags = options.args ?? [];
    // An explicit software or canvas test keeps its own renderer.
    if (!flags.includes("--disable-gpu") && !flags.includes("--use-angle=swiftshader") && radeon610m()) {
      env.DRI_PRIME = "1002:13c0";
      if (options.engine === "chromium") {
        // ANGLE otherwise prefers the discrete card, even when Sway uses the integrated one.
        env.VK_DRIVER_FILES = "/usr/share/vulkan/icd.d/radeon_icd.json";
        args.push("--use-angle=vulkan", "--enable-features=Vulkan");
        flags = flags.filter((flag) => !flag.startsWith("--use-angle=") && flag !== "--enable-features=Vulkan");
      }
    }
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
