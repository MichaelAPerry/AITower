import { useEffect, useRef } from "react";
import { BACKDROP, TITLE_SHIPS } from "../art";

const W = 960;
const H = 540;
/** Redraws a second: enough for slow light, and cheap behind a menu. */
const FPS = 24;
/** The tower's outline in the painting; ships far off pass behind it. */
const TOWER: readonly (readonly [number, number])[] = [
	[586, H], [584, 340], [612, 300], [586, 284], [612, 268], [630, 258], [632, 180], [646, 150], [664, 60], [690, 14], [711, 0], [744, 14], [762, 90], [780, 160], [782, 262], [820, 274], [820, 292], [800, 300], [802, 360], [842, 350], [848, H],
];
/** Each ship: which one, seconds to cross, height, when it sets off (share of its crossing), heading, behind the tower. */
const TRAFFIC = [
	{ ship: 3, secs: 150, y: 312, start: 0.62, dir: 1, far: true },
	{ ship: 3, secs: 170, y: 288, start: 0.2, dir: -1, far: true },
	{ ship: 2, secs: 105, y: 262, start: 0.34, dir: -1, far: true },
	{ ship: 1, secs: 84, y: 226, start: 0.86, dir: 1, far: true },
	{ ship: 0, secs: 120, y: 118, start: 0.93, dir: -1, far: false },
] as const;

interface Light {
	x: number;
	y: number;
	color: string;
	phase: number;
	pace: number;
}

const load = async (src: string): Promise<HTMLImageElement> => {
	const img = new Image();
	img.src = src;
	await img.decode();
	return img;
};

function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	const g = c.getContext("2d", { willReadFrequently: true });
	if (!g) throw new Error("2d canvas unavailable");
	return [c, g];
}

/** Picks out of the painting what will move: lit windows, stars, and the light in the tower's core. */
function study(painting: HTMLImageElement): { lights: Light[]; core: HTMLCanvasElement } {
	const [, g] = sheet(W, H);
	g.drawImage(painting, 0, 0, W, H);
	const d = g.getImageData(0, 0, W, H).data;
	const [core, k] = sheet(W, H);
	const out = k.createImageData(W, H);
	const lights: Light[] = [];
	for (let y = 0; y < H; y++) {
		for (let x = 0; x < W; x++) {
			const i = (y * W + x) * 4;
			const [r, gr, b] = [d[i], d[i + 1], d[i + 2]];
			if (x > 660 && x < 756 && y > 36 && y < 470 && b > 150 && b > r + 20) out.data.set([r, gr, b, 255], i);
			// A fixed scatter of the warm windows and the stars.
			const roll = ((x * 7919 + y * 104729) % 997) / 997;
			const window_ = y > 372 && r > 190 && gr > 130 && b < 170 && !(x > 440 && x < 496) && roll < 0.07;
			const star = y < 90 && r > 120 && b > 150 && x < 560 && roll < 0.8;
			if (window_ || star) lights.push({ x, y, color: star ? "#1a1a4e" : "#2a1838", phase: roll * 170, pace: star ? 1.6 : 0.12 + (roll * 9) % 0.3 });
		}
	}
	k.putImageData(out, 0, 0);
	return { lights, core };
}

/**
 * The title painting with the evening going on in it: airships cross, light climbs the tower's core, windows go on and
 * off and the river shimmers. Holds still when motion is reduced.
 */
export function TitlePainting({ still }: { still: boolean }) {
	const ref = useRef<HTMLCanvasElement>(null);
	useEffect(() => {
		const g = ref.current?.getContext("2d");
		if (!g) return;
		let raf = 0;
		let gone = false;
		void Promise.all([load(BACKDROP.title), load(TITLE_SHIPS.src)]).then(
			([painting, ships]) => {
				if (gone) return;
				const { lights, core } = study(painting);
				const [flipped, f] = sheet(ships.width, ships.height);
				f.translate(ships.width, 0);
				f.scale(-1, 1);
				f.drawImage(ships, 0, 0);
				const behind = new Path2D();
				behind.rect(0, 0, W, H);
				behind.moveTo(TOWER[0][0], TOWER[0][1]);
				for (const [x, y] of TOWER) behind.lineTo(x, y);
				behind.closePath();

				const fly = (t: number, far: boolean): void => {
					for (const s of TRAFFIC) {
						if (s.far !== far) continue;
						const [sx, sy, w, h] = TITLE_SHIPS.at[s.ship];
						const along = (t / s.secs + s.start) % 1;
						const x = Math.round(s.dir > 0 ? -w + along * (W + w * 2) : W + w - along * (W + w * 2) - w);
						const y = Math.round(s.y + Math.sin(t * 0.35 + s.ship) * 1.5);
						g.drawImage(s.dir > 0 ? ships : flipped, s.dir > 0 ? sx : ships.width - sx - w, sy, w, h, x, y, w, h);
						// The red light at the nose.
						if ((t * 0.8 + s.start * 5) % 1 < 0.18) {
							g.fillStyle = "#ff4d5e";
							g.fillRect(s.dir > 0 ? x + w - 3 : x + 2, y + (h >> 1), s.ship === 0 ? 2 : 1, s.ship === 0 ? 2 : 1);
						}
					}
				};
				/** Slide rows of water a pixel or two, as reflected light does. */
				const ripple = (t: number, x: number, w: number, y0: number, y1: number, reach: number): void => {
					for (let y = y0; y < y1; y++) {
						const off = Math.round(Math.sin(y * 0.9 + t * 1.9) * reach * ((y - y0) / (y1 - y0) + 0.3) + Math.sin(y * 0.37 - t * 1.1) * 0.8);
						if (off) g.drawImage(painting, x, y, w, 1, x + off, y, w, 1);
					}
				};
				const paint = (t: number): void => {
					g.globalAlpha = 1;
					g.drawImage(painting, 0, 0, W, H);
					ripple(t, 443, 46, 412, 512, 2);
					ripple(t, 594, 176, 497, H, 1.5);
					for (const l of lights) {
						if (Math.sin(t * l.pace + l.phase) < 0.55) continue;
						g.fillStyle = l.color;
						g.fillRect(l.x, l.y, 1, 1);
					}
					g.save();
					g.clip(behind, "evenodd");
					fly(t, true);
					g.restore();
					// Pulses of light climb the core.
					g.globalCompositeOperation = "lighter";
					for (let y = 36; y < 470; y += 2) {
						const pulse = Math.sin(y * 0.034 + t * 2.1) * 0.5 + Math.sin(y * 0.011 + t * 0.9) * 0.5;
						if (pulse <= 0) continue;
						g.globalAlpha = pulse * 0.42;
						g.drawImage(core, 656, y, 104, 2, 656, y, 104, 2);
					}
					g.globalCompositeOperation = "source-over";
					g.globalAlpha = 1;
					// A light runs round the near side of the great ring.
					for (let i = 0; i < 3; i++) {
						const a = ((t * 0.09 + i / 3) % 1) * Math.PI;
						g.fillStyle = "#e8fbff";
						g.fillRect(Math.round(704 - Math.cos(a) * 114), Math.round(279 + Math.sin(a) * 15), 3, 1);
					}
					if ((t * 0.5) % 1 < 0.5) {
						g.fillStyle = "#ff4d5e";
						g.fillRect(693, 15, 2, 2);
						g.fillRect(743, 15, 2, 2);
					}
					fly(t, false);
				};
				let last = -1;
				const tick = (now: number): void => {
					raf = requestAnimationFrame(tick);
					const frame = Math.floor((now / 1000) * FPS);
					if (frame === last) return;
					last = frame;
					paint(frame / FPS);
				};
				if (still) paint(40);
				else raf = requestAnimationFrame(tick);
			},
			() => undefined, // the still picture underneath stays
		);
		return () => {
			gone = true;
			cancelAnimationFrame(raf);
		};
	}, [still]);
	return <canvas ref={ref} className="ui-title-art" width={W} height={H} style={{ backgroundImage: `url(${BACKDROP.title})` }} data-title-art="normal" />;
}
