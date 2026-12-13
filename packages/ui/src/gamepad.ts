import { useEffect } from "react";
import { focusables, nextFocusIndex } from "./menu/focus";

/** Menu navigation on a standard pad. Keep the browser's native mouse and keyboard paths. */
export function useGamepad() {
	useEffect(() => {
		if (!navigator.getGamepads) return;
		let previous: boolean[] = [];
		const poll = () => {
			if (document.hidden) return;
			const pad = Array.from(navigator.getGamepads()).find((p) => p?.mapping === "standard");
			if (!pad) {
				previous = [];
				return;
			}
			const down = pad.buttons.map((button) => button.pressed);
			const pressed = down.map((value, i) => value && !previous[i]);
			previous = down;
			if (!pressed.some(Boolean)) return;
			const hud = document.querySelector<HTMLElement>(".aitower-hud");
			if (!hud) return;
			const scope = hud.querySelector<HTMLElement>(".ui-menu") ?? hud.querySelector<HTMLElement>(".ui-title, .ui-crawl, .vn-stage, .ui-audit, .trees-overlay, [data-drawer], [data-lesson-result], .adv-card") ?? hud;
			const focused = document.activeElement instanceof HTMLElement && scope.contains(document.activeElement) ? document.activeElement : scope;
			const key = (name: string) => focused.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: name }));
			if (pressed[1] || pressed[9]) {
				key("Escape");
				return;
			}
			if (scope.matches(".vn-stage, .ui-crawl")) {
				if (pressed[0]) key("Enter");
				else if (pressed[12] || pressed[13]) key(pressed[12] ? "ArrowUp" : "ArrowDown");
				return;
			}
			if (pressed[0] && focused !== scope) {
				focused.click();
				return;
			}
			const controls = focusables(scope).filter((el) => getComputedStyle(el).visibility === "visible");
			const hint = controls.find((el) => el.matches("[data-lesson-place], [data-lesson-pulse], [data-lesson-next]"));
			if (pressed[2] && hint) hint.focus();
			else if (pressed[12] || pressed[13] || pressed[14] || pressed[15] || pressed[0]) {
				controls[nextFocusIndex(controls.length, controls.indexOf(focused), pressed[12] || pressed[14])]?.focus();
			}
		};
		const timer = window.setInterval(poll, 40);
		return () => window.clearInterval(timer);
	}, []);
}
