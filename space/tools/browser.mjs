import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, resolve } from "node:path";

const here = resolve(import.meta.dirname, "../web");
const { chromium } = createRequire(join(here, "package.json"))("playwright-core");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".woff2": "font/woff2" };

export function serve(root = join(here, "dist")) {
  const server = createServer((req, res) => {
    const path = join(root, decodeURIComponent(new URL(req.url, "http://x").pathname));
    const file = existsSync(path) && statSync(path).isDirectory() ? join(path, "index.html") : path;
    if (!file.startsWith(root) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
    createReadStream(file).pipe(res);
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}

export async function open({ width = 1600, height = 900, touch = false, soft = false, scale = 1 } = {}) {
  const nvidia = "/usr/share/vulkan/icd.d/nvidia_icd.json";
  const browser = await chromium.launch({
    executablePath: "/usr/bin/chromium",
    headless: true,
    env: { ...process.env, VK_ICD_FILENAMES: nvidia, VK_DRIVER_FILES: nvidia, __EGL_VENDOR_LIBRARY_FILENAMES: "/usr/share/glvnd/egl_vendor.d/10_nvidia.json", __GLX_VENDOR_LIBRARY_NAME: "nvidia" },
    args: ["--headless=new", "--mute-audio", "--ignore-gpu-blocklist", ...(soft ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : ["--use-angle=vulkan", "--enable-features=Vulkan", "--enable-gpu-rasterization"])],
  });
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, deviceScaleFactor: scale });
  const page = await context.newPage();
  await page.goto("about:blank");
  const card = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return gl ? String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) : "none";
  });
  if (!(soft ? /swiftshader/i : /nvidia.*5090/i).test(card)) {
    await browser.close();
    throw new Error(`Refusing to run on ${card}`);
  }
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return { browser, page, card, errors };
}
