import type { AdvisorId, ContentDB, LessonDef } from "@aitower/content";
import { type GameState, type GameStore, recordLesson, stepsOnRight } from "@aitower/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CATEGORY_LABEL } from "../build/plain";
import { pushNotice } from "../notices";
import { ADVISORS } from "../advisors/advisors";
import { awardsAllowed } from "../achievements/AchievementToast";
import { awardFor } from "../achievements/achievements";
import { publishAwards } from "../achievements/awardBus";
import { Say } from "../advisors/AdvisorStrip";
import { Portrait } from "../advisors/Portrait";
import type { PanelProps, UiState } from "../components/context";
import { type Ack, articleTitle, baselineAck, goalModel, lessonDefOf, lessonTotal, nextLessonOf, pendingMessage, resultModel, lessonTarget, stepOf, stepPulse, waitMet } from "./lessons";
import { useViewport } from "../hooks";
import { densityFor, effectiveHudScale } from "../settings";
import "./lessons.css";

const HL = "data-lesson-pulse";

/** Pulse exactly the elements the current step points at. */
function syncPulse(selectors: string[]): Element | undefined {
	const root = document.querySelector(".aitower-hud");
	if (!root) return;
	const want = new Set<Element>();
	for (const sel of selectors) {
		const el = root.querySelector(sel);
		if (el) want.add(el);
	}
	for (const el of root.querySelectorAll(`[${HL}]`)) if (!want.has(el)) el.removeAttribute(HL);
	for (const el of want) if (!el.hasAttribute(HL)) el.setAttribute(HL, "");
	// Prefer the action inside an open panel to the tab that opened it.
	return [...want].reverse().find((el) => el.getClientRects().length > 0);
}

export interface LessonArgs {
	store: GameStore;
	content: ContentDB;
	state: GameState;
	ui: UiState;
	setUi: PanelProps["setUi"];
	/** False while the title screen, the opening crawl or a game-over notice is up. */
	enabled: boolean;
	onFreeBuild: () => void;
	onReplay: (lessonScenario: string) => void;
}

export interface LessonUi {
	/** A lesson is running (or showing its result). */
	active: boolean;
	advisor: AdvisorId | undefined;
	/** The teacher's line for the advisor strip, or null outside a lesson. */
	teacher: ReactNode | null;
	/** Goal bar, checklist and result screen. */
	layer: ReactNode | null;
}

/**
 * The lesson controller: owns the teacher's pacing (which line is up, when the clock stops and restarts), the slot highlight
 * and the persisted progress. The sim decides everything else (`state.view.lesson`).
 */
export function useLesson({ store, content, state, ui, setUi, enabled, onFreeBuild, onReplay }: LessonArgs): LessonUi {
	const view = state.view;
	const lv = view.lesson;
	const def = lessonDefOf(content, view);
	// Tight windows start with the checklist folded to the current step.
	const viewport = useViewport();
	const scale = effectiveHudScale(state.settings, viewport.width, viewport.height);
	const tight = densityFor(viewport.width, viewport.height, scale) !== "normal";
	const [ack, setAck] = useState<Ack>({});
	const lastTick = useRef(-1);
	const seeded = useRef(false);
	const [firstTime, setFirstTime] = useState(false);
	const recorded = useRef<string | null>(null);

	// A game loaded mid-lesson, or a new lesson (the tick went backwards): start from what is already behind the player.
	useEffect(() => {
		if (!lv || !def) {
			seeded.current = false;
			return;
		}
		if (!seeded.current || view.tick < lastTick.current) {
			seeded.current = true;
			setAck(baselineAck(def, lv));
		}
		lastTick.current = view.tick;
	}, [lv, def, view.tick]);

	const active = lv?.status === "active";
	const msg = enabled && def && lv && active ? pendingMessage(def, lv, ack) : null;

	// The teacher never touches the clock: the speed controls are the player's. Lines only page forward.
	const cont = (): void => {
		if (!msg) return;
		setAck({ ...ack, [msg.key]: msg.n });
	};

	// A lesson after the first starts with the clock running (the player already knows the speed controls); Lesson 1 starts stopped and asks.
	const startKey = lv && def && enabled ? `${lv.id}:${lv.startTick}` : null;
	const started = useRef<string | null>(null);
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per fresh lesson
	useEffect(() => {
		if (!startKey || !def || !lv || started.current === startKey) return;
		started.current = startKey;
		if (def.startRunning && view.tick === lv.startTick && store.get().speed === 0) store.setSpeed(1);
	}, [startKey]);

	const stepId = def && lv && active ? stepOf(def, lv)?.id : null;
	const prevStep = useRef<string | null | undefined>(undefined);
	// biome-ignore lint/correctness/useExhaustiveDependencies: only when the step changes
	useEffect(() => {
		// A finished step puts the tool down and closes the catalog, so the next step starts from a quiet screen.
		if (prevStep.current !== undefined && prevStep.current !== stepId && enabled) {
			store.setTool({ kind: "select" });
			setUi({ paletteOpen: false, buildHover: null });
		}
		prevStep.current = stepId;
	}, [stepId]);

	// Keep the blueprint on its own layer while the tool preview follows the pointer.
	const current = lv?.current;
	const target = lessonTarget(content, view);
	const anchor = target?.cells[0]?.x;
	// biome-ignore lint/correctness/useExhaustiveDependencies: blueprint geometry only changes with the step or its anchor
	useEffect(() => {
		if (!def || !active || !enabled || current === undefined) return;
		store.setLessonGhost?.(target);
		return () => store.setLessonGhost?.(null);
	}, [store, def, current, active, enabled, anchor]);
	const curStep = def && lv && active ? def.steps[lv.current] : undefined;
	// The sim cannot see the UI, so the UI reports what the step waits for (a panel opened, a speed chosen, an overlay shown)
	// by marking the tip `les:<step id>`; the step's `when` reads it (metric `tips`).
	const tipId = curStep ? `les:${curStep.id}` : null;
	const waited = waitMet(curStep, { trees: ui.trees === true, speed: state.speed, overlay: state.overlay });
	// biome-ignore lint/correctness/useExhaustiveDependencies: when the wanted thing happens during its step
	useEffect(() => {
		if (waited && tipId && enabled) store.dispatch({ type: "markTip", tipId });
	}, [waited, tipId, enabled]);
	const tool = state.tool;
	const armed = tool.kind === "place" ? tool.defId : tool.kind === "conduit" ? `conduit-${tool.layer}` : null;
	const ready = armed !== null && armed === curStep?.slot?.defId;
	// Once armed, clear the catalog and build inspector off the marked cells. Reopening is still allowed.
	useEffect(() => {
		if (ready) setUi({ paletteOpen: false, buildHover: null });
	}, [ready, setUi]);
	const pulse = def && lv && enabled && !ready ? stepPulse(def, lv, content, ui).join("|") : "";
	// A finished lesson stops the clock and records its completion once.
	const done = lv && lv.status !== "active" ? `${lv.id}:${lv.status}:${lv.endTick}` : null;
	// biome-ignore lint/correctness/useExhaustiveDependencies: once per finish
	useEffect(() => {
		if (!done || !lv || !enabled) return;
		store.setSpeed(0);
		store.setTool({ kind: "select" });
		setUi({ paletteOpen: false, buildHover: null });
		if (lv.status === "won" && recorded.current !== done) {
			recorded.current = done;
			setFirstTime(recordLesson(lv.id).first);
			// Student: every lesson finished (the one achievement a lesson can earn).
			if (awardsAllowed()) publishAwards(awardFor("lessonEnd", state.view, { content }));
		}
	}, [done, enabled]);

	if (!lv || !def) return { active: false, advisor: undefined, teacher: null, layer: null };
	const step = stepOf(def, lv);
	const speaker = msg?.advisor ?? step?.advisor ?? def.advisor;
	const adv = ADVISORS[speaker];
	const handbookTarget = step?.handbook ?? def.handbook[0];
	const openHandbook = (id: string): void => setUi({ drawer: "handbook", encyId: id, paletteOpen: false, buildHover: null });
	const item = step?.slot && content.facilities[step.slot.defId];
	const category = item?.category ?? "structure";
	const picking = ui.paletteOpen && ui.paletteTab === category;
	const cue = !step?.slot ? step?.text : ready ? (item ? "Click the gold outline or choose Build here" : "Drag along the marked pipe") : picking ? `Choose ${item?.name ?? "Coolant conduit"}` : `Open ${CATEGORY_LABEL[category]}`;
	const placeMarked = () => {
		if (!target || !ready) return;
		const { floor, x } = target.cells[0];
		const result = tool.kind === "conduit"
			? store.dispatch({ type: "buildConduit", layer: tool.layer, cells: target.cells })
			: tool.kind === "place" && store.dispatch({ type: "place", defId: tool.defId, floor, x });
		if (result && !result.ok) pushNotice({ text: result.reason, severity: "warn", key: "lesson-build" });
	};
	const last = msg ? msg.n === msg.of : false;

	const teacher = active ? (
		<div className="adv-tip les-teacher" style={{ ["--adv" as string]: adv.color }} data-lesson-teacher>
			<b className="adv-who">{adv.first}</b>
			<div className="adv-body">
				<p className="adv-text" aria-live="polite">
					{step?.slot && <strong className="les-cue">{cue}</strong>}
					{(msg || !step?.slot) && <Say text={msg ? msg.line : (step?.text ?? def.goal)} />}
				</p>
				<span className="adv-acts">
					{ready && target && <button type="button" className="ui-btn is-on" data-lesson-place onClick={placeMarked}>Build here</button>}
					{msg && (
						<button type="button" className="ui-btn adv-go" data-lesson-continue onClick={cont}>
							{last ? "Got it" : "Next"}
						</button>
					)}
					{msg && msg.of > 1 && <span className="les-count">{msg.n} / {msg.of}</span>}
					{handbookTarget && (
						<button type="button" className="adv-link" onClick={() => openHandbook(handbookTarget)}>
							Handbook: {articleTitle(content, handbookTarget)}
						</button>
					)}
				</span>
			</div>
		</div>
	) : null;

	const layer = enabled ? (
		<>
			{active && (
				<div className="les-dock" style={{ alignItems: curStep && stepsOnRight(def, curStep) ? "flex-end" : undefined }}>
					<GoalBar def={def} lv={lv} total={lessonTotal(content)} onSkip={() => { if (window.confirm("Leave this lesson and start Free Build?")) onFreeBuild(); }} onHandbook={() => handbookTarget && openHandbook(handbookTarget)} />
					<Steps content={content} def={def} lv={lv} onHandbook={openHandbook} tight={tight} />
				</div>
			)}
			{pulse && <PulseArrow pulse={pulse} scale={scale} />}
			{!active && <LessonResult content={content} def={def} lv={lv} firstTime={firstTime} openHandbook={openHandbook} onReplay={() => onReplay(def.scenario)} onNext={onReplay} onFreeBuild={onFreeBuild} />}
		</>
	) : null;
	return { active: true, advisor: speaker, teacher, layer };
}

function GoalBar({ def, lv, total, onSkip, onHandbook }: { def: LessonDef; lv: NonNullable<GameState["view"]["lesson"]>; total: number; onSkip: () => void; onHandbook: () => void }) {
	const g = goalModel(lv);
	// The Inspector and the toasts start below the goal bar, whatever height it wraps to: publish that height on the HUD root.
	const box = useRef<HTMLElement>(null);
	useEffect(() => {
		const el = box.current;
		const hud = el?.closest<HTMLElement>(".aitower-hud");
		if (!el || !hud) return;
		const publish = (): void => hud.style.setProperty("--les-h", `${el.offsetHeight}px`);
		publish();
		const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
		ro?.observe(el);
		return () => {
			ro?.disconnect();
			hud.style.removeProperty("--les-h");
		};
	}, []);
	return (
		<section className="les-goal ui-glass" aria-label="Lesson goal" data-lesson-goal ref={box}>
			<div className="les-goal-details">
				<div className="les-goal-head">
					<span className="ui-label">
						LESSON {def.number} OF {total} · {def.title.toUpperCase()}
					</span>
					<span className="les-goal-text">{def.goal}</span>
				</div>
				{def.meter && (
					<div className={`les-meter tone-${g.capacityKw ? g.tone : "empty"}`} role="img" aria-label={`Load ${Math.round(g.loadKw)} kilowatts of ${Math.round(g.capacityKw)} kilowatts capacity`}>
						<div className="les-meter-line">
							<span>
								<span className="ui-label">LOAD</span> <b>{Math.round(g.loadKw)} kW</b>
							</span>
							<span>
								<span className="ui-label">CAPACITY</span> <b>{Math.round(g.capacityKw)} kW</b>
							</span>
							<span>
								<span className="ui-label">HEADROOM</span> <b>{g.capacityKw > 0 ? `${Math.round(g.headroomPct)}%` : "none"}</b>
							</span>
							<span>
								<span className="ui-label">PUE</span> <b>{g.pue > 0 ? g.pue.toFixed(2) : "none"}</b>
							</span>
						</div>
						<div className="les-bar">
							<i style={{ width: `${g.capacityKw ? Math.round(g.frac * 100) : 0}%` }} />
						</div>
					</div>
				)}
				{def.holdLabel && (
					<div className="les-hold" title={def.goal}>
						<span className="ui-label">{def.holdLabel.toUpperCase()}</span>
						<div className="les-bar is-hold">
							<i style={{ width: `${Math.round(g.hold * 100)}%` }} />
						</div>
						<small>{g.holdText}</small>
					</div>
				)}
			</div>
			<div className="les-goal-acts">
				<button type="button" className="ui-btn" onClick={onHandbook}>
					Handbook
				</button>
				<button type="button" className="ui-btn les-skip" onClick={onSkip} title="Leave the lesson and start a Free Build game">
					Skip lesson
				</button>
			</div>
		</section>
	);
}

function Steps({ content, def, lv, onHandbook, tight }: { content: ContentDB; def: LessonDef; lv: NonNullable<GameState["view"]["lesson"]>; onHandbook: (id: string) => void; tight: boolean }) {
	// null = follow the window (folded when tight); a click on the header decides for good.
	const [pick, setPick] = useState<boolean | null>(null);
	const open = pick ?? !tight;
	const done = def.steps.filter((s) => lv.stepsDone.includes(s.id)).length;
	return (
		<section className={`les-steps ui-glass ${open ? "is-open" : "is-folded"}`} style={def.steps[lv.current]?.slot?.width ? { maxWidth: 280 } : undefined} aria-label="Lesson steps" data-lesson-steps>
			<button type="button" className="les-steps-head" onClick={() => setPick(!open)} aria-expanded={open} data-lesson-steps-toggle title={open ? "Fold the list to the current step" : "Show every step"}>
				<span className="ui-label">STEPS {Math.min(done + 1, def.steps.length)} / {def.steps.length}</span>
				<span className="les-steps-chev" aria-hidden="true">
					{open ? "▾" : "▸"}
				</span>
			</button>
			<ol>
				{def.steps.map((s, i) => {
					const isDone = lv.stepsDone.includes(s.id);
					return (
						<li key={s.id} className={isDone ? "is-done" : i === lv.current ? "is-now" : ""}>
							<span className="les-tick" aria-hidden="true">
								{isDone ? "✓" : i + 1}
							</span>
							<span>{s.text}</span>
						</li>
					);
				})}
			</ol>
			{def.handbook[0] && (
				<button type="button" className="adv-link les-steps-link" onClick={() => onHandbook(def.handbook[0])}>
					Handbook: {articleTitle(content, def.handbook[0])}
				</button>
			)}
		</section>
	);
}

function LessonResult({ content, def, lv, firstTime, openHandbook, onReplay, onNext, onFreeBuild }: { content: ContentDB; def: LessonDef; lv: NonNullable<GameState["view"]["lesson"]>; firstTime: boolean; openHandbook: (id: string) => void; onReplay: () => void; onNext: (scenario: string) => void; onFreeBuild: () => void }) {
	const r = resultModel(def, lv, firstTime, (id) => articleTitle(content, id));
	const nextLesson = r.won ? nextLessonOf(content, def) : undefined;
	const adv = ADVISORS[def.advisor];
	return (
		<div className="les-result-back">
			<section className="les-result ui-panel" role="dialog" aria-modal="true" aria-label={r.won ? "Lesson complete" : "Lesson failed"} data-lesson-result style={{ ["--adv" as string]: adv.color }}>
				<span className="ui-label">
					LESSON {def.number} · {def.title.toUpperCase()}
				</span>
				<h2>{r.won ? "Lesson complete" : "Not this time"}</h2>
				{r.won && (
					<ul className="les-rows">
						{r.rows.map((x) => (
							<li key={x.label} className={x.earned ? "is-on" : ""}>
								<span className="les-done-dot" aria-hidden="true">
									{x.earned ? "✓" : "–"}
								</span>
								<b>{x.label}</b>
								<span>{x.value}</span>
							</li>
						))}
					</ul>
				)}
				<p className="les-learned">
					<b>What you learned.</b> <Say text={r.learned} />
				</p>
				<div className="les-links">
					{r.handbook.map((h) => (
						<button key={h.id} type="button" className="adv-link" onClick={() => openHandbook(h.id)}>
							Handbook: {h.label}
						</button>
					))}
				</div>
				<div className="les-outro">
					<Portrait id={def.advisor} size={64} talking />
					<p>{r.won ? def.outro : (def.failed ?? "The lesson ran out of money before it ran out of day. Have another go; the numbers are the same.")}</p>
				</div>
				{r.bonus > 0 && <p className="les-bonus">+${r.bonus.toLocaleString("en-US")} starting cash in every Free Build game from now on.</p>}
				<div className="les-result-acts">
					<button type="button" className="ui-btn" onClick={onReplay}>
						{r.won ? "Replay lesson" : "Try again"}
					</button>
					{nextLesson && (
						<button type="button" className="ui-btn is-on" onClick={() => onNext(nextLesson.scenario)} data-lesson-next>
							Next lesson: {nextLesson.title}
						</button>
					)}
					<button type="button" className={`ui-btn ${nextLesson ? "" : "is-on"}`} onClick={onFreeBuild} data-lesson-freebuild>
						Free Build
					</button>
				</div>
			</section>
		</div>
	);
}

/** A bouncing arrow beside whatever the step pulses, so the control is easy to find. It never blocks a click. */
type ArrowSide = "above" | "below" | "right" | "left";
function PulseArrow({ pulse, scale }: { pulse: string; scale: number }) {
	const [pos, setPos] = useState<{ x: number; y: number; side: ArrowSide } | null>(null);
	useEffect(() => {
		const selectors = pulse.split("|");
		const measure = (): void => {
			// Drawers and inspectors can mount a target after the step has started.
			const el = syncPulse(selectors);
			const r = el?.getBoundingClientRect();
			if (!r || r.width === 0 || r.height === 0) {
				setPos((p) => (p ? null : p));
				return;
			}
			// The build bar runs down the left edge: point at it from the right. The top strip: from below. Everything else: from above.
			const side: ArrowSide = r.left < 120 && r.width < 120 ? "right" : r.right > window.innerWidth - 160 && r.top > 70 && r.width < 200 ? "left" : r.top < 90 ? "below" : "above";
			const x = Math.round(side === "right" ? r.right + 6 : side === "left" ? r.left - 6 : r.left + r.width / 2);
			const y = Math.round(side === "right" || side === "left" ? r.top + r.height / 2 : side === "below" ? r.bottom + 6 : r.top - 6);
			setPos((p) => (p && p.x === x && p.y === y && p.side === side ? p : { x, y, side }));
		};
		measure();
		const iv = setInterval(measure, 250);
		return () => {
			clearInterval(iv);
			syncPulse([]);
		};
	}, [pulse]);
	if (!pos) return null;
	return (
		<div className={`les-arrow is-${pos.side}`} style={{ left: pos.x / scale, top: pos.y / scale }} aria-hidden="true" data-lesson-arrow>
			<span>{pos.side === "below" ? "▲" : pos.side === "right" ? "◀" : pos.side === "left" ? "▶" : "▼"}</span>
		</div>
	);
}
