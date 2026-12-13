import { loadContent } from "@aitower/content";
import { expect, it } from "vitest";
import { BRIEFING_POSES, sceneBackdrop } from "../art";
import { BRIEFINGS } from "./briefings";

it("stages short lead-ins only for existing decision cards and uses all four poses", () => {
	const content = loadContent();
	const speakers = new Set<string>();
	for (const [id, scene] of Object.entries(BRIEFINGS)) {
		const event = content.events.find((e) => e.id === id);
		if (!scene || !event) throw new Error(id);
		expect(event.category).not.toBe("story");
		expect(sceneBackdrop(id)).toBeTruthy();
		expect(scene.lines.length).toBeGreaterThanOrEqual(3);
		expect(scene.lines.length).toBeLessThanOrEqual(6);
		expect(scene.lines.some((line) => line.who === event.advisor && !line.mood)).toBe(true);
		speakers.add(event.advisor);
	}
	expect(speakers).toEqual(new Set(Object.keys(BRIEFING_POSES)));
});
