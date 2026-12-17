// Arranca, revisa y apaga una copia desechable de easy2vid, y mide un MP4 exportado.
//   node .claude/skills/verify-easy2vid/verify.mjs start | doctor | probe <video.mp4> | stop
// Corre en el checkout desde donde se llama. VERIFY_PORT cambia el puerto (4820).
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const port = process.env.VERIFY_PORT ?? "4820";
const dir = join(tmpdir(), `easy2vid-verify-${port}`);
const state = join(dir, "state.json");
const url = `http://localhost:${port}`;
const health = () =>
  fetch(`${url}/api/health`).then(
    (r) => r.json(),
    () => null,
  );
const fail = (message) => {
  console.error(`PROBLEM ${message}`);
  process.exit(1);
};
const alive = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

const commands = {
  async start() {
    if (existsSync(state)) fail(`there is already an instance in ${dir}; run stop first`);
    if (await health()) fail(`port ${port} is taken by an instance this skill did not start`);
    if (spawnSync(process.execPath, ["node_modules/vite/bin/vite.js", "build"], { stdio: "inherit" }).status)
      fail("the build failed");
    mkdirSync(dir, { recursive: true });
    const log = openSync(join(dir, "server.log"), "a");
    const child = spawn(process.execPath, ["server/main.ts"], {
      detached: true,
      windowsHide: true,
      stdio: ["ignore", log, log],
      env: { ...process.env, EASY2VID_PORT: port, EASY2VID_HOME: join(dir, "home") },
    });
    child.unref();
    writeFileSync(state, JSON.stringify({ pid: child.pid, checkout: process.cwd() }));
    for (let i = 0; i < 60 && !(await health()); i++) await new Promise((r) => setTimeout(r, 500));
    await commands.doctor();
  },
  async doctor() {
    if (!existsSync(state)) fail("no instance was started by this skill");
    const { pid, checkout } = JSON.parse(readFileSync(state, "utf8"));
    if (!alive(pid)) fail(`the server (pid ${pid}) is not running; see ${join(dir, "server.log")}`);
    if (checkout !== process.cwd()) fail(`the instance belongs to ${checkout}, not to ${process.cwd()}`);
    const report = await health();
    if (!report?.ok) fail(`health is not ok: ${JSON.stringify(report)}`);
    console.log(JSON.stringify({ ready: true, url, pid, checkout, home: join(dir, "home"), tools: report.tools }));
  },
  probe(file) {
    const ffprobe = createRequire(join(process.cwd(), "package.json"))("@derhuerst/ffprobe-static");
    const entries = "format=duration:stream=codec_type,codec_name,width,height,avg_frame_rate";
    console.log(
      execFileSync(ffprobe, ["-v", "error", "-show_entries", entries, "-of", "json", file], { encoding: "utf8" }),
    );
  },
  stop() {
    if (existsSync(state)) {
      const { pid } = JSON.parse(readFileSync(state, "utf8"));
      if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true });
      else if (alive(pid)) process.kill(pid, "SIGTERM");
    }
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    console.log(`stopped and removed ${dir}`);
  },
};

const [name, ...args] = process.argv.slice(2);
if (!commands[name]) fail("usage: verify.mjs start | doctor | probe <video.mp4> | stop");
await commands[name](...args);
