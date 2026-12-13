import { loadContent } from "@aitower/content";
import { type Ghost, stepsOnRight } from "@aitower/shared";
import { expect, it, vi } from "vitest";
import { clampCamera, floorTop, startingCamera, worldToScreen } from "../../../packages/render/src/camera";
import { FLOOR_H, TILE } from "../../../packages/render/src/constants";
import { slotGhost } from "../../../packages/ui/src/lessons/lessons";
import { createMemoryBackend } from "./saveBackend";
import { createGameStore } from "./store";
import { fakeRenderer, memoryStorage } from "./testUtils";

const content = loadContent();

it.each(content.lessons)("frames $id once at ground level and keeps the blueprint when the tool changes", (lesson) => {
	const resetView = vi.fn();
	const setLessonGhost = vi.fn<(g: Ghost | null) => void>();
	const renderer = { ...fakeRenderer().renderer, resetView, setLessonGhost };
	const store = createGameStore(content, renderer, null, { backend: createMemoryBackend(), storage: memoryStorage() });
	store.newGame(7, lesson.scenario);
	const view = store.get().view;
	expect(view.lesson?.id).toBe(lesson.id);
	for (const [current, step] of lesson.steps.entries()) {
		if (!step.target && !step.slot) continue;
		const ghost = slotGhost(lesson, { current, status: "active" }, content);
		if (!ghost) throw new Error(`Missing highlight for ${step.id}`);
		store.setLessonGhost?.(ghost);
		store.setTool({ kind: "select" });
		store.setGhost(null);
		expect(setLessonGhost).toHaveBeenLastCalledWith(ghost);
	}
	expect(resetView).toHaveBeenCalledTimes(1);
});

it.each([[1280, 720], [1920, 1080], [1024, 768]])("keeps every lesson cell and label clear of the HUD at %ix%i", (vw, vh) => {
	for (const lesson of content.lessons) {
		const grid = content.scenarios[lesson.scenario];
		const cam = startingCamera({ cx: 0, cy: 0, zoom: 4, vw, vh }, grid, content, lesson);
		// Re-clamping after the palette opens and closes must not shift the lesson.
		const open = clampCamera({ ...cam, padL: 412, padR: 554 }, grid);
		expect(clampCamera({ ...open, padL: 0, padR: 0 }, grid)).toMatchObject({ cx: cam.cx, cy: cam.cy });
		for (const [current, step] of lesson.steps.entries()) {
			if (!step.slot && !step.target) continue;
			const ghost = slotGhost(lesson, { current, status: "active" }, content);
			if (!ghost?.label) throw new Error(step.id);
			const first = ghost.cells[0];
			const p = worldToScreen(cam, first.x * TILE, floorTop(grid, first.floor));
			const z = cam.zoom;
			const stepsRight = stepsOnRight(lesson, step);
			const id = lesson.id + "/" + step.id;
			// Rail ends at 108, tabs start at vw - 184. Allow the full expanded checklist.
			expect(p.x - z, id).toBeGreaterThanOrEqual(108 + (stepsRight ? 0 : 340));
			const width = Math.max(ghost.cells.length * TILE, ghost.label.length * 9 + 8);
			expect(p.x + width * z, id).toBeLessThanOrEqual(vw - 200 - (stepsRight ? 340 : 0));
			expect(p.y - 19 * z, id).toBeGreaterThanOrEqual(124 + 8 + 180);
			expect(p.y + FLOOR_H * z, id).toBeLessThanOrEqual(vh - 46 - 162);
		}
	}
});
