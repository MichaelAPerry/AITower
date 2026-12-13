#!/usr/bin/env node
// After trailer/capture.mjs finishes, run node trailer/op-render.mjs.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { readFile, writeFile, rename } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { loadPlaywright } from "./busy.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const clips = "/tmp/trailer/clips";
const out = "/tmp/op/op-garden.mp4";
const music = join(root, "packages/ui/src/music/garden.mp3");
if (!existsSync(clips)) throw Error("Missing " + clips + ". Finish trailer/capture.mjs first.");
mkdirSync("/tmp/op", { recursive: true });

// Optional per-edit spool for interrupted renders. Use a fresh directory after any edits.
const spool = process.env.OP_FRAME_DIR;
if (spool) mkdirSync(spool, {recursive:true});
const browser = await loadPlaywright(root).chromium.launch();
try {
  async function openTimeline() {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
    // Serve the same URLs as render.mjs inside Playwright, without opening a port.
    await page.route("**/*", async route => {
      const { pathname } = new URL(route.request().url());
      if (pathname === "/trailer/op-garden.html" ||
          /^\/(site\/assets\/(art|fonts)|packages\/ui\/src\/art)\/[\w-]+\.(woff2|webp)$/.test(pathname)) {
        return route.fulfill({ path: join(root, pathname) });
      }
      if (/^\/clips\/\w+\/\d{4}\.jpg$/.test(pathname)) {
        return route.fulfill({ path: join(clips, pathname.slice(7)) });
      }
      return route.abort();
    });
    await page.goto("http://localhost/trailer/op-garden.html");
    const { start, fps, total, clips: names } = await page.evaluate(async () => {
      await window.ready;
      return window.edit;
    });
    return {page, start, fps, total, names};
  }
  const workers = await Promise.all(Array.from({length: 6}, openTimeline));
  const {start, fps, total, names} = workers[0];
  for (const name of names) {
    for (let i = 1; i <= 100; i++) {
      const file = join(clips, name, String(i).padStart(4, "0") + ".jpg");
      if (!existsSync(file) || !statSync(file).size) throw Error("Incomplete capture, missing " + file);
    }
  }

  const duration = total / fps;
  const ff = spawn("ffmpeg", [
    "-v", "error", "-y",
    "-f", "image2pipe", "-framerate", String(fps), "-c:v", "mjpeg", "-i", "-",
    "-ss", String(start), "-t", String(duration), "-i", music,
    "-map", "0:v", "-map", "1:a",
    "-af", "afade=t=in:st=0:d=0.08,afade=t=out:st=" + (duration - 0.8) + ":d=0.8",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "16", "-pix_fmt", "yuv420p",
    "-c:a", "aac", "-ar", "48000", "-b:a", "160k", "-movflags", "+faststart",
    "-t", String(duration), out,
  ], { stdio: ["pipe", "inherit", "inherit"] });

  async function* screenshots() {
    // Independent timelines render concurrently. Always feed ffmpeg in frame order.
    for (let frame = 0; frame < total; frame += workers.length) {
      const batch = workers.slice(0, total-frame).map(async ({page}, offset) => {
        const file = spool && join(spool, (frame+offset)+".jpg");
        if (file && existsSync(file)) return readFile(file);
        const url = await page.evaluate(async t => {
          await window.setTime(t);
          return document.querySelector("canvas").toDataURL("image/jpeg", 1);
        }, (frame+offset)/fps);
        const data = Buffer.from(url.slice(url.indexOf(",")+1), "base64");
        if (file) {
          await writeFile(file+".tmp",data);
          await rename(file+".tmp",file);
        }
        return data;
      });
      yield* await Promise.all(batch);
      if (frame % 150 === 0) console.log("frame", frame, "/", total);
    }
  }
  const [[code]] = await Promise.all([once(ff, "close"), pipeline(screenshots(), ff.stdin)]);
  if (code !== 0) throw Error("ffmpeg exited " + code);
  const sheet = out.replace(".mp4", "-sheet.jpg");
  const rows = Math.ceil(duration / 8);
  const contact = spawn("ffmpeg", [
    "-v", "error", "-xerror", "-y", "-i", out, "-an",
    "-vf", "select='not(mod(n,"+fps+"))',scale=320:180:flags=lanczos,tile=8x"+rows,
    "-frames:v", "1", "-q:v", "2", sheet,
  ], { stdio: "inherit" });
  const [sheetCode] = await once(contact, "close");
  if (sheetCode !== 0) throw Error("Contact sheet failed with code " + sheetCode);
  console.log(sheet);
  console.log(out, duration, "seconds", (statSync(out).size / 1e6).toFixed(2), "MB");
} finally {
  await browser.close();
}
