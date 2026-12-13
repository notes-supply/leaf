import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

/** A fresh profile per launch. The driver owns the process and removes home after the browser exits. */
export function testBrowser(options: Options) {
  const env = { ...(options.env ?? process.env) };
  const root = options.root ?? env.TMPDIR ?? join(homedir(), ".cache");
  const home = mkdtempSync(join(root, "leaf-"));
  const profile = join(home, "profile");
  try {
    mkdirSync(profile);
    const port = options.port === undefined ? freePort() : options.port;
    const args: string[] = [options.engine];
    // Run the game's actual audio code, keeping sound off the shared desktop.
    if (options.engine === "chromium") {
      env.XDG_CONFIG_HOME = join(home, "config");
      mkdirSync(env.XDG_CONFIG_HOME);
      args.push("--headless=new", "--mute-audio", `--user-data-dir=${profile}`);
    } else {
      const prefs = {
        ...options.prefs,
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
    const browser = Bun.spawn([...args, ...(options.args ?? [])], {
      stdout: "ignore",
      stderr: options.pipeErrors ? "pipe" : "ignore",
      env,
    });
    return { browser, home, profile, port };
  } catch (error) {
    rmSync(home, { recursive: true, force: true });
    throw error;
  }
}
