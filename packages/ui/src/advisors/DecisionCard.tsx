import type { AdvisorId, ContentDB } from "@aitower/content";
import type { DecisionView } from "@aitower/sim";
import type { GameState, GameStore } from "@aitower/shared";
import { PATH_COLOR } from "../ascension/ascension";
import { decisionStain } from "../bio/bio";
import { fmtMoney } from "../format";
import { pushNotice } from "../notices";
import { ADVISORS, choiceChipList, effectsOf, priceLine, tally } from "./advisors";
import { advisorFace, Portrait } from "./Portrait";
import { type ComponentProps, useState } from "react";
import { BRIEFINGS } from "../vn/briefings";
import { StoryScene } from "../vn/StoryScene";
import { reducedMotion } from "../title/crawl";
import "./advisors.css";

const CATEGORY: Record<string, string> = { ministry: "Compute Authority", environmental: "Weather and grid", operational: "Operations", client: "Clients", horror: "Unfiled" };

/** The MAGI vote: Cass, Bea and Mel each back the recommended option or not, in a line; Luci then names the price. */
export function MagiVote({ decision, content }: { decision: DecisionView; content: ContentDB }) {
	const votes = decision.votes;
	if (!votes) return null;
	const rec = decision.choices.find((c) => c.id === decision.recommended);
	const t = tally(votes);
	return (
		<section className="adv-magi" aria-label="MAGI vote">
			<header>
				<b>MAGI vote</b>
				<span>
					{t.text} {rec?.label}
				</span>
			</header>
			<ul>
				{votes.map((v) => (
					<li key={v.advisor} className={v.approve ? "is-yes" : "is-no"} style={{ ["--adv" as string]: ADVISORS[v.advisor].color }}>
						<Portrait id={v.advisor} size={56} mood={v.approve ? "pleased" : "displeased"} />
						<span className="adv-vote-line">
							<b>{ADVISORS[v.advisor].first}</b> <em>{v.approve ? "Approve" : "Reject"}</em> {v.line}
						</span>
					</li>
				))}
				<li className="is-price" style={{ ["--adv" as string]: ADVISORS.luci.color }}>
					<Portrait id="luci" size={56} />
					<span className="adv-vote-line">
						<b>Luci</b> <em>Price</em> {priceLine(content, decision, fmtMoney)}
					</span>
				</li>
			</ul>
		</section>
	);
}

/**
 * An advisor's decision. The game is paused while it is open (the store holds the clock); there is no timeout and
 * waiting costs nothing. The recommended choice is marked; "Defer one day" hides it once.
 */
/** The Handbook chapter that goes with each advisor's area. */
export const DECISION_ARTICLE: Record<AdvisorId, { id: string; label: string }> = {
	cass: { id: "ch:heat", label: "Heat and cooling" },
	bea: { id: "ch:power", label: "Power and backup" },
	mel: { id: "ch:what", label: "What is a datacenter" },
	luci: { id: "ch:money", label: "Money" },
};

/** Keyed by the HUD for each new decision. Skipping or finishing only reveals the original card. */
export function DecisionStage(props: ComponentProps<typeof DecisionCard>) {
	const [briefed, setBriefed] = useState(false);
	const d = props.state.view.decision;
	const intro = d && BRIEFINGS[d.eventId];
	if (d && intro && !briefed) {
		return <StoryScene store={props.store} decision={{ ...d, ...intro }} reduced={reducedMotion(props.state.settings.reducedMotion)} onBriefed={() => setBriefed(true)} />;
	}
	return <DecisionCard {...props} />;
}

export function DecisionCard({ store, content, state, onHandbook }: { store: GameStore; content: ContentDB; state: GameState; onHandbook?: (id: string) => void }) {
	const d = state.view.decision;
	if (!d) return null;
	if (d.category === "story") return <StoryScene key={d.id} store={store} decision={d} reduced={reducedMotion(state.settings.reducedMotion)} />;
	const a = ADVISORS[d.advisor];
	const answer = (choiceId: string): void => {
		const r = store.dispatch({ type: "resolveDecision", decisionId: d.id, choiceId });
		if (!r.ok) pushNotice({ text: `Decision not filed: ${r.reason}`, severity: "warn", key: `decision:${d.id}` });
	};
	const defer = (): void => {
		const r = store.dispatch({ type: "deferDecision", decisionId: d.id });
		if (!r.ok) pushNotice({ text: `Not deferred: ${r.reason}`, severity: "warn", key: `decision:${d.id}` });
	};
	const vote = d.votes?.find((v) => v.advisor === d.advisor);
	const mood = d.category === "horror" ? "unsettling" : !vote ? "neutral" : vote.approve ? "pleased" : "displeased";
	const stain = decisionStain(state.view.corruption ?? 0, state.settings.horrorIntensity);
	return (
		<div className="adv-scrim" data-decision={d.id}>
			{!d.votes && <div className="adv-vn-figure" aria-hidden="true" style={{ ["--adv" as string]: a.color }}>
				<img src={advisorFace(d.advisor, mood)} alt="" draggable={false} />
			</div>}
			<article className={`adv-card ui-panel ${stain === "none" ? "" : `has-stain-${stain}`}`} role="dialog" aria-modal="false" aria-labelledby="adv-card-title" data-help="decision" style={{ ["--adv" as string]: a.color }} key={d.id}>
				<header className="adv-card-head">
					<Portrait id={d.advisor} size={144} mood={mood} talking />
					<div>
						<small>Decision · game paused · {CATEGORY[d.category] ?? "Operations"}</small>
						<h3 id="adv-card-title">{d.title}</h3>
						<span className="adv-card-by">
							{a.name}, {a.role}
						</span>
					</div>
				</header>
				<p className="adv-card-body">{d.body}</p>
				{/* biome-ignore lint/a11y/useSemanticElements: two option cards, not a form group */}
				<div className="adv-opts" role="group" aria-label="Choices">
					{d.choices.map((c) => {
						const rec = c.id === d.recommended;
						return (
							<button key={c.id} type="button" className={`adv-opt ${rec ? "is-rec" : ""}`} onClick={() => answer(c.id)} data-choice={c.id}>
								<span className="adv-opt-top">
									<b>{c.label}</b>
									{rec && <span className="adv-rec">{`Recommended by ${a.first}`}</span>}
								</span>
								<span className="adv-chips">
									{choiceChipList(effectsOf(content, d, c.id)).map((chip, i) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: static list
										<span key={i} className={`adv-chip ${chip.path ? "ui-pathchip" : ""}`} data-path={chip.path} style={chip.path ? { color: PATH_COLOR[chip.path] } : undefined}>
											{chip.text}
										</span>
									))}
									{effectsOf(content, d, c.id).length === 0 && <span className="adv-chip is-none">no effect</span>}
								</span>
							</button>
						);
					})}
				</div>
				<MagiVote decision={d} content={content} />
				<footer className="adv-card-foot">
					<span>Waiting costs nothing. The clock stays stopped.</span>
					{onHandbook && (
						<button type="button" className="adv-link" data-decision-handbook onClick={() => onHandbook(DECISION_ARTICLE[d.advisor].id)}>
							Handbook: {DECISION_ARTICLE[d.advisor].label}
						</button>
					)}
					{d.canDefer && (
						<button type="button" className="ui-btn" onClick={defer} title="Hide this decision for one game day. You can do this once.">
							Defer one day
						</button>
					)}
				</footer>
			</article>
		</div>
	);
}
