import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { createFakeContent, createFakeStore } from "../dev/fakeStore";
import { click, findAll, panelProps, textOf } from "../dev/walk";
import { keyAction } from "../keyboard";
import { CONTROLS } from "../menu/controls";
import { TopStrip } from "./TopStrip";

it("shows the selected multiplier and agrees with the shortcut, tooltip and Controls menu", () => {
	const content = createFakeContent();
	const store = createFakeStore(content);
	const buttons = () => findAll(TopStrip(panelProps(store, content)), (el) => String(el.props["data-tut"]).startsWith("speed-"));
	const speeds = [0, 1, 3, 10, 30];
	expect(buttons()).toHaveLength(speeds.length);
	for (const [i, speed] of speeds.entries()) {
		const button = buttons()[i];
		const key = String(i + 1);
		const label = speed ? `${speed}× speed` : "Pause";
		expect(button.props.title).toBe(`${label} (key ${key})`);
		expect(button.props["aria-label"]).toBe(button.props.title);
		if (speed) expect(textOf(button)).toBe(`${speed}×`);
		else expect(renderToStaticMarkup(button)).toContain('data-icon="pause"');
		expect(keyAction(key)).toEqual({ type: "speed", speed });
		click(button);
		expect(store.get().speed).toBe(speed);
		expect(buttons().filter((b) => b.props["aria-pressed"]).map((b) => b.props["data-tut"])).toEqual([`speed-${speed}`]);
	}
	expect(CONTROLS[0].rows).toContainEqual({ keys: ["1"], what: "Pause" });
	expect(CONTROLS[0].rows).toContainEqual({ keys: ["2", "3", "4", "5"], what: "Speed 1× · 3× · 10× · 30×" });
});

it("keeps the numeric keys within the 32px icon footprint at 1024px", () => {
	const css = readFileSync(new URL("./calm.css", import.meta.url), "utf8");
	const key = css.match(/\.ui-strip \.ui-speeds \.ui-speed \{([^}]+)\}/)?.[1];
	expect(key).toContain("box-sizing: border-box");
	expect(key).toContain("width: 32px");
	expect(key).toContain("padding: 0");
	expect(key).toContain("var(--fs-label)");
});
