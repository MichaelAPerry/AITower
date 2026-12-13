import { type ContentDB, achievementContent } from "@aitower/content";
import { type GameState, type GameStore, freeBuildBonus, loadLessonProgress, loadProfile } from "@aitower/shared";
import { counter } from "../achievements/gallery";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { fmtMoney } from "../format";
import { focusables, nextFocusIndex } from "../menu/focus";
import type { MenuSection } from "../menu/SystemMenu";
import { useSaves } from "../menu/useSaves";
import { scenarioCards, showPicker, validScenario } from "./scenarios";
import { backdropCaption, continueSummary, nextTitleEnding, startGame, type TitleEndingTree, type TitleItem, titleBackdrop, titleItems, unlockedTitleEndings } from "./titleState";
import "./title.css";
import { BACKDROP, TITLE_END_ART, TITLE_LOGO } from "../art";
import { createTitleMusic, musicLevel, songFor } from "./titleMusic";

export interface TitleScreenProps {
	store: GameStore;
	state: GameState;
	/** True while the system menu is open over the title (the title stops grabbing focus). */
	menuOpen: boolean;
	openMenu: (section: MenuSection) => void;
	/** The player picked a game; remove the title. A Free Build game says so, so the HUD can play the opening crawl; a lesson starts straight away with its teacher. */
	onStart: (how?: { newGame: true; run: boolean } | { lesson: true }) => void;
	/** Scenarios for the picker. Without content there is no picker. */
	content?: ContentDB;
}

const LABEL: Record<TitleItem, string> = { continue: "CONTINUE", lesson: "START LESSON 1", new: "FREE BUILD", load: "LOAD GAME", achievements: achievementContent.ui.titleItem, settings: "SETTINGS", controls: "CONTROLS", credits: achievementContent.ui.creditsMenuLabel };

/**
 * The title screen: the AITOWER nameplate and the menu. The game stays paused
 * until the player picks. Arrow keys and Enter drive it; Esc does nothing here.
 */
export function TitleScreen({ store, state, menuOpen, openMenu, onStart, content }: TitleScreenProps) {
	const root = useRef<HTMLDivElement>(null);
	const { saves } = useSaves(store, state.saveStatus.lastSavedAt);
	const cards = content ? scenarioCards(content) : [];
	const [choosing, setChoosing] = useState(false);
	const [picked, setPicked] = useState<string | null>(null);
	const scenarioId = content ? validScenario(content, picked) : undefined;
	// A sandbox site opens paused (the crawl ends without starting the clock).
	const sandboxPick = !!scenarioId && !!content?.scenarios?.[scenarioId]?.sandbox;
	const lessonOne = content?.lessons?.[0];
	const lessonProgress = loadLessonProgress();
	const lessonDone = lessonOne ? lessonProgress.done[lessonOne.id] !== undefined : false;
	const bonus = content ? freeBuildBonus(content.lessons, lessonProgress) : 0;
	const now = Date.now();
	// A completed tree ending replaces the title painting: the latest first, the button cycles the rest.
	const endings = useMemo(() => unlockedTitleEndings(loadProfile()), []);
	const [shownEnding, setShownEnding] = useState<TitleEndingTree | undefined>(undefined);
	const ending = shownEnding && endings.includes(shownEnding) ? shownEnding : endings[0];

	// Music: the song for what the title shows. Browsers block sound until the first click or key, so start then.
	const music = useRef<ReturnType<typeof createTitleMusic> | null>(null);
	const [gesture, setGesture] = useState(false);
	const level = musicLevel(state.settings);
	const song = songFor(ending);
	const levelRef = useRef(level);
	levelRef.current = level;
	useEffect(() => {
		if (gesture) return;
		const go = () => setGesture(true);
		window.addEventListener("pointerdown", go, true);
		window.addEventListener("keydown", go, true);
		return () => {
			window.removeEventListener("pointerdown", go, true);
			window.removeEventListener("keydown", go, true);
		};
	}, [gesture]);
	useEffect(() => {
		if (!gesture) return;
		music.current ??= createTitleMusic();
		void music.current.play(song, levelRef.current);
	}, [gesture, song]);
	useEffect(() => {
		music.current?.setLevel(level);
	}, [level]);
	useEffect(
		() => () => {
			music.current?.stop();
			music.current = null;
		},
		[],
	);

	// Hold the game paused behind the title.
	useEffect(() => {
		store.setSpeed(0);
	}, [store]);

	// The renderer shows the loaded tower behind the menu, panning slowly with a day/night cycle.
	useEffect(() => {
		store.setTitleScene?.(true);
		return () => store.setTitleScene?.(false);
	}, [store]);

	// Focus the first entry when the list appears and whenever the menu hands control back.
	// biome-ignore lint/correctness/useExhaustiveDependencies: only the arrival of the saves and the menu closing matter
	useEffect(() => {
		if (!saves || menuOpen || !root.current) return;
		const target = choosing ? root.current.querySelector<HTMLElement>("[aria-checked=true]") : focusables(root.current)[0];
		target?.focus();
	}, [!!saves, menuOpen, choosing]);

	const items = saves ? titleItems(saves) : [];
	const auto = saves?.find((s) => s.id === "auto");

	const pick = (item: TitleItem): void => {
		if (item === "continue") {
			startGame(store, { kind: "continue" });
			onStart();
		} else if (item === "lesson") {
			if (lessonOne && !lessonDone) {
				startGame(store, { kind: "lesson", scenarioId: lessonOne.scenario });
				onStart({ lesson: true });
			} else openMenu("lessons");
		} else if (item === "new") {
			if (!choosing && showPicker(cards)) {
				setChoosing(true);
				return;
			}
			startGame(store, { kind: "new", scenarioId, crawl: true });
			onStart({ newGame: true, run: !sandboxPick });
		} else openMenu(item);
	};

	const onKeyDown = (e: KeyboardEvent<HTMLDivElement>): void => {
		e.stopPropagation();
		if (e.key === "Escape") {
			setChoosing(false);
			e.preventDefault();
			return;
		}
		if (!root.current) return;
		const dir = e.key === "ArrowDown" || e.key === "ArrowRight" || (e.key === "Tab" && !e.shiftKey) ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey) ? -1 : 0;
		if (!dir) return;
		e.preventDefault();
		const els = focusables(root.current);
		const i = nextFocusIndex(els.length, els.indexOf(document.activeElement as HTMLElement), dir < 0);
		if (i >= 0) els[i].focus();
	};

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: full-screen modal; the key handler implements arrow navigation and the focus loop
		<div className="ui-title" ref={root} onKeyDown={onKeyDown} data-menu-open={menuOpen || undefined}>
			<div className="ui-title-sky" aria-hidden="true">
				<img className={`ui-title-art${ending ? " is-ending" : ""}`} src={ending ? TITLE_END_ART[ending] : BACKDROP.title} alt="" draggable={false} data-title-art={ending ?? "normal"} />
				{ending && (
					<div className="ui-title-logo-frame" aria-hidden="true">
						<img className="ui-title-logo" src={TITLE_LOGO.src} alt="" draggable={false} data-title-logo />
					</div>
				)}
				{saves && titleBackdrop(saves).kind === "save" && <span className="ui-title-sign">{backdropCaption(titleBackdrop(saves))}</span>}
			</div>
			{endings.length > 1 && (
				<button type="button" className="ui-title-switch" data-title-switch onClick={() => setShownEnding(nextTitleEnding(endings, ending))} aria-label="Switch ending picture">
					◀ ▶ ENDING {ending ? endings.indexOf(ending) + 1 : 1}/{endings.length}
				</button>
			)}
			{!choosing && <div className="ui-title-cabinet ui-panel" role="dialog" aria-modal="true" aria-label="AItower title screen">
				<div className="ui-title-plate">
					<span className="ui-title-brand">
						AI<b>TOWER</b>
					</span>
					<span className="ui-title-sub">THREE ROADS TO THE END OF THE WORLD</span>
				</div>
				<div className="ui-crt crt-amber ui-title-crt">
					{!saves && <p className="ui-title-wait">LOADING SAVES…</p>}
					{saves && (
						<ul className="ui-title-menu">
							{items.map((item) => (
								<li key={item}>
									<button type="button" className="ui-title-item" onClick={() => pick(item)}>
										<span className="ui-title-cursor" aria-hidden="true">
											▶
										</span>
										<span className="ui-title-label">{item === "lesson" && lessonDone ? "LESSONS" : LABEL[item]}</span>
										{item === "continue" && auto && <span className="ui-title-detail">{continueSummary(auto, now)}</span>}
										{item === "load" && <span className="ui-title-detail">{saves.length} saved</span>}
										{item === "achievements" && <span className="ui-title-detail">{counter(loadProfile())} {achievementContent.ui.titleDetail}</span>}
										{item === "credits" && <span className="ui-title-detail">{achievementContent.ui.creditsDetail}</span>}
										{item === "lesson" && <span className="ui-title-detail">{lessonDone ? "replay or pick one" : "your first rack · 4 min"}</span>}
										{item === "new" && <span className="ui-title-detail">{bonus > 0 ? `sandbox sites · +${fmtMoney(bonus)} head start` : "choose a site"}</span>}
									</button>
								</li>
							))}
						</ul>
					)}
				</div>
				<div className="ui-title-foot">
					<span className="ui-dymo">↑ ↓ Select · Enter Start</span>
				</div>
			</div>}
			{choosing && (
				<fieldset className="ui-title-sites">
					<legend className="ui-dymo">FREE BUILD SITE</legend>
					<div className="ui-title-cards" role="radiogroup" aria-label="Scenario">
						{cards.map((c) => (
							// biome-ignore lint/a11y/useSemanticElements: card-styled radio
							<button key={c.id} type="button" role="radio" aria-checked={c.id === scenarioId} className={`ui-title-card ${c.id === scenarioId ? "is-on" : ""}`} data-scenario={c.id} onClick={() => setPicked(c.id)}>
								<span className="ui-title-card-head">
									<b>{c.name}</b>
									{c.sandbox && <span className="ui-tag">SANDBOX</span>}
									<span className="ui-title-card-facts">{c.facts}</span>
								</span>
								<span className="ui-title-card-desc">{c.description}</span>
							</button>
						))}
					</div>
				<div className="ui-title-actions">
						<button type="button" className="ui-btn is-on" onClick={() => pick("new")}>Start at {cards.find((c) => c.id === scenarioId)?.name}</button>
						<button type="button" className="ui-btn" onClick={() => setChoosing(false)}>Back</button>
					</div>
				</fieldset>
			)}
		</div>
	);
}
