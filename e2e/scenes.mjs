// Run against vite preview with E2E_URL and optional PLAYWRIGHT_DIR.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.PLAYWRIGHT_DIR ?? ".", "package.json"));
const { chromium } = require("playwright");
const story = createRequire(import.meta.url)("../packages/content/src/data/story.json");
const url = process.env.E2E_URL ?? "http://127.0.0.1:4173/";
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
	const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
	page.setDefaultTimeout(18000);
	const errors = [];
	page.on("pageerror", (e) => errors.push(e.message));
	await page.goto(url + "?new=1&speed=0");
	await page.waitForFunction(() => window.aitower?.store && !document.querySelector("#boot"));
	await page.mouse.click(4, 155);
	const capture = async (name) => {
		if (process.env.E2E_SHOTS) await page.screenshot({ path: resolve(process.env.E2E_SHOTS, name + ".png") });
	};
	const open = async (eventId, lead) => {
		await page.evaluate(({ eventId, lead }) => {
			const store = window.aitower.store;
			store.setSpeed(0);
			const state = store.sim().state;
			// Exercise paid answers independently of earlier purchases.
			state.cash = 5_000_000;
			state.decision = { id: state.nextId.decision++, eventId, lead, issuedAt: state.tick, deferred: false, hiddenUntil: 0 };
			store.publish(performance.now(), true);
		}, { eventId, lead });
		if (eventId === "heatwave") return page.locator(".adv-magi").waitFor();
		await page.locator(`[data-scene="${eventId}"]`).waitFor();
		assert.equal(await page.locator(".vn-figure, .vn-backdrop").count(), 0);
	};
	const next = page.locator(".vn-next");
	const playing = (time) => page.waitForFunction((t) => {
		const v = document.querySelector(".vn-video-space video");
		return v && !v.paused && v.videoWidth && v.currentTime > t;
	}, time);
	await page.locator(".adv-face").first().click();
	await page.waitForTimeout(350);
	await capture("advisors");
	await page.keyboard.press("Escape");
	await open("heatwave");
	await page.waitForFunction(() => [...document.querySelectorAll(".adv-magi img")].every((img) => img.naturalWidth > 0));
	for (const width of [1024, 1280, 1920]) {
		await page.setViewportSize({ width, height: 720 });
		await page.waitForTimeout(400);
		const visible = await page.locator(".adv-opt").evaluateAll((buttons) => buttons.filter((button) => {
			const card = button.closest(".adv-card").getBoundingClientRect();
			const rect = button.getBoundingClientRect();
			return rect.top >= card.top && rect.bottom <= card.bottom && rect.right <= card.right;
		}).length);
		assert.equal(visible, 2, "Both Heatwave options should be visible at " + width);
		if (width === 1280) await capture("vote");
	}
	await page.setViewportSize({ width: 1280, height: 720 });
	await page.locator(".adv-opt").last().click();
	await open("st_intro");
	await playing(0.15);
	await next.click();
	await playing(7.7);
	await next.click();
	await playing(18.6);
	await capture("intro");
	await page.keyboard.press("Escape");
	await page.locator('[data-choice="ok"]').click();
	for (const scene of story.filter((s) => s.choices.length > 1)) {
		for (const [index, choice] of scene.choices.entries()) {
			await open(scene.id);
			if (index === 0) {
				for (let i = 1; i < scene.lines.length; i++) await next.click();
				assert.equal(await next.innerText().then((t) => t.toLowerCase()), "show choices");
				await next.click();
			} else {
				await page.keyboard.press("Escape");
			}
			await page.locator(".vn-choice").first().waitFor();
			const ids = await page.locator(".vn-choice").evaluateAll((els) => els.map((el) => el.dataset.choice));
			assert.deepEqual(ids, scene.choices.map((c) => c.id));
			assert.equal(await page.locator(".vn-figure, .vn-backdrop, .vn-video-space video").count(), 0);
			if (scene.id === "cass_night_shift" && !index) await capture("choices");
			await page.locator(".vn-stage").dispatchEvent("keydown", { key: "Enter", repeat: true });
			assert.equal(await page.locator(".vn-choice").count(), 2);
			if (index) {
				await page.locator(".vn-choice").first().focus();
				await page.keyboard.press("ArrowDown");
				await page.keyboard.press("Enter");
			} else await page.locator(".vn-choice").first().click();
			await next.waitFor();
			assert.equal(await page.locator(".vn-text").textContent(), choice.reply[0].text);
			for (const _ of choice.reply) await next.click();
			await page.locator(".vn-stage").waitFor({ state: "detached" });
		}
		console.log("Both answers and replies", scene.id);
	}
	await open("ah_coffee_tenth", "ah_coffee_again1");
	await playing(0.1);
	await next.click();
	await playing(0.1);
	assert.match(await page.locator("video.vn-video").getAttribute("src"), /ah_coffee_tenth/);
	let failed = false;
	await page.route("**/st_intro.mp4*", (route) => { failed = true; return route.abort(); });
	await open("st_intro");
	await page.waitForFunction(() => document.querySelector("img.vn-video") && !document.querySelector("video.vn-video"));
	await page.waitForFunction(() => document.querySelector("img.vn-video")?.naturalWidth > 0);
	assert.equal(await page.locator(".vn-figure, .vn-backdrop").count(), 0);
	assert(failed, "the failed video request must reach the fallback");
	assert.deepEqual(errors, []);
	console.log("Scene checks passed");
} finally {
	await browser.close();
}
