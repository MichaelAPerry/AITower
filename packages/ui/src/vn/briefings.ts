import type { SceneLine } from "@aitower/content";

/** Lead-ins to existing decisions. The choice and its effects still belong to the original card. */
export interface Briefing {
	title: string;
	location: string;
	lines: SceneLine[];
}

export const BRIEFINGS: Readonly<Record<string, Briefing | undefined>> = {
	first_heat_alarm: {
		title: "The Cold Side",
		location: "B1 · Plant room",
		lines: [
			{ who: "narrator", text: "Cass holds out her mug. The coffee is still steaming." },
			{ who: "cass", text: "Feel the handle?" },
			{ who: "bea", text: "Hell. Where’d you leave it? On the exhaust?" },
			{ who: "cass", text: "On the intake." },
			{ who: "bea", text: "Right. I’ll get the wrench.", mood: "displeased" },
		],
	},
	brownout: {
		title: "Half a Tower",
		location: "Roof · Panel deck",
		lines: [
			{ who: "bea", text: "Utility says we can keep half." },
			{ who: "luci", text: "Which half earns more?" },
			{ who: "bea", text: "Top half. Better view." },
			{ who: "narrator", text: "Bea folds the grid notice down the middle." },
			{ who: "bea", text: "Eight hours. What can we shut off?", mood: "neutral" },
		],
	},
	research_grant: {
		title: "Return Address",
		location: "B1 · Wetware annex",
		lines: [
			{ who: "mel", text: "The grant form asks where to send the equipment." },
			{ who: "cass", text: "Loading bay?" },
			{ who: "mel", text: "For silicon, yes. I put my office for the cultures." },
			{ who: "cass", text: "You’ve got a fridge in there?" },
			{ who: "mel", text: "Hm. I was thinking of the walk back alone." },
		],
	},
	h_early_lift: {
		title: "Going Down",
		location: "F1 · Lift lobby",
		lines: [
			{ who: "narrator", text: "The lift opens. Cass keeps both hands around her mug." },
			{ who: "cass", text: "Did you press it?" },
			{ who: "mel", text: "I was going to. Would you mind trying something?" },
			{ who: "mel", text: "Think of the basement." },
			{ who: "narrator", text: "The down arrow lights." },
			{ who: "cass", text: "Stairs?" },
		],
	},
	h_headcount: {
		title: "Two More Lines",
		location: "F1 · Finance office",
		lines: [
			{ who: "narrator", text: "Two badges lie across the last two lines of the ledger." },
			{ who: "luci", text: "Forty-one salaries. Forty-three people through the door." },
			{ who: "cass", text: "Who signed for the extra badges?" },
			{ who: "luci", text: "I did. Apparently." },
			{ who: "narrator", text: "Luci fits the cap back on her gold pen." },
			{ who: "luci", text: "Operator, would you keep this for me?" },
		],
	},
};
