#!/usr/bin/env node
// Builds self-contained Lite and Full HTML downloads that open from disk.
// AItower.html remains the legacy URL for Lite.
// Usage: node scripts/build-single.mjs   (run after `npm run build`, which creates apps/web/dist)
import { execSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

execSync("npx vite build apps/web --mode artifact", { stdio: "inherit" });
const src = "apps/web/dist-artifact";
let html = readFileSync(`${src}/index.html`, "utf8");
const css = readFileSync(`${src}/assets/app.css`, "utf8");
// A literal "</script" inside the bundle would end the inline script early.
const js = readFileSync(`${src}/assets/app.js`, "utf8").replace(/<\/script/gi, "<\\/script");

const scriptTag = /<script type="module"[^>]*src="\.\/assets\/app\.js"><\/script>/;
const cssTag = /<link rel="stylesheet"[^>]*href="\.\/assets\/app\.css">/;
if (!scriptTag.test(html) || !cssTag.test(html)) throw new Error("build-single: unexpected index.html shape");
// Function replacements: the bundle contains "$&"-style sequences that string replacements would interpret.
html = html.replace(cssTag, () => `<style>\n${css}\n</style>`);
html = html.replace(scriptTag, () => "");
html = html.replace('<html lang="en">', '<html lang="en" data-offline>');
const game = `<script type="module">\n${js}\n</script>\n`;
const end = "</body>";
const dest = "apps/web/dist";
const lite = `${dest}/AItower-lite.html`;
const full = `${dest}/AItower-full.html`;
const scenes = Object.keys(JSON.parse(readFileSync("packages/ui/src/vn/sceneVideoCues.json", "utf8")));
const videos = scenes.map((id) => ({ id, path: `apps/web/public/scenes/${id}.mp4` }));
for (const { path } of videos) statSync(path);

mkdirSync(dest, { recursive: true });
writeFileSync(lite, html.replace(end, () => game + end));
copyFileSync(lite, `${dest}/AItower.html`);

const [head, tail] = html.split(end);
writeFileSync(full, head);
for (const { id, path } of videos) {
	const data = readFileSync(path).toString("base64");
	appendFileSync(full, `<script type="application/octet-stream" id="scene-video-${id}">${data}</script>\n`);
}
appendFileSync(full, game + end + tail);
for (const path of [lite, full]) console.log(`wrote ${path} (${(statSync(path).size / 1e6).toFixed(2)} MB)`);
