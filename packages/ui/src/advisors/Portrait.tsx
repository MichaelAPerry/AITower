import type { AdvisorId } from "@aitower/content";
import { type Expression, FULL } from "../art";
import { ADVISORS } from "./advisors";

const faces = import.meta.glob<string>("./faces/*.webp", { eager: true, query: "?url", import: "default" });

export function advisorFace(id: AdvisorId, mood: Expression) {
	return faces[`./faces/${id}-${mood}.webp`];
}

/** Work portraits from the same rigs as the story videos. */
export function Portrait({ id, size = 44, talking = false, mood = "neutral" }: { id: AdvisorId; size?: number; talking?: boolean; mood?: Expression }) {
	const a = ADVISORS[id];
	return (
		<span className={`adv-portrait ${talking ? "is-talking" : ""}`} role="img" aria-label={a.name} style={{ ["--adv" as string]: a.color, width: `var(--portrait, ${size}px)`, height: `var(--portrait, ${size}px)` }} data-mood={mood}>
			<img src={advisorFace(id, mood)} alt="" draggable={false} />
		</span>
	);
}

/** The full-length portrait for dossiers and endings. */
export function FullPortrait({ id, className }: { id: AdvisorId; className?: string }) {
	return <img className={`adv-full ${className ?? ""}`} src={FULL[id]} alt={ADVISORS[id].name} draggable={false} />;
}
